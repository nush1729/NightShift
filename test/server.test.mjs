import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConsoleServer } from '../src/server.mjs';
import { request } from 'node:http';

test('local console shows open checkpoints and serves only reports', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nightshift-server-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'active'));
  await writeFile(join(dir, 'active', 'checkpoint.json'), JSON.stringify({
    startedAt: '2026-01-01T00:00:00Z', steps: { tirion: { status: 'running' } }
  }));
  await mkdir(join(dir, 'done'));
  await writeFile(join(dir, 'done', 'checkpoint.json'), JSON.stringify({
    finishedAt: '2026-01-01T00:01:00Z'
  }));
  await writeFile(join(dir, 'done', 'morning-report.html'), '<html>saved report</html>');
  await symlink(join(dir, 'done'), join(dir, 'linked'));
  await mkdir(join(dir, 'linked-file'));
  await symlink(join(dir, 'done', 'morning-report.html'), join(dir, 'linked-file', 'morning-report.html'));
  const server = createConsoleServer(dir);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const html = await (await fetch(base)).text();
  assert.match(html, /refresh" content="20"/);
  assert.match(html, /active/);
  assert.match(html, /Waiting for a saved report/);
  assert.match(html, /done\/morning-report.html/);
  assert.match(await (await fetch(base + '/done/morning-report.html')).text(), /saved report/);
  assert.equal((await fetch(base + '/done/checkpoint.json')).status, 404);
  assert.equal((await fetch(base + '/linked/morning-report.html')).status, 404);
  assert.equal((await fetch(base + '/linked-file/morning-report.html')).status, 404);
  assert.equal((await fetch(base + '/..%2Fprivate/morning-report.html')).status, 404);
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
  const blocked = await new Promise((resolve, reject) => {
    const req = request(base, { headers: { host: 'example.com' } }, res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(blocked, 403);
});
