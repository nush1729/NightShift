import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('public dashboard builds from curated evidence and links its report', () => {
  execFileSync(process.execPath, ['site/build.mjs']);
  const home = readFileSync('_site/index.html', 'utf8');
  const report = readFileSync('_site/morning-report.html', 'utf8');
  const summary = JSON.parse(readFileSync('_site/data/public-summary.json', 'utf8'));
  assert.match(home, /href="morning-report.html"/);
  assert.match(report, /href="\.\/"/);
  assert.match(report, /Separate controlled run/);
  assert.match(report, /data\/tirion\.patch/);
  assert.match(home, new RegExp('>' + summary.completedCycles + '<'));
  assert.doesNotMatch(report, /SonarQube was disabled in some cycles|Tirion skipped cycles without an approved change/);
});
