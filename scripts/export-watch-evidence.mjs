import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const lines = input => input.trim().split('\n').filter(Boolean);

// Export only allowlisted fields. Raw worker output and local paths stay local.
export function buildWatchEvidence(status, consoleLog, observerLog) {
  const start = Date.parse(status.startedAt);
  const observed = lines(observerLog).map(line => JSON.parse(line));
  const last = observed.at(-1);
  const lastPresent = observed.filter(row => row.processPresent === true).at(-1);
  const gaps = observed.slice(1).map((row, i) => Date.parse(row.at) - Date.parse(observed[i].at));
  if (!Number.isFinite(start) || !Number.isFinite(Date.parse(lastPresent?.at)) ||
      last?.processPresent !== false || !lastPresent ||
      observed.some((row, i) => row.processId !== status.processId || !Number.isFinite(Date.parse(row.at)) ||
        (i < observed.length - 1 && row.processPresent !== true)) ||
      gaps.some(gap => gap < 0 || gap > 180000) ||
      Date.parse(lastPresent.at) - start < 6 * 60 * 60 * 1000) {
    throw new Error('A stopped watch with at least six hours of observed elapsed time is required.');
  }
  const workflow = lines(consoleLog).flatMap(line => {
    const match = /^\[([^\]]+)\] ([a-z]+\.[a-z]+)(?:: (.*))?$/.exec(line);
    if (!match || !Number.isFinite(Date.parse(match[1]))) return [];
    const [, at, event, message = ''] = match;
    const allowed = ['shift.started', 'shift.completed', 'shift.failed', 'scout.inspecting', 'scout.completed',
      'tirion.started', 'tirion.completed', 'tirion.skipped', 'reviewer.verifying', 'reviewer.completed'];
    if (!allowed.includes(event)) return [];
    const run = event === 'shift.started' ? /^run ([a-zA-Z0-9._-]+);/.exec(message)?.[1] : undefined;
    return [{ at, event, ...(run ? { run } : {}) }];
  });
  if (!workflow.some(row => row.event === 'shift.completed')) throw new Error('No completed cycle was recorded.');
  const heartbeats = observed.map(({ at, processPresent }) => ({ at, event: 'watch.heartbeat', processPresent }));
  const events = [...workflow, ...heartbeats].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const summary = {
    startedAt: status.startedAt, plannedEnd: status.plannedEnd, firstPresentAt: observed[0].at, lastPresentAt: lastPresent.at,
    observedStoppedAt: last.at, observedElapsedMs: Date.parse(lastPresent.at) - start,
    maxHeartbeatGapMs: Math.max(0, ...gaps),
    completedCycles: workflow.filter(row => row.event === 'shift.completed').length,
    failedCycles: workflow.filter(row => row.event === 'shift.failed').length,
    note: 'Process presence is sampled. Check each cycle receipt for verification status; elapsed time alone does not prove a passing gate.'
  };
  return { events, summary };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const id = process.argv[2];
  if (!/^watch-[a-zA-Z0-9._-]+$/.test(id ?? '')) throw new Error('Usage: node scripts/export-watch-evidence.mjs watch-<id>');
  const directory = resolve('runs', id);
  const [status, consoleLog, observerLog] = await Promise.all(
    ['watch-status.json', 'console.log', 'observer.jsonl'].map(file => readFile(resolve(directory, file), 'utf8'))
  );
  const { events, summary } = buildWatchEvidence(JSON.parse(status), consoleLog, observerLog);
  await writeFile(resolve(directory, 'public-run-log.jsonl'), events.map(row => JSON.stringify(row)).join('\n') + '\n');
  await writeFile(resolve(directory, 'public-summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log('Exported sanitized watch evidence.');
}
