import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderConsole, writeConsole } from '../src/console.mjs';

test('console indexes saved reports and rejects unsafe paths', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nightshift-console-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'shift-1'));
  await writeFile(join(dir, 'shift-1', 'checkpoint.json'), JSON.stringify({
    startedAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:01:00Z'
  }));
  await writeFile(join(dir, 'shift-1', 'morning-report.html'), '<html></html>');
  await mkdir(join(dir, 'unfinished'));
  const html = await readFile(await writeConsole(dir), 'utf8');
  assert.match(html, /shift-1\/morning-report.html/);
  assert.match(html, /Completed/);
  assert.doesNotMatch(html, /unfinished\/morning-report/);
  assert.doesNotMatch(renderConsole([{ id: '../escape', status: '<script>' }]), /escape|<script>/);
});
