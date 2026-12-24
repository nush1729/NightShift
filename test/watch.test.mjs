import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchShift } from '../src/workflow.mjs';

test('watch persists cycle progress and records failures without stopping', async () => {
  const original = { hours: process.env.SHIFT_HOURS, interval: process.env.SHIFT_INTERVAL_MINUTES,
    id: process.env.WATCH_ID, exitCode: process.exitCode };
  process.env.SHIFT_HOURS = '0.001';
  process.env.SHIFT_INTERVAL_MINUTES = '0.03';
  process.env.WATCH_ID = 'watch-fixture';
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const saved = [];
  let calls = 0;
  try {
    await watchShift({
      now: () => clock,
      sleep: async ms => { clock += ms; },
      persist: async (_path, value) => { saved.push(structuredClone(value)); },
      runCycle: async () => { if (++calls === 1) throw new Error('fixture failure'); }
    });
    assert.equal(calls, 2);
    assert.equal(saved.at(-1).status, 'completed with errors');
    assert.equal(saved.at(-1).completedCycles, 1);
    assert.equal(saved.at(-1).failedCycles, 1);
    assert.ok(saved.at(-1).finishedAt);
    process.env.SHIFT_HOURS = '0';
    await assert.rejects(watchShift(), /positive finite/);
  } finally {
    for (const [key, value] of [['SHIFT_HOURS', original.hours], ['SHIFT_INTERVAL_MINUTES', original.interval], ['WATCH_ID', original.id]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    process.exitCode = original.exitCode;
  }
});
