import { spawn } from 'node:child_process';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadState, once, saveState } from './state.mjs';
import { writeReport } from './report.mjs';
import { applyPolicy, buildDecisionCards } from './policy.mjs';

const omegaBin = process.env.OMEGA_BIN ?? 'omega';
const omegaProvider = process.env.OMEGA_AGENT_PROVIDER ?? 'claude-code';
let runId;
let runDir;
let checkpointPath;
let logPath;
const workspace = resolve(process.env.WORKSPACE ?? '.');

async function log(event, detail = {}) {
  const record = { at: new Date().toISOString(), event, ...detail };
  await appendFile(logPath, `${JSON.stringify(record)}\n`);
  console.log(`[${record.at}] ${event}${detail.message ? `: ${detail.message}` : ''}`);
}

function command(bin, args, cwd = workspace, timeoutMs = 15 * 60_000) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(bin, args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolvePromise({ code, stdout: stdout.slice(-12000), stderr: stderr.slice(-12000) });
      else {
        const error = new Error(`${bin} ${args.join(' ')} exited ${code}\n${stderr.slice(-3000)}`);
        error.stdout = stdout.slice(-12000);
        error.stderr = stderr.slice(-12000);
        reject(error);
      }
    });
  });
}

async function agent(name, instructions, objective) {
  if (omegaProvider !== 'claude-code') {
    throw new Error(`Unsupported OMEGA_AGENT_PROVIDER=${omegaProvider}; this subscription-backed build uses claude-code.`);
  }
  const task = `${name}\n\nRole instructions:\n${instructions}\n\nObjective and evidence:\n${objective}`;
  const result = await command(omegaBin, [
    'code-worker', 'chat', '--provider', 'claude-code', '--sandbox-root', workspace,
    '--permission-mode', 'plan', '--task', task, '--json'
  ], workspace, 20 * 60_000);
  return result.stdout;
}

async function inspectRepository() {
  const [outdated, audit, status] = await Promise.all([
    command('npm', ['outdated', '--json']).catch(error => ({ stdout: error.stdout ?? '{}', stderr: error.message })),
    command('npm', ['audit', '--json']).catch(error => ({ stdout: error.stdout ?? '{}', stderr: error.message })),
    command('git', ['status', '--short']).catch(error => ({ stdout: '', stderr: error.message }))
  ]);
  let sonarIssues = 'SonarQube inspection not configured or not run.';
  if (process.env.SONAR_ENABLED === 'true') {
    const scanner = await command('sonar-scanner', ['-Dsonar.host.url=' + (process.env.SONAR_HOST_URL ?? 'https://sonarcloud.io')]);
    sonarIssues = scanner.stdout;
  }
  const raw = { outdated: parseJson(outdated.stdout), audit: parseJson(audit.stdout), gitStatus: status.stdout, sonarIssues };
  const cards = buildDecisionCards(raw);
  const policy = applyPolicy(cards, {
    maxAutomaticRisk: process.env.MAX_AUTOMATIC_RISK,
    maxChanges: process.env.MAX_AUTOMATIC_CHANGES
  });
  return { ...raw, decisionCards: cards, policy };
}

function parseJson(text) { try { return JSON.parse(text); } catch { return { raw: text }; } }

async function runTirion(findings) {
  const prompt = `You are the implementation worker in a cautious overnight maintenance workflow.\n\nThe policy engine has divided findings into candidates and held items. Only consider policy.candidates. Do not act on policy.held.\n\nFindings and policy:\n${JSON.stringify(findings, null, 2)}\n\nMake only small, clearly justified changes. Do not change major versions, bypass tests, alter lockfile policy, or touch unrelated files. If safe changes are appropriate, implement them and run the repository's existing checks. If not, explain why. Never commit, push, publish, or merge. Report exact files changed and commands/results.`;
  const bin = process.env.TIRION_BIN ?? 'tirion';
  return command(bin, ['--prompt', prompt], workspace, 45 * 60_000);
}

async function verify() {
  const pkg = JSON.parse(await readFile(resolve(workspace, 'package.json'), 'utf8'));
  const script = pkg.scripts?.test ? 'test' : pkg.scripts?.check ? 'check' : null;
  if (!script) return { local: 'No test or check script exists; skipped.', sonar: 'not run' };
  const result = await command('npm', ['run', script]);
  let sonar = 'not run';
  if (process.env.SONAR_ENABLED === 'true') {
    const scan = await command('sonar-scanner', [
      `-Dsonar.host.url=${process.env.SONAR_HOST_URL ?? 'https://sonarcloud.io'}`,
      ...(process.env.SONAR_ORGANIZATION ? [`-Dsonar.organization=${process.env.SONAR_ORGANIZATION}`] : []),
      ...(process.env.SONAR_PROJECT_KEY ? [`-Dsonar.projectKey=${process.env.SONAR_PROJECT_KEY}`] : [])
    ]);
    sonar = scan.stdout || 'scanner completed; inspect SonarQube Cloud for the quality gate result.';
  }
  return { local: result.stdout || `npm run ${script} passed`, sonar };
}

export async function runShift(id = process.env.RUN_ID ?? new Date().toISOString().replaceAll(':', '-')) {
  runId = id;
  runDir = resolve('runs', runId);
  checkpointPath = resolve(runDir, 'checkpoint.json');
  logPath = resolve(runDir, 'events.jsonl');
  await mkdir(runDir, { recursive: true });
  const state = await loadState(checkpointPath);
  state.runId = runId;
  state.startedAt ??= new Date().toISOString();
  await saveState(checkpointPath, state);
  await log('shift.started', { message: `run ${runId}; workspace ${workspace}` });
  const findings = await once(state, checkpointPath, 'inspect', async () => {
    await log('scout.inspecting');
    const raw = await inspectRepository();
    const triage = await agent('Night Scout', 'Summarize repository maintenance findings. Separate safe, low-risk updates from findings requiring a human. Never claim a check passed without evidence.', JSON.stringify(raw));
    await log('scout.completed');
    return { raw, triage };
  });
  const patch = await once(state, checkpointPath, 'tirion', async () => {
    await log('tirion.started', { message: 'handing scoped findings to Tirion' });
    const result = await runTirion(findings.raw);
    await log('tirion.completed');
    return { stdout: result.stdout, stderr: result.stderr };
  });
  const verification = await once(state, checkpointPath, 'verify', async () => {
    await log('reviewer.verifying');
    const checks = await verify();
    const review = await agent('Night Reviewer', 'Review evidence and produce a candid one-paragraph handover. Do not infer success from missing output.', JSON.stringify({ findings, patch, checks }));
    await log('reviewer.completed');
    return { ...checks, review };
  });
  state.finishedAt = new Date().toISOString();
  await saveState(checkpointPath, state);
  await writeReport(state, runDir, runId);
  await log('shift.completed', { message: `report: ${runDir}/morning-report.md` });
  return { runId, runDir, verification };
}

export async function watchShift() {
  const durationMs = Number(process.env.SHIFT_HOURS ?? 8) * 60 * 60 * 1000;
  const intervalMs = Number(process.env.SHIFT_INTERVAL_MINUTES ?? 30) * 60 * 1000;
  const end = Date.now() + durationMs;
  while (Date.now() < end) {
    const id = new Date().toISOString().replaceAll(':', '-');
    await runShift(id);
    const remaining = end - Date.now();
    if (remaining <= 0) break;
    await new Promise(resolvePromise => setTimeout(resolvePromise, Math.min(intervalMs, remaining)));
  }
}
