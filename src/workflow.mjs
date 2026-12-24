import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadState, once, saveState } from './state.mjs';
import { writeReport } from './report.mjs';
import { applyPolicy, buildDecisionCards, dependencyViolations } from './policy.mjs';
import { readNpmResult, sonarGate } from './evidence.mjs';
import { changedFiles, headCommit, jsonAt, patchBetween, snapshot } from './git.mjs';
import { buildReceipt } from './receipt.mjs';
import { writeConsole } from './console.mjs';

const omegaBin = process.env.OMEGA_BIN ?? 'omega';
const omegaProvider = process.env.OMEGA_AGENT_PROVIDER ?? 'claude-code';
const captureLimit = 8 * 1024 * 1024;
const tail = text => (text ?? '').slice(-12000);
const redact = text => process.env.SONAR_TOKEN ? text.replaceAll(process.env.SONAR_TOKEN, '[redacted]') : text;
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

// Resolves only on a clean exit 0. Failures reject with code, stdout, stderr and truncated attached.
function command(bin, args, { cwd = workspace, timeoutMs = 15 * 60_000, sonarToken = false } = {}) {
  return new Promise((resolvePromise, reject) => {
    const env = { ...process.env };
    if (!sonarToken) delete env.SONAR_TOKEN; // only the scanner needs it
    const child = spawn(bin, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = ''; let truncated = false; let timedOut = false;
    const keep = (text, chunk) => {
      const next = text + chunk;
      if (next.length <= captureLimit) return next;
      truncated = true;
      return next.slice(-captureLimit);
    };
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout = keep(stdout, chunk); });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr = keep(stderr, chunk); });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, timeoutMs);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      const result = { code, stdout: redact(stdout), stderr: redact(stderr), truncated };
      if (code === 0 && !timedOut) return resolvePromise(result);
      const outcome = timedOut ? `timed out after ${timeoutMs} ms` : `exited ${code}`;
      // Arguments are omitted: prompts are long and already recorded elsewhere.
      reject(Object.assign(new Error(`${bin} ${args[0] ?? ''} ${outcome}\n${result.stderr.slice(-3000)}`), result, { code: timedOut ? null : code }));
    });
  });
}

// Like command(), but returns the failure as data so it can be recorded.
const attempt = (bin, args, options) => command(bin, args, options)
  .catch(error => ({ code: error.code, stdout: error.stdout ?? '', stderr: error.stderr ?? '', truncated: error.truncated, message: error.message }));

async function agent(name, instructions, objective) {
  if (omegaProvider !== 'claude-code') {
    throw new Error(`Unsupported OMEGA_AGENT_PROVIDER=${omegaProvider}; this subscription-backed build uses claude-code.`);
  }
  const task = `${name}\n\nRole instructions:\n${instructions}\n\nObjective and evidence:\n${objective}`;
  const result = await command(omegaBin, [
    'code-worker', 'chat', '--provider', 'claude-code', '--sandbox-root', workspace,
    '--permission-mode', 'plan', '--task', task, '--json'
  ], { timeoutMs: 20 * 60_000 });
  return tail(result.stdout);
}

function sonarScan({ wait }) {
  return attempt('sonar-scanner', [
    `-Dsonar.host.url=${process.env.SONAR_HOST_URL ?? 'https://sonarcloud.io'}`,
    ...(process.env.SONAR_ORGANIZATION ? [`-Dsonar.organization=${process.env.SONAR_ORGANIZATION}`] : []),
    ...(process.env.SONAR_PROJECT_KEY ? [`-Dsonar.projectKey=${process.env.SONAR_PROJECT_KEY}`] : []),
    `-Dsonar.qualitygate.wait=${wait}`
  ], { sonarToken: true });
}

async function inspectRepository(state) {
  const [outdated, audit, status] = await Promise.all([
    attempt('npm', ['outdated', '--json']),
    attempt('npm', ['audit', '--json']),
    attempt('git', ['status', '--short'])
  ]);
  const npm = { outdated: readNpmResult('outdated', outdated), audit: readNpmResult('audit', audit) };
  const sources = {
    outdated: npm.outdated.ok ? 'ok' : npm.outdated.reason,
    audit: npm.audit.ok ? 'ok' : npm.audit.reason,
    git: status.code === 0 ? 'ok' : status.message,
    sonar: 'disabled'
  };
  let sonarIssues = 'SonarQube inspection is disabled.';
  if (process.env.SONAR_ENABLED === 'true') {
    // The gate is not awaited here: a failing gate is a reason to do maintenance, not to stop.
    const scan = await sonarScan({ wait: false });
    sources.sonar = scan.code === 0 ? 'ok' : scan.message;
    sonarIssues = `Scanner log (not an issue list or a gate result):\n${tail(scan.stdout)}`;
  }
  state.inspectionSources = sources;
  const failed = Object.entries(sources).filter(([, value]) => value !== 'ok' && value !== 'disabled');
  if (failed.length) {
    throw new Error(`Inspection incomplete; no findings can be trusted. ${failed.map(([name, value]) => `${name}: ${value}`).join(' | ')}`);
  }
  const raw = { outdated: npm.outdated.data, audit: npm.audit.data, gitStatus: status.stdout, sonarIssues };
  const cards = buildDecisionCards(raw);
  const policy = applyPolicy(cards, {
    maxAutomaticRisk: process.env.MAX_AUTOMATIC_RISK,
    maxChanges: process.env.MAX_AUTOMATIC_CHANGES
  });
  return { sources, raw: { ...raw, decisionCards: cards, policy } };
}

// Tirion receives approved candidates only. Held items and raw audit output stay out of its prompt.
async function runTirion(candidates) {
  const prompt = `You are the implementation worker in a cautious overnight maintenance workflow.\n\nThe policy engine approved only the candidates below. Do not update any other package.\n\nApproved candidates:\n${JSON.stringify(candidates, null, 2)}\n\nMake only small, clearly justified changes. Do not change major versions, edit package.json scripts, bypass tests, alter lockfile policy, or touch unrelated files. A previous interrupted attempt may have left partial edits; inspect the working tree first. If safe changes are appropriate, implement them and run the repository's existing checks. If not, explain why. Never commit, push, publish, or merge. Report exact files changed and commands/results.`;
  const bin = process.env.TIRION_BIN ?? 'tirion';
  return attempt(bin, ['--prompt', prompt], { timeoutMs: 45 * 60_000 });
}

// Records the exact difference between the saved baseline and the tree Tirion left behind.
async function recordPatch(state, policy) {
  const { tree: beforeTree, head: beforeHead } = state.tirionBaseline;
  const afterTree = await snapshot(workspace, resolve('runs'));
  const files = await changedFiles(workspace, beforeTree, afterTree);
  const patch = await patchBetween(workspace, beforeTree, afterTree);
  const patchFile = resolve(runDir, 'tirion.patch');
  await writeFile(patchFile, patch);
  const read = async tree => ({
    manifest: await jsonAt(workspace, tree, 'package.json'),
    lock: await jsonAt(workspace, tree, 'package-lock.json')
  });
  const violations = dependencyViolations(await read(beforeTree), await read(afterTree), policy);
  // git reports paths relative to the repository root.
  if (files.some(file => file.endsWith('/package.json'))) violations.push('a nested package.json changed');
  if (await headCommit(workspace) !== beforeHead) violations.push('HEAD moved during the Tirion stage');
  state.tirionPatch = { beforeTree, afterTree, files, patchFile, patchSha256: createHash('sha256').update(patch).digest('hex'), violations };
  await saveState(checkpointPath, state);
  return state.tirionPatch;
}

async function tirionStage(state, policy) {
  // Saved once and reused on retry, so edits from an interrupted attempt stay in the diff.
  if (!state.tirionBaseline) {
    state.tirionBaseline = { tree: await snapshot(workspace, resolve('runs')), head: await headCommit(workspace), at: new Date().toISOString() };
    await saveState(checkpointPath, state);
  }
  if (!policy.candidates.length) {
    await log('tirion.skipped', { message: 'no policy-approved candidates' });
    return { skippedReason: 'no policy-approved candidates', patch: await recordPatch(state, policy) };
  }
  state.tirionAttempts = (state.tirionAttempts ?? 0) + 1;
  await saveState(checkpointPath, state);
  await log('tirion.started', { message: `attempt ${state.tirionAttempts} with ${policy.candidates.length} approved candidate(s)` });
  const result = await runTirion(policy.candidates);
  const patch = await recordPatch(state, policy);
  if (result.code !== 0) throw new Error(`Tirion did not complete; partial changes are in ${patch.patchFile}. ${result.message}`);
  await log('tirion.completed', { message: `${patch.files.length} file(s) changed` });
  return { stdout: tail(result.stdout), stderr: tail(result.stderr), patch };
}

async function verify(state, patch) {
  if (patch.violations.length) throw new Error(`Policy violation; not verifying: ${patch.violations.join('; ')}`);
  const tree = await snapshot(workspace, resolve('runs'));
  if (tree !== patch.afterTree) throw new Error('Workspace changed since the Tirion diff was recorded; not verifying.');
  const manifest = JSON.parse(await readFile(resolve(workspace, 'package.json'), 'utf8'));
  const script = manifest.scripts?.test ? 'test' : manifest.scripts?.check ? 'check' : null;
  const checks = {
    local: { status: 'skipped', script, output: 'No test or check script exists.' },
    sonar: { status: 'disabled', output: 'SONAR_ENABLED is not true; no gate was computed.' },
    tree: null
  };
  state.verifyAttempt = checks;
  if (script) {
    const result = await attempt('npm', ['run', script]);
    checks.local = { status: result.code === 0 ? 'passed' : 'failed', script, exitCode: result.code, output: tail(result.stdout + result.stderr) };
    if (result.code !== 0) throw new Error(`Local checks failed: npm run ${script}. ${result.message}`);
  }
  if (process.env.SONAR_ENABLED === 'true') {
    const scan = await sonarScan({ wait: true });
    checks.sonar = { status: sonarGate(scan), exitCode: scan.code, output: tail(scan.stdout) };
    if (checks.sonar.status !== 'passed') throw new Error(`SonarQube quality gate ${checks.sonar.status}. ${scan.message ?? ''}`);
  }
  checks.tree = await snapshot(workspace, resolve('runs'));
  return checks;
}

// Written after every run, successful or not.
async function writeEvidence(state) {
  const currentTree = await snapshot(workspace, resolve('runs')).catch(() => null);
  const receipt = buildReceipt(state, currentTree);
  await writeFile(resolve(runDir, 'change-receipt.json'), `${JSON.stringify(receipt, null, 2)}\n`);
  await writeReport(state, runDir, runId, receipt);
  await writeConsole(resolve('runs'));
}

export async function runShift(id = process.env.RUN_ID ?? new Date().toISOString().replaceAll(':', '-')) {
  runId = id;
  runDir = resolve('runs', runId);
  checkpointPath = resolve(runDir, 'checkpoint.json');
  logPath = resolve(runDir, 'events.jsonl');
  await mkdir(runDir, { recursive: true });
  const state = await loadState(checkpointPath);
  if (state.workspace && state.workspace !== workspace) {
    throw new Error(`Run ${runId} belongs to workspace ${state.workspace}; refusing to resume it against ${workspace}.`);
  }
  state.workspace = workspace;
  state.runId = runId;
  state.startedAt ??= new Date().toISOString();
  delete state.finishedAt;
  await saveState(checkpointPath, state);
  await log('shift.started', { message: `run ${runId}; workspace ${workspace}` });
  try {
    const findings = await once(state, checkpointPath, 'inspect', async () => {
      await log('scout.inspecting');
      const { sources, raw } = await inspectRepository(state);
      const triage = await agent('Night Scout', 'Summarize repository maintenance findings. Separate safe, low-risk updates from findings requiring a human. Never claim a check passed without evidence.', JSON.stringify(raw));
      await log('scout.completed');
      return { sources, raw, triage };
    });
    const tirion = await once(state, checkpointPath, 'tirion', () => tirionStage(state, findings.raw.policy));
    if (!tirion?.patch) throw new Error('This checkpoint has no Tirion before/after diff. Start a new run.');
    const verification = await once(state, checkpointPath, 'verify', async () => {
      await log('reviewer.verifying');
      const checks = await verify(state, tirion.patch);
      const review = await agent('Night Reviewer', 'Review evidence and produce a candid one-paragraph handover. Do not infer success from missing output. A Sonar status other than "passed" is not a pass.', JSON.stringify({ findings, patch: tirion, checks }));
      await log('reviewer.completed');
      return { ...checks, review };
    });
    state.finishedAt = new Date().toISOString();
    await saveState(checkpointPath, state);
    await writeEvidence(state);
    await log('shift.completed', { message: `report: ${runDir}/morning-report.md` });
    return { runId, runDir, verification };
  } catch (error) {
    await log('shift.failed', { message: error.message });
    await writeEvidence(state);
    throw error;
  }
}

export async function watchShift({
  runCycle = runShift, now = Date.now, persist = saveState,
  sleep = ms => new Promise(resolvePromise => setTimeout(resolvePromise, ms))
} = {}) {
  const durationMs = Number(process.env.SHIFT_HOURS ?? 8) * 60 * 60 * 1000;
  const intervalMs = Number(process.env.SHIFT_INTERVAL_MINUTES ?? 30) * 60 * 1000;
  if (!Number.isFinite(durationMs) || durationMs <= 0 || !Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new Error('SHIFT_HOURS and SHIFT_INTERVAL_MINUTES must be positive finite numbers.');
  }
  const start = now();
  const end = start + durationMs;
  const watchId = process.env.WATCH_ID ?? `watch-${new Date(start).toISOString().replaceAll(':', '-')}`;
  if (!/^watch-[a-zA-Z0-9._-]+$/.test(watchId)) throw new Error('Invalid WATCH_ID.');
  const path = resolve('runs', watchId, 'watch-status.json');
  const status = {
    processId: process.pid, startedAt: new Date(start).toISOString(), plannedEnd: new Date(end).toISOString(),
    status: 'running', completedCycles: 0, failedCycles: 0
  };
  await persist(path, status);
  try {
    while (now() < end) {
      const id = new Date(now()).toISOString().replaceAll(':', '-');
      status.currentRun = id;
      await persist(path, status);
      // One failed cycle must not end the watch; it is already recorded in that run's report.
      try { await runCycle(id); status.completedCycles++; }
      catch (error) {
        console.error(`Run ${id} failed: ${error.message}`);
        status.failedCycles++;
        process.exitCode = 1;
      }
      delete status.currentRun;
      await persist(path, status);
      const remaining = end - now();
      if (remaining <= 0) break;
      await sleep(Math.min(intervalMs, remaining));
    }
  } catch (error) {
    status.status = 'failed';
    throw error;
  } finally {
    if (status.status === 'running') status.status = status.failedCycles ? 'completed with errors' : 'completed';
    status.finishedAt = new Date(now()).toISOString();
    await persist(path, status);
  }
}
