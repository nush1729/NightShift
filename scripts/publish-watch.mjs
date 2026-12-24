import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const eventsAllowed = new Set(['watch.heartbeat', 'shift.started', 'shift.completed', 'shift.failed',
  'scout.inspecting', 'scout.completed', 'tirion.started', 'tirion.completed', 'tirion.skipped',
  'reviewer.verifying', 'reviewer.completed']);
const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9._-]+$/.test(value);
const timestamp = value => {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw new Error('Invalid evidence timestamp.');
  return new Date(time).toISOString();
};

// Rebuild the public files from an allowlist before sending anything to GitHub.
export function publicEvidence(summary, log) {
  const start = Date.parse(summary.startedAt);
  const rows = log.trim().split('\n').filter(Boolean).map(line => {
    const row = JSON.parse(line);
    if (!eventsAllowed.has(row.event)) throw new Error('Unknown evidence event.');
    return { at: timestamp(row.at), event: row.event,
      ...(row.event === 'watch.heartbeat' && typeof row.processPresent === 'boolean' ? { processPresent: row.processPresent } : {}),
      ...(row.event === 'shift.started' && safeId(row.run) ? { run: row.run } : {}) };
  });
  const beats = rows.filter(row => row.event === 'watch.heartbeat');
  const times = beats.map(row => Date.parse(row.at));
  const gaps = times.slice(1).map((time, i) => time - times[i]);
  const lastPresent = beats.filter(row => row.processPresent === true).at(-1);
  const elapsed = Date.parse(lastPresent?.at) - start;
  if (!Number.isFinite(start) || !Number.isFinite(elapsed) || elapsed < 21600000 ||
      !times.length || times[0] < start || times[0] - start > 180000 ||
      gaps.some(gap => gap < 0 || gap > 180000) || beats.at(-1)?.processPresent !== false ||
      beats.slice(0, -1).some(row => row.processPresent !== true) ||
      !rows.some(row => row.event === 'shift.completed')) throw new Error('Six continuous observed hours are required.');
  const result = {
    startedAt: timestamp(summary.startedAt), plannedEnd: timestamp(summary.plannedEnd),
    firstPresentAt: beats[0].at, lastPresentAt: lastPresent.at, observedStoppedAt: beats.at(-1).at,
    observedElapsedMs: elapsed, maxHeartbeatGapMs: Math.max(0, ...gaps),
    completedCycles: rows.filter(row => row.event === 'shift.completed').length,
    failedCycles: rows.filter(row => row.event === 'shift.failed').length,
    note: 'Process presence is sampled. Review cycle receipts for local checks and Sonar status.'
  };
  return { log: rows.map(row => JSON.stringify(row)).join('\n') + '\n', summary: JSON.stringify(result, null, 2) + '\n' };
}

// Publish only counts and enumerated outcomes from local receipts.
export function morningReport(log, receipts) {
  const rows = log.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  const completed = rows.filter(row => row.event === 'shift.completed').length;
  const failed = rows.filter(row => row.event === 'shift.failed').length;
  const counts = { reviewed: 0, invoked: 0, skipped: 0, localPassed: 0, sonarPassed: 0,
    sonarDisabled: 0, eligible: 0, missing: 0 };
  for (const receipt of receipts) {
    if (!receipt || receipt.version !== 1) { counts.missing++; continue; }
    counts.reviewed++;
    if (receipt.tirion?.invoked === true) counts.invoked++;
    else if (receipt.tirion?.invoked === false) counts.skipped++;
    if (receipt.verification?.local?.status === 'passed') counts.localPassed++;
    if (receipt.verification?.sonar?.status === 'passed') counts.sonarPassed++;
    if (receipt.verification?.sonar?.status === 'disabled') counts.sonarDisabled++;
    if (receipt.mergeEligible === true) counts.eligible++;
  }
  const attention = [
    ...(failed ? [`${failed} workflow cycle(s) failed.`] : []),
    ...(counts.missing || counts.reviewed < completed ? ['Some completed cycles lack readable receipts.'] : []),
    ...(counts.sonarDisabled ? ['SonarQube was disabled in some cycles. Check the independent CI gate before merging.'] : []),
    ...(counts.skipped ? ['Tirion skipped cycles without an approved change. Review the maintenance backlog.'] : [])
  ];
  return ['# NightShift morning report', '', '## Overnight handover', '',
    `- Completed cycles: ${completed}`, `- Failed cycles: ${failed}`,
    `- Receipts reviewed: ${counts.reviewed}`, `- Tirion invoked: ${counts.invoked}`,
    `- Tirion skipped: ${counts.skipped}`, `- Local checks passed: ${counts.localPassed}`,
    `- Sonar gates passed in cycles: ${counts.sonarPassed}`,
    `- Sonar disabled in cycles: ${counts.sonarDisabled}`,
    `- Changes eligible for human review: ${counts.eligible}`, '', '## Needs attention', '',
    ...(attention.length ? attention.map(item => `- ${item}`) : ['- Review eligible changes and the current CI quality gate before merging.']),
    '', 'Counts come from recorded cycle receipts. Eligibility does not mean a change was merged.', ''
  ].join('\n');
}

async function readCycleReceipts(log) {
  const rows = log.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  const receipts = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].event !== 'shift.started' || !safeId(rows[i].run)) continue;
    const end = rows.slice(i + 1).find(row => row.event === 'shift.completed' ||
      row.event === 'shift.failed' || row.event === 'shift.started');
    if (end?.event !== 'shift.completed') continue;
    try {
      receipts.push(JSON.parse(await readFile(resolve('runs', rows[i].run, 'change-receipt.json'), 'utf8')));
    } catch { receipts.push(null); }
  }
  return receipts;
}

const git = (args, options = {}) => {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  delete env.SONAR_TOKEN;
  return execFileSync('git', args, { encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024, env, ...options });
};

async function github(repo, path, token, body) {
  const response = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
  return response.json();
}

export async function publishWatch(id, repo, { runGit = git, callGithub = github } = {}) {
  if (!/^watch-[a-zA-Z0-9._-]+$/.test(id ?? '') || !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9._-]+$/.test(repo ?? '')) {
    throw new Error('A valid watch ID and GitHub repository are required.');
  }
  const origin = runGit(['remote', 'get-url', 'origin']).trim();
  if (origin.replace(/\.git$/, '').toLowerCase() !== `https://github.com/${repo}`.toLowerCase()) {
    throw new Error('The configured repository does not match origin.');
  }
  const folder = resolve('runs', id);
  const [finalization, summary, log] = await Promise.all(
    ['finalization.json', 'public-summary.json', 'public-run-log.jsonl'].map(name => readFile(join(folder, name), 'utf8'))
  );
  if (JSON.parse(finalization).state !== 'evidence ready') throw new Error('Evidence is not ready.');
  const files = publicEvidence(JSON.parse(summary), log);
  const branch = `evidence/${id}`;
  const destination = `runs/evidence-${id}`;
  const receipts = await readCycleReceipts(files.log);
  const paths = { [`${destination}/public-run-log.jsonl`]: files.log,
    [`${destination}/public-summary.json`]: files.summary,
    [`${destination}/morning-report.md`]: morningReport(files.log, receipts) };
  let credential;
  try { credential = runGit(['credential', 'fill'], { input: `protocol=https\nhost=github.com\npath=${repo}.git\n\n` }); }
  catch { throw new Error('GitHub credentials are unavailable.'); }
  const token = /^password=(.+)$/m.exec(credential)?.[1];
  if (!token) throw new Error('GitHub credentials are unavailable.');
  const remote = runGit(['ls-remote', '--heads', 'origin', `refs/heads/${branch}`]).trim();
  if (remote) {
    runGit(['fetch', 'origin', `refs/heads/${branch}`]);
    for (const [path, contents] of Object.entries(paths)) {
      if (runGit(['show', `FETCH_HEAD:${path}`]) !== contents) throw new Error('Existing evidence branch differs.');
    }
  } else {
    const temp = await mkdtemp(join(tmpdir(), 'nightshift-publish-'));
    const tree = join(temp, 'worktree');
    let added = false;
    try {
      runGit(['fetch', 'origin', 'main']);
      runGit(['worktree', 'add', '--detach', tree, 'FETCH_HEAD']);
      added = true;
      for (const [path, contents] of Object.entries(paths)) {
        const file = join(tree, path);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, contents, { mode: 0o644 });
      }
      runGit(['add', '-f', '--', ...Object.keys(paths)], { cwd: tree });
      runGit(['commit', '-m', 'Add unattended watch evidence'], { cwd: tree });
      runGit(['push', 'origin', `HEAD:refs/heads/${branch}`], { cwd: tree });
    } finally {
      if (added) runGit(['worktree', 'remove', '--force', tree]);
      await rm(temp, { recursive: true, force: true });
    }
  }
  const owner = repo.split('/')[0];
  const existing = await callGithub(repo, `pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`, token);
  const pr = existing[0] ?? await callGithub(repo, 'pulls', token, {
    title: 'Add unattended watch evidence', head: branch, base: 'main',
    body: `Adds the sanitized timestamped run log and summary from the completed watch. The summary records observed elapsed time and cycle failures.\n\nEvidence SHA-256: ${createHash('sha256').update(files.log).digest('hex')}`
  });
  return { url: pr.html_url, branch };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await publishWatch(process.argv[2], process.argv[3]);
  console.log(result.url);
}
