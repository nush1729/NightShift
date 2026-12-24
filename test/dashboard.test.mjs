// Saved-artifact fixtures only; no scanner, worker or target workspace is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildReceipt } from '../src/receipt.mjs';
import { renderDashboard } from '../src/dashboard.mjs';
import { regenerateReport } from '../src/report.mjs';
import { applyPolicy, buildDecisionCards } from '../src/policy.mjs';

function checkpoint(sonar = 'passed', local = 'passed') {
  const policy = applyPolicy(buildDecisionCards({ outdated: { small: { current: '1.0.0', latest: '1.0.1' } } }));
  const patch = { files: ['package.json'], beforeTree: 'before', afterTree: 'after', violations: [] };
  const checks = { local: { status: local, script: 'test' }, sonar: { status: sonar }, tree: 'after' };
  return {
    runId: 'fixture', workspace: 'fixture-repo', finishedAt: '2026-01-01T02:32:00.000Z',
    steps: {
      inspect: { status: 'done', output: { raw: { policy }, sources: { audit: 'ok' } } },
      tirion: { status: 'done', output: { patch } },
      verify: { status: 'done', output: checks }
    }
  };
}

test('all artifact text is inert, including details, titles, paths and errors', () => {
  const attack = `</title><script>alert("&'x")</script><img src=x>`;
  const escaped = '&lt;/title&gt;&lt;script&gt;alert(&quot;&amp;&#39;x&quot;)&lt;/script&gt;&lt;img src=x&gt;';
  const state = checkpoint();
  state.workspace = attack;
  state.interruptions = [{ stage: attack, startedAt: attack, detectedAt: attack }];
  state.steps.inspect.output.sources.audit = attack;
  state.steps.inspect.output.raw.policy.held.push({ kind: 'security', package: attack, title: attack, severity: attack, risk: attack });
  state.steps.tirion.output.patch.files.push(attack);
  state.steps.tirion.output.patch.violations.push(attack);
  state.steps.verify.output.local.output = attack;
  state.steps.verify.output.sonar.output = attack;
  state.steps.verify.output.review = attack;
  state.steps[attack] = { status: 'failed', error: attack };
  const html = renderDashboard(state, attack, buildReceipt(state, 'after'));
  assert.ok(html.includes(`<title>Morning report · ${escaped}`));
  assert.ok(html.includes(`<code>${escaped}</code>`));
  assert.ok(html.includes(`policy violation: ${escaped}`));
  assert.ok(html.includes(`<pre>${escaped}</pre>`));
  assert.ok(!html.includes(attack));
  assert.doesNotMatch(html, /<(script|img|link|iframe|object|embed|base)\b|\bsrc=['"]|@import|url\(/i);
  const links = [...html.matchAll(/\bhref="([^"]*)"/g)].map(match => match[1]);
  assert.deepEqual(links, ['#overview', '#workflow', '#verification', '#risk', '#history']);
  assert.match(html, /default-src 'none'/);
});

test('failed verification retains attempted checks, command output and error', () => {
  const state = checkpoint('not_run', 'failed');
  state.verifyAttempt = state.steps.verify.output;
  state.verifyAttempt.local.output = 'fixture assertion failed';
  state.verifyAttempt.local.exitCode = 1;
  state.steps.verify = { status: 'failed', error: 'Local checks failed: npm run test' };
  delete state.finishedAt;
  const html = renderDashboard(state, 'fixture', buildReceipt(state));
  assert.match(html, /local checks: failed/);
  assert.match(html, /npm run test · Exit 1/);
  assert.match(html, /fixture assertion failed/);
  assert.match(html, /Local checks failed: npm run test/);
  assert.match(html, /SonarQube quality gate: not_run/);
  assert.match(html, /Finished: Not recorded/);
});

test('no uncomputed or missing gate can appear merge eligible', () => {
  for (const status of ['failed', 'not_computed', 'timed_out', 'unknown', null]) {
    const state = checkpoint(status);
    const html = renderDashboard(state, 'fixture', buildReceipt(state, 'after'));
    assert.ok(html.includes(`SonarQube quality gate: ${status ?? 'not_run'}`));
    assert.match(html, /Not eligible to merge/);
    assert.doesNotMatch(html, /Eligible for human review/);
  }
});

test('replay fails closed on missing, malformed, stale or contradictory receipts', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nightshift-report-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(regenerateReport(dir, 'fixture'), { code: 'ENOENT' });
  const resumed = checkpoint();
  const stale = buildReceipt(resumed, 'after');
  stale.generatedAt = '2026-01-01T02:31:00.000Z';
  await writeFile(join(dir, 'checkpoint.json'), JSON.stringify(resumed));
  await writeFile(join(dir, 'change-receipt.json'), JSON.stringify(stale));
  assert.match(await regenerateReport(dir, 'fixture'), /Merge eligible:\*\* no[\s\S]*stale/);
  await rm(join(dir, 'change-receipt.json'));

  const state = checkpoint('failed');
  const contradictory = { ...buildReceipt(state, 'after'), mergeEligible: true, blockers: [] };
  await writeFile(join(dir, 'checkpoint.json'), JSON.stringify(state));
  for (const contents of [null, '{', JSON.stringify(buildReceipt(resumed, 'after')), JSON.stringify(contradictory)]) {
    if (contents) await writeFile(join(dir, 'change-receipt.json'), contents);
    const markdown = await regenerateReport(dir, 'fixture');
    const html = await readFile(join(dir, 'morning-report.html'), 'utf8');
    assert.match(markdown, /Merge eligible:\*\* no/);
    assert.match(html, /Not eligible to merge/);
    assert.match(html, /SonarQube quality gate: failed/);
  }
});
