import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWatchEvidence } from '../scripts/export-watch-evidence.mjs';

test('watch export requires six observed hours and removes private output', () => {
  const status = { processId: 42, startedAt: '2026-01-01T00:00:00Z', plannedEnd: '2026-01-01T06:06:00Z' };
  const log = '[2026-01-01T00:00:00Z] shift.started: run run-1; workspace /private/path\n' +
    '[2026-01-01T00:01:00Z] shift.completed: report: /private/path\n';
  const heartbeat = (at, processPresent) => JSON.stringify({ at, processPresent, processId: 42 });
  const first = heartbeat('2026-01-01T00:01:00Z', true);
  const last = heartbeat('2026-01-01T06:06:00Z', false);
  assert.throws(() => buildWatchEvidence(status, log, first), /stopped watch/);
  assert.throws(() => buildWatchEvidence(status, log, [first, last].join('\n')), /six hours/);
  const start = Date.parse(status.startedAt);
  const samples = Array.from({ length: 366 }, (_, i) => heartbeat(new Date(start + (i + 1) * 60000).toISOString(), true));
  const result = buildWatchEvidence(status, log, [...samples, heartbeat('2026-01-01T06:07:00Z', false)].join('\n'));
  assert.equal(result.summary.completedCycles, 1);
  assert.doesNotMatch(JSON.stringify(result), /private|workspace/);
});
