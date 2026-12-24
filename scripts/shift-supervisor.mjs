import { execFileSync, spawn } from 'node:child_process';
import { appendFile, mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { publishWatch } from './publish-watch.mjs';
import { finalizeWatch } from './finalize-watch.mjs';

const gapLimit = 180_000;
const validId = id => /^watch-[a-zA-Z0-9._-]+$/.test(id ?? '');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));

export function assessHeartbeat(samples, now = Date.now()) {
  if (!samples.length) return { state: 'waiting' };
  if (samples.some(sample => sample.processPresent !== true)) return { state: 'gap', reason: 'heartbeat reports a stopped process' };
  const times = samples.map(sample => Date.parse(sample.at));
  if (times.some(time => !Number.isFinite(time)) || times.some((time, i) => i > 0 && time < times[i - 1])) {
    return { state: 'gap', reason: 'invalid heartbeat timestamps' };
  }
  const largestGap = Math.max(0, ...times.slice(1).map((time, i) => time - times[i]));
  if (largestGap > gapLimit) return { state: 'gap', reason: 'heartbeat history contains a gap', largestGap };
  if (now - times.at(-1) > gapLimit) return { state: 'gap', reason: 'heartbeat is stale', largestGap };
  return { state: 'healthy', largestGap };
}

export function restartDecision(previousFailedStarts, completedCycles) {
  const failedStarts = completedCycles > 0 ? 0 : previousFailedStarts + 1;
  return { failedStarts, blocked: failedStarts >= 3 };
}

function watchIdentity(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1) return null;
  try {
    const line = execFileSync('/bin/ps', ['-p', String(pid), '-o', 'pgid=', '-o', 'lstart=', '-o', 'command='], { encoding: 'utf8' }).trim();
    const match = /^(\d+)\s+(.{24})\s+(.+)$/.exec(line);
    if (!match || Number(match[1]) !== pid || !match[3].includes('src/cli.mjs watch')) return null;
    return `${pid}:${match[2]}:${match[3]}`;
  } catch { return null; }
}

async function atomicJson(path, value) {
  const temp = `${path}.tmp`;
  await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  await rename(temp, path);
}

async function detached(command, args, logPath, env) {
  const log = await open(logPath, 'a', 0o600);
  try {
    const child = spawn(command, args, { cwd: process.cwd(), env, detached: true, stdio: ['ignore', log.fd, log.fd] });
    await new Promise((resolveSpawn, reject) => { child.once('spawn', resolveSpawn); child.once('error', reject); });
    child.unref();
    return child.pid;
  } finally { await log.close(); }
}

export async function supervise(initialId) {
  if (!validId(initialId)) throw new Error('Provide a valid initial watch ID.');
  const root = resolve('runs/supervisor-nightshift');
  await mkdir(root, { recursive: true, mode: 0o700 });
  const lockPath = resolve(root, 'supervisor.lock');
  let lock;
  try { lock = await open(lockPath, 'wx', 0o600); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const oldPid = Number(await readFile(lockPath, 'utf8'));
    try { process.kill(oldPid, 0); throw new Error('A supervisor is already running.'); }
    catch (check) { if (check.code !== 'ESRCH') throw check; }
    await unlink(lockPath);
    lock = await open(lockPath, 'wx', 0o600);
  }
  await lock.writeFile(String(process.pid));
  await lock.close();
  const cleanup = () => { void unlink(lockPath).catch(() => {}); };
  process.once('SIGTERM', () => { cleanup(); process.exit(0); });
  process.once('SIGINT', () => { cleanup(); process.exit(0); });
  const statusPath = resolve(root, 'supervisor-status.json');
  const eventPath = resolve(root, 'events.jsonl');
  const emit = async (event, detail = {}) => appendFile(eventPath, JSON.stringify({ at: new Date().toISOString(), event, ...detail }) + '\n', { mode: 0o600 });
  let state;
  try { state = await readJson(statusPath); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    state = { watchId: initialId, restarts: 0, state: 'monitoring' };
  }
  if (['complete', 'blocked'].includes(state.state)) { await unlink(lockPath); return; }
  const env = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
    SHIFT_HOURS: '6.1', SHIFT_INTERVAL_MINUTES: '30', SONAR_ENABLED: 'false', OMEGA_AGENT_PROVIDER: 'claude-code' };
  let pendingReason;
  await emit('supervisor.started', { watchId: state.watchId });
  while (true) {
    const folder = resolve('runs', state.watchId);
    let status;
    try { status = await readJson(resolve(folder, 'watch-status.json')); }
    catch { status = null; }
    const identity = status && watchIdentity(status.processId);
    if (identity && !state.identity) state.identity = identity;
    const sameProcess = Boolean(identity && identity === state.identity);
    let heartbeat = { state: 'waiting' };
    try {
      const raw = await readFile(resolve(folder, 'observer.jsonl'), 'utf8');
      heartbeat = assessHeartbeat(raw.trim().split('\n').filter(Boolean).map(line => JSON.parse(line)));
    } catch { /* The observer may still be starting. */ }
    if (heartbeat.state === 'waiting' && status && Date.now() - Date.parse(status.startedAt) > gapLimit) {
      heartbeat = { state: 'gap', reason: 'observer did not start' };
    }
    if (heartbeat.state === 'gap') pendingReason = heartbeat.reason;
    if (!sameProcess) {
      let final;
      try { final = await readJson(resolve(folder, 'finalization.json')); } catch { /* Finalizer may still be writing. */ }
      if (!final && ['completed', 'completed with errors'].includes(status?.status)) {
        // Recover if the separate finalizer exited before its input files appeared.
        try {
          await finalizeWatch(folder);
          final = await readJson(resolve(folder, 'finalization.json'));
        } catch (error) {
          if (error.code !== 'ENOENT') await emit('finalization.failed', { watchId: state.watchId });
        }
      }
      if (final?.state === 'evidence ready') {
        if (process.env.NIGHTSHIFT_PUBLISH_REPOSITORY) {
          try {
            const publication = await publishWatch(state.watchId, process.env.NIGHTSHIFT_PUBLISH_REPOSITORY);
            state.publicationUrl = publication.url;
            await emit('publication.created', { watchId: state.watchId, url: publication.url });
          } catch {
            state.state = 'publication pending';
            state.updatedAt = new Date().toISOString();
            await atomicJson(statusPath, state);
            await emit('publication.failed', { watchId: state.watchId });
            await delay(300_000);
            continue;
          }
        }
        state.state = 'complete';
        await emit('supervisor.completed', { watchId: state.watchId });
        await atomicJson(statusPath, state);
        await unlink(lockPath);
        return;
      }
      if (!final && status && Date.now() >= Date.parse(status.plannedEnd) && Date.now() < Date.parse(status.plannedEnd) + 180_000) {
        await delay(30_000);
        continue;
      }
      pendingReason ??= 'watch process stopped before evidence was ready';
    }
    // Let an active cycle finish and save its checkpoint before ending a watch.
    if (pendingReason && (!sameProcess || !status?.currentRun)) {
      await emit('watch.interrupted', { watchId: state.watchId, reason: pendingReason });
      if (sameProcess) {
        try { process.kill(-status.processId, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
        for (let i = 0; i < 100 && watchIdentity(status.processId) === identity; i++) await delay(100);
        if (watchIdentity(status.processId) === identity) throw new Error('Previous watch did not stop.');
      }
      const decision = restartDecision(state.failedStarts ?? 0, status?.completedCycles ?? 0);
      state.failedStarts = decision.failedStarts;
      if (decision.blocked) {
        state.state = 'blocked';
        state.reason = 'Three consecutive watches stopped before completing a cycle';
        await atomicJson(statusPath, state);
        await emit('supervisor.blocked', { reason: state.reason });
        await unlink(lockPath);
        return;
      }
      state.restarts++;
      state.watchId = `watch-auto-${Date.now()}`;
      delete state.identity;
      state.updatedAt = new Date().toISOString();
      await atomicJson(statusPath, state);
      const next = resolve('runs', state.watchId);
      await mkdir(next, { recursive: true, mode: 0o700 });
      await detached(process.execPath, ['--env-file-if-exists=.env', 'src/cli.mjs', 'watch'], resolve(next, 'console.log'),
        { ...env, WATCH_ID: state.watchId });
      for (let i = 0; i < 100; i++) {
        try { await readJson(resolve(next, 'watch-status.json')); break; } catch { await delay(100); }
      }
      await detached('python3', ['scripts/observe-watch.py', resolve(next, 'watch-status.json')], resolve(next, 'observer.log'), env);
      await detached(process.execPath, ['scripts/finalize-watch.mjs', state.watchId], resolve(next, 'finalizer.log'), env);
      await emit('watch.restarted', { watchId: state.watchId, restarts: state.restarts });
      pendingReason = undefined;
    }
    state.updatedAt = new Date().toISOString();
    state.heartbeat = heartbeat.state;
    state.completedCycles = status?.completedCycles ?? 0;
    state.failedCycles = status?.failedCycles ?? 0;
    await atomicJson(statusPath, state);
    await emit('supervisor.heartbeat', { watchId: state.watchId, heartbeat: state.heartbeat,
      completedCycles: state.completedCycles, failedCycles: state.failedCycles });
    await delay(60_000);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await supervise(process.argv[2]);
}
