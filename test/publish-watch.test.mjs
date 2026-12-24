import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { morningReport, publicEvidence, publishWatch } from '../scripts/publish-watch.mjs';

test('morning report exposes outcomes and omissions without receipt contents', () => {
  const log = [{ event: 'shift.completed' }, { event: 'shift.failed' }].map(JSON.stringify).join('\n');
  const report = morningReport(log, [{ version: 1, secret: 'private',
    tirion: { invoked: false }, verification: { local: { status: 'passed' }, sonar: { status: 'disabled' } },
    mergeEligible: false }]);
  assert.match(report, /Completed cycles: 1/);
  assert.match(report, /Failed cycles: 1/);
  assert.match(report, /Tirion skipped: 1/);
  assert.match(report, /Sonar disabled in cycles: 1/);
  assert.doesNotMatch(report, /private/);
});

test('public evidence strips private fields and requires continuous sampled time', async () => {
  const start = Date.parse('2026-01-01T00:00:00Z');
  const at = minute => new Date(start + minute * 60000).toISOString();
  const summary = { startedAt: at(0), plannedEnd: at(361), secret: 'private' };
  const rows = Array.from({ length: 361 }, (_, minute) => ({ at: at(minute), event: 'watch.heartbeat', processPresent: true, secret: 'private' }));
  rows.push({ at: at(360), event: 'shift.completed', message: 'private' });
  rows.push({ at: at(361), event: 'watch.heartbeat', processPresent: false });
  const log = rows => rows.map(row => JSON.stringify(row)).join('\n');
  const result = publicEvidence(summary, log(rows));
  assert.doesNotMatch(result.log + result.summary, /private/);
  assert.equal(JSON.parse(result.summary).completedCycles, 1);
  assert.throws(() => publicEvidence(summary, log(rows.slice(5))), /continuous/);
  assert.throws(() => publicEvidence(summary, log(rows.filter((_, i) => i !== 10 && i !== 11 && i !== 12))), /continuous/);
  assert.throws(() => publicEvidence(summary, log([...rows, { at: at(362), event: 'unknown' }])), /Unknown/);
  await assert.rejects(publishWatch('../bad', 'owner/repo'), /valid watch ID/);
});

test('publisher creates and reuses an evidence branch using a local Git remote', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'nightshift-publish-test-'));
  const root = join(temp, 'repo');
  const remote = join(temp, 'remote.git');
  const previous = process.cwd();
  t.after(() => rm(temp, { recursive: true, force: true }));
  await mkdir(root);
  const git = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git(['init', '--bare', remote], temp);
  git(['init', '-b', 'main']);
  git(['config', 'user.name', 'Fixture']);
  git(['config', 'user.email', 'fixture@example.invalid']);
  await writeFile(join(root, 'README.md'), 'fixture\n');
  git(['add', 'README.md']);
  git(['commit', '-m', 'Initial fixture']);
  git(['remote', 'add', 'origin', remote]);
  git(['push', 'origin', 'main']);
  const id = 'watch-fixture';
  const folder = join(root, 'runs', id);
  await mkdir(folder, { recursive: true });
  const start = Date.parse('2026-01-01T00:00:00Z');
  const at = minute => new Date(start + minute * 60000).toISOString();
  const rows = Array.from({ length: 361 }, (_, minute) => ({ at: at(minute), event: 'watch.heartbeat', processPresent: true }));
  rows.push({ at: at(360), event: 'shift.completed' }, { at: at(361), event: 'watch.heartbeat', processPresent: false });
  await writeFile(join(folder, 'finalization.json'), JSON.stringify({ state: 'evidence ready' }));
  await writeFile(join(folder, 'public-summary.json'), JSON.stringify({ startedAt: at(0), plannedEnd: at(361) }));
  await writeFile(join(folder, 'public-run-log.jsonl'), rows.map(row => JSON.stringify(row)).join('\n'));
  const runGit = (args, options = {}) => {
    if (args[0] === 'remote') return 'https://github.com/owner/repo.git\n';
    if (args[0] === 'credential') return 'password=fixture-token\n';
    return git(args, options.cwd ?? root);
  };
  let posts = 0;
  const callGithub = async (_repo, _path, token, body) => {
    assert.equal(token, 'fixture-token');
    if (body) { posts++; return { html_url: 'https://github.com/owner/repo/pull/1' }; }
    return posts ? [{ html_url: 'https://github.com/owner/repo/pull/1' }] : [];
  };
  process.chdir(root);
  try {
    const first = await publishWatch(id, 'owner/repo', { runGit, callGithub });
    const second = await publishWatch(id, 'owner/repo', { runGit, callGithub });
    assert.equal(first.url, second.url);
    assert.equal(posts, 1);
    const saved = git(['--git-dir', remote, 'show', 'refs/heads/evidence/watch-fixture:runs/evidence-watch-fixture/public-summary.json']);
    assert.equal(JSON.parse(saved).observedElapsedMs, 21600000);
    assert.match(git(['--git-dir', remote, 'show', 'refs/heads/evidence/watch-fixture:runs/evidence-watch-fixture/morning-report.md']), /morning report/);
    assert.match(await readFile(join(folder, 'finalization.json'), 'utf8'), /evidence ready/);
  } finally { process.chdir(previous); }
});
