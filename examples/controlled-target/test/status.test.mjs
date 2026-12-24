import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusLabel } from '../src/status.mjs';

test('status labels describe health', () => {
  assert.match(statusLabel('api', true), /api: healthy/);
  assert.match(statusLabel('api', false), /api: attention/);
});
