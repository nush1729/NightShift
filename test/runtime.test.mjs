// Fixture tests. npm, Omega, Tirion and sonar-scanner are stand-in scripts in temp
// directories, so nothing here is evidence of a real shift or a real Sonar result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readNpmResult, sonarGate } from '../src/evidence.mjs';
import { applyPolicy, buildDecisionCards } from '../src/policy.mjs';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const outdatedPatch = { leftpad: { current: '1.0.0', wanted: '1.0.1', latest: '1.0.1' } };

function fixture({ outdated = outdatedPatch, audit = { vulnerabilities: {} }, tirion = '', scanner = 'process.exit(0)' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'nightshift-test-'));
  const repo = join(root, 'repo');
  const bin = join(root, 'bin');
  execFileSync('mkdir', [repo, bin]);
  const script = (name, body) => {
    writeFileSync(join(bin, name), `#!${process.execPath}\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  script('npm', `
    const [command] = process.argv.slice(2);
    if (command === 'outdated') { console.log(${JSON.stringify(JSON.stringify(outdated))}); process.exitCode = 1; }
    if (command === 'audit') console.log(${JSON.stringify(JSON.stringify(audit))});`);
  script('omega', `console.log('{"fixture":true}')`);
  script('tirion', `
    const fs = require('node:fs');
    fs.appendFileSync(${JSON.stringify(join(root, 'prompts.txt'))}, process.argv[3] + '\\n');
    const bump = version => {
      const manifest = JSON.parse(fs.readFileSync('package.json'));
      manifest.dependencies.leftpad = version;
      fs.writeFileSync('package.json', JSON.stringify(manifest, null, 2));
    };
    ${tirion || "bump('1.0.1');"}`);
  script('sonar-scanner', scanner);
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ scripts: { test: 'true' }, dependencies: { leftpad: '1.0.0', big: '1.0.0' } }, null, 2));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: repo });
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'base');

  const run = (env = {}) => spawnSync(process.execPath, [cli, 'run'], {
    cwd: root, encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, WORKSPACE: repo, RUN_ID: 'r', OMEGA_BIN: join(bin, 'omega'), TIRION_BIN: join(bin, 'tirion'), ...env }
  });
  const read = file => readFileSync(join(root, 'runs', 'r', file), 'utf8');
  return { root, repo, run, read, receipt: () => JSON.parse(read('change-receipt.json')) };
}

test('unusable npm output is a failure, not an empty result', () => {
  assert.equal(readNpmResult('audit', { code: 1, stdout: '{"error":{"code":"ENOLOCK","summary":"no lockfile"}}' }).ok, false);
  assert.equal(readNpmResult('audit', { code: 0, stdout: '' }).ok, false);
  assert.equal(readNpmResult('outdated', { code: null, stdout: '', message: 'timed out' }).ok, false);
  assert.equal(readNpmResult('outdated', { code: 1, stdout: '{}', truncated: true }).ok, false);
  assert.deepEqual(readNpmResult('outdated', { code: 0, stdout: '' }), { ok: true, data: {} });
});

test('only a computed, awaited pass counts as a Sonar pass', () => {
  assert.equal(sonarGate({ code: 0, stdout: 'ANALYSIS SUCCESSFUL' }), 'not_computed');
  assert.equal(sonarGate({ code: 1, stdout: 'QUALITY GATE STATUS: FAILED' }), 'failed');
  assert.equal(sonarGate({ code: 1, stdout: 'QUALITY GATE STATUS: PASSED' }), 'not_computed');
  assert.equal(sonarGate({ code: 0, stdout: 'INFO  QUALITY GATE STATUS: PASSED - View details' }), 'passed');
});

test('major security fixes and mixed-severity packages are held', () => {
  const advisory = (severity, fixAvailable = true) => ({ severity, fixAvailable, via: [{ title: severity, severity }] });
  const cards = buildDecisionCards({ audit: { vulnerabilities: {
    major: advisory('low', { isSemVerMajor: true }),
    mixed: { fixAvailable: true, via: [{ title: 'a', severity: 'low' }, { title: 'b', severity: 'high' }] }
  } } });
  assert.deepEqual(applyPolicy(cards).candidates, []);
});

test('records the exact diff and never claims a pass with Sonar disabled', () => {
  const f = fixture({ outdated: { ...outdatedPatch, big: { current: '1.0.0', latest: '2.0.0' } } });
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  const receipt = f.receipt();
  assert.deepEqual(receipt.tirion.diff.files, ['package.json']);
  assert.match(f.read('tirion.patch'), /\+\s+"leftpad": "1\.0\.1"/);
  const html = f.read('morning-report.html');
  assert.match(html, /Not eligible to merge/);
  assert.match(f.read('morning-report.md'), /Changes are left in the working tree for human review \(1 file\(s\)\)/);
  assert.match(html, /SonarQube quality gate: disabled/);
  assert.match(html, /Automatic candidates \(1\)[\s\S]*leftpad[\s\S]*Held for human review \(1\)[\s\S]*big/);
  assert.match(html, /package\.json/);
  assert.match(html, /npm run test · Exit 0/);
  assert.ok(html.includes(receipt.tirion.diff.patchSha256));
  assert.equal(receipt.verification.sonar.status, 'disabled');
  assert.equal(receipt.mergeEligible, false);
  assert.doesNotMatch(readFileSync(join(f.root, 'prompts.txt'), 'utf8'), /dependency:big/);
});

test('computed pass makes a run eligible; a later edit removes eligibility', () => {
  const f = fixture({ scanner: "console.log('QUALITY GATE STATUS: PASSED')" });
  const env = { SONAR_ENABLED: 'true' };
  assert.equal(f.run(env).status, 0);
  assert.equal(f.receipt().mergeEligible, true, f.receipt().blockers.join());
  const html = f.read('morning-report.html');
  assert.match(html, /Eligible for human review/);
  assert.match(html, /Human approval is still required/);
  assert.match(html, /QUALITY GATE STATUS: PASSED/);
  writeFileSync(join(f.repo, 'later.txt'), 'unverified');
  // Re-rendering shows the original receipt, not a fresh workspace comparison.
  const stdout = execFileSync(process.execPath, [cli, 'report', 'r'], { cwd: f.root, encoding: 'utf8' });
  assert.match(stdout, /Merge eligible:\*\* yes, pending human review/);
  assert.equal(f.read('morning-report.html'), html);
  assert.equal(f.run(env).status, 0);
  assert.equal(f.receipt().mergeEligible, false);
  assert.match(f.read('morning-report.html'), /workspace changed after verification/);
});

test('a successful scan without a computed gate produces a blocked failure report', () => {
  const f = fixture({ scanner: "console.log('ANALYSIS SUCCESSFUL')" });
  assert.notEqual(f.run({ SONAR_ENABLED: 'true' }).status, 0);
  const html = f.read('morning-report.html');
  assert.match(html, /Not eligible to merge/);
  assert.match(html, /stage verify is failed/);
  assert.match(html, /SonarQube quality gate: not_computed/);
  assert.match(html, /ANALYSIS SUCCESSFUL/);
  assert.match(f.read('morning-report.md'), /not_computed/);
});

test('a failed inspection is reported and Tirion is not called', () => {
  const f = fixture({ audit: { error: { code: 'ENOLOCK', summary: 'no lockfile' } } });
  assert.notEqual(f.run().status, 0);
  assert.match(f.read('morning-report.md'), /ENOLOCK/);
  const html = f.read('morning-report.html');
  assert.match(html, /Not eligible to merge/);
  assert.match(html, /stage inspect is failed/);
  assert.match(html, /ENOLOCK/);
  assert.match(html, /No policy decisions recorded/);
  assert.match(html, /No before\/after diff recorded/);
  assert.equal(f.receipt().mergeEligible, false);
  assert.equal(existsSync(join(f.root, 'prompts.txt')), false);
});

test('with no approved candidates Tirion is skipped', () => {
  const f = fixture({ outdated: { big: { current: '1.0.0', latest: '2.0.0' } } });
  assert.equal(f.run().status, 0);
  assert.equal(f.receipt().tirion.invoked, false);
  assert.match(f.read('morning-report.html'), /Skipped: no policy-approved candidates/);
  assert.match(f.read('morning-report.md'), /No code changes were made during this run/);
  assert.doesNotMatch(f.read('morning-report.md'), /Review the generated diff/);
  assert.equal(existsSync(join(f.root, 'prompts.txt')), false);
});

test('a change to a held package blocks verification', () => {
  const f = fixture({ tirion: `
    const manifest = JSON.parse(fs.readFileSync('package.json'));
    manifest.dependencies.big = '2.0.0';
    fs.writeFileSync('package.json', JSON.stringify(manifest));` });
  assert.notEqual(f.run().status, 0);
  assert.match(f.receipt().blockers.join(), /dependencies\.big changed/);
  assert.match(f.read('morning-report.html'), /policy violation: dependencies\.big changed/);
  assert.equal(f.receipt().verification.local.status, 'not_run');
});

test('a killed Tirion stage is retried and keeps the original baseline', () => {
  // First attempt edits, then kills Nightshift itself; the second does nothing more.
  const f = fixture({ tirion: `
    if (!fs.existsSync('../killed')) {
      fs.writeFileSync('../killed', '1');
      bump('1.0.1');
      process.kill(process.ppid, 'SIGKILL');
    }` });
  assert.equal(f.run().signal, 'SIGKILL');
  assert.equal(JSON.parse(f.read('checkpoint.json')).steps.tirion.status, 'running');
  assert.equal(f.run().status, 0);
  const receipt = f.receipt();
  assert.equal(receipt.tirion.attempts, 2);
  assert.deepEqual(receipt.tirion.diff.files, ['package.json']);
  assert.deepEqual(receipt.interruptions.map(item => item.stage), ['tirion']);
  const html = f.read('morning-report.html');
  assert.match(html, /Attempts: 2/);
  assert.match(html, /Interruptions<\/h3>[\s\S]*tirion[\s\S]*Detected: \d{4}-/);
});
