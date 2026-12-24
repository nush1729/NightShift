import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finalizeWatch } from '../scripts/finalize-watch.mjs';

test('finalization waits, rejects short runs, and exports only after sufficient samples', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nightshift-finalize-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const start = Date.parse('2026-01-01T00:00:00Z');
  const sample = (minute, present) => JSON.stringify({ at: new Date(start + minute * 60000).toISOString(), processId: 123, processPresent: present });
  const put = (name, value) => writeFile(join(dir, name), value);
  assert.equal(await finalizeWatch(dir), 'waiting');
  await put('watch-status.json', JSON.stringify({ processId: 123, startedAt: new Date(start).toISOString(), plannedEnd: new Date(start + 361 * 60000).toISOString() }));
  await put('console.log', '[2026-01-01T00:00:00Z] shift.completed: private path\n');
  assert.equal(await finalizeWatch(dir), 'waiting');
  await put('observer.jsonl', sample(0, true));
  assert.equal(await finalizeWatch(dir), 'waiting');
  await put('observer.jsonl', [sample(0, true), sample(1, false)].join('\n'));
  assert.equal(await finalizeWatch(dir), 'incomplete');
  const samples = Array.from({ length: 361 }, (_, minute) => sample(minute, true));
  await put('observer.jsonl', [...samples, sample(361, false)].join('\n'));
  assert.equal(await finalizeWatch(dir), 'evidence ready');
  const output = await readFile(join(dir, 'public-run-log.jsonl'), 'utf8');
  assert.doesNotMatch(output, /private path/);
});
