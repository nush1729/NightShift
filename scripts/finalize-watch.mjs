import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { buildWatchEvidence } from './export-watch-evidence.mjs';

// Only publishable fields from buildWatchEvidence are written to the public files.
export async function finalizeWatch(directory) {
  const read = file => readFile(resolve(directory, file), 'utf8');
  let inputs;
  try {
    inputs = await Promise.all([read('watch-status.json'), read('console.log'), read('observer.jsonl')]);
  } catch (error) {
    if (error.code === 'ENOENT') return 'waiting';
    throw error;
  }
  const [statusText, consoleLog, observerLog] = inputs;
  const status = JSON.parse(statusText);
  const samples = observerLog.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  if (samples.at(-1)?.processPresent !== false) return 'waiting';
  let result;
  try {
    const { events, summary } = buildWatchEvidence(status, consoleLog, observerLog);
    await writeFile(resolve(directory, 'public-run-log.jsonl'), events.map(row => JSON.stringify(row)).join('\n') + '\n');
    await writeFile(resolve(directory, 'public-summary.json'), JSON.stringify(summary, null, 2) + '\n');
    result = { state: 'evidence ready', completedCycles: summary.completedCycles, failedCycles: summary.failedCycles };
  } catch (error) {
    result = { state: 'incomplete', reason: error.message };
  }
  await writeFile(resolve(directory, 'finalization.json'), JSON.stringify({ ...result, at: new Date().toISOString() }, null, 2) + '\n');
  return result.state;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const id = process.argv[2];
  if (!/^watch-[a-zA-Z0-9._-]+$/.test(id ?? '')) throw new Error('Usage: node scripts/finalize-watch.mjs watch-<id>');
  const directory = resolve('runs', id);
  let status;
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      status = JSON.parse(await readFile(resolve(directory, 'watch-status.json'), 'utf8'));
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await delay(1000);
    }
  }
  if (!status) throw new Error('Watch status did not appear within two minutes.');
  const deadline = Date.parse(status.plannedEnd) + 10 * 60_000;
  if (!Number.isFinite(deadline)) throw new Error('Invalid planned end.');
  while (true) {
    const state = await finalizeWatch(directory);
    if (state !== 'waiting') { console.log(state); break; }
    if (Date.now() > deadline) {
      await writeFile(resolve(directory, 'finalization.json'), JSON.stringify({ state: 'timed out', at: new Date().toISOString() }) + '\n');
      break;
    }
    await delay(60_000);
  }
}
