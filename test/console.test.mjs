import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSupervisor, readWatches, renderConsole, writeConsole } from '../src/console.mjs';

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
  assert.match(html, /<svg class="dawn"/);
  assert.doesNotMatch(html, /unfinished\/morning-report/);
  assert.doesNotMatch(renderConsole([{ id: '../escape', status: '<script>' }]), /escape|<script>/);
});

test('watch display distinguishes a present process from an invalid or stopped record', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nightshift-watches-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'watch-live'));
  await mkdir(join(dir, 'watch-stopped'));
  const status = { startedAt: '2026-01-01T00:00:00Z', plannedEnd: '2026-01-01T06:00:00Z', status: 'running' };
  await writeFile(join(dir, 'watch-live', 'watch-status.json'), JSON.stringify({ ...status, processId: process.pid }));
  await writeFile(join(dir, 'watch-stopped', 'watch-status.json'), JSON.stringify({ ...status, processId: 0 }));
  const watches = await readWatches(dir, Date.parse('2026-01-01T03:00:00Z'));
  assert.equal(watches.find(w => w.id === 'watch-live').state, 'process present');
  assert.equal(watches.find(w => w.id === 'watch-live').percent, 50);
  assert.equal(watches.find(w => w.id === 'watch-stopped').state, 'stopped');
  assert.match(renderConsole([], { live: true, watches }), /Watch sessions/);
});

test('console displays only selected supervisor fields', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nightshift-supervisor-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = join(dir, 'supervisor-nightshift');
  await mkdir(folder);
  const at = '2026-01-01T00:00:00Z';
  await writeFile(join(folder, 'supervisor-status.json'), JSON.stringify({ state: 'monitoring', updatedAt: at, identity: 'private' }));
  await writeFile(join(folder, 'events.jsonl'), JSON.stringify({ at, event: 'supervisor.heartbeat', secret: 'private' }));
  const supervisor = await readSupervisor(dir, Date.parse(at));
  const html = renderConsole([], { supervisor });
  assert.equal(supervisor.fresh, true);
  assert.match(html, /Supervisor activity/);
  assert.doesNotMatch(html, /private/);
});
