import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessHeartbeat, restartDecision } from '../scripts/shift-supervisor.mjs';

test('supervisor detects stale, missing and interrupted heartbeat history', () => {
  const start = Date.parse('2026-01-01T00:00:00Z');
  const sample = (minute, processPresent = true) => ({ at: new Date(start + minute * 60000).toISOString(), processPresent });
  assert.equal(assessHeartbeat([], start).state, 'waiting');
  assert.equal(assessHeartbeat([sample(0), sample(1)], start + 60000).state, 'healthy');
  assert.equal(assessHeartbeat([sample(0), sample(5)], start + 300000).state, 'gap');
  assert.equal(assessHeartbeat([sample(0)], start + 181000).state, 'gap');
  assert.equal(assessHeartbeat([sample(0), sample(1, false)], start + 60000).state, 'gap');
  assert.equal(assessHeartbeat([sample(1), sample(0)], start + 60000).state, 'gap');
});

test('successful cycles reset the consecutive startup failure limit', () => {
  assert.deepEqual(restartDecision(0, 0), { failedStarts: 1, blocked: false });
  assert.deepEqual(restartDecision(2, 0), { failedStarts: 3, blocked: true });
  assert.deepEqual(restartDecision(2, 1), { failedStarts: 0, blocked: false });
});
