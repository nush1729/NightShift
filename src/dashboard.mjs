import { readFileSync } from 'node:fs';

const styles = readFileSync(new URL('./dashboard.css', import.meta.url), 'utf8');
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
// Artifact values are text only. No artifact controls markup, URLs, CSS or scripts.
const text = value => String(value ?? 'Not recorded').replace(/[&<>"']/g, char => entities[char]);
const date = value => text(value).replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)\.\d{3}Z$/, '$1 $2 UTC');
const list = items => `<ul>${items.map(item => `<li>${text(item)}</li>`).join('')}</ul>`;
const field = (label, value) => `<div><dt>${label}</dt><dd>${text(value)}</dd></div>`;

function badge(status) {
  let tone = 'neutral';
  if (['passed', 'ok', 'done', 'completed'].includes(status)) tone = 'good';
  if (['failed', 'not_computed', 'error'].includes(status)) tone = 'bad';
  return `<span class="badge ${tone}">${text(status).replaceAll('_', ' ')}</span>`;
}

function evidence(label, result) {
  const exit = result.exitCode == null ? '' : `Exit ${text(result.exitCode)}`;
  return `<div class="check">
    <div class="row"><h3>${label}</h3>${badge(result.status)}</div>
    <div class="hint">${[result.script && `npm run ${text(result.script)}`, exit].filter(Boolean).join(' · ')}</div>
    ${result.output ? `<details><summary>View ${label} output</summary><pre>${text(result.output)}</pre></details>` : ''}
  </div>`;
}

function inspection(sources) {
  const names = { outdated: 'npm outdated', audit: 'npm audit', git: 'Git status', sonar: 'Sonar scan' };
  return `<h3>Inspection sources</h3><dl class="sources">${Object.entries(names).map(([key, name]) => {
    const status = sources?.[key];
    const result = !status || ['ok', 'disabled'].includes(status) ? badge(status) : text(status);
    return `<div><dt>${name}</dt><dd>${result}</dd></div>`;
  }).join('')}</dl><p class="hint">A scan is not a quality gate result.</p>`;
}

function changes({ tirion, verification }) {
  const patch = tirion.diff;
  return `<section><h2>Tirion changes</h2>
    <p class="hint">Attempts: ${text(tirion.attempts)}${tirion.skippedReason ? ` · Skipped: ${text(tirion.skippedReason)}` : ''}</p>
    ${patch ? `<h3>Changed files</h3>${patch.files.length ? `<ul class="files">${patch.files.map(file => `<li><code>${text(file)}</code></li>`).join('')}</ul>` : '<p>No files changed.</p>'}
      <details><summary>Patch and tree evidence</summary><dl class="hashes">
        ${field('Patch', patch.patchFile)}${field('SHA-256', patch.patchSha256)}
        ${field('Before', patch.beforeTree)}${field('After', patch.afterTree)}${field('Verification tree', verification.tree)}
      </dl></details>` : '<p>No before/after diff recorded.</p>'}
  </section>`;
}

function queue(title, cards) {
  const rows = cards.map(card => {
    const detail = card.kind === 'security'
      ? `${text(card.severity)} · ${text(card.title)}`
      : `${text(card.current)} → ${text(card.latest)}`;
    return `<li><div class="row"><strong>${text(card.package)}</strong><span>Risk ${text(card.risk)}</span></div>
      <div class="hint">${detail}</div></li>`;
  });
  return `<div><h3>${title} (${cards.length})</h3>${rows.length ? `<ul class="cards">${rows.join('')}</ul>` : '<p>None</p>'}</div>`;
}

function risk(policy) {
  if (!policy) return '<section id="risk"><h2>Risk decisions</h2><p>No policy decisions recorded.</p></section>';
  const total = policy.candidates.length + policy.held.length;
  const candidatePercent = total ? Math.round(100 * policy.candidates.length / total) : 0;
  return `<section id="risk"><div class="section-heading"><div><p class="eyebrow">Policy decisions</p><h2>Risk decisions</h2></div><span class="section-note">${total} findings</span></div>
    <p class="hint">Exposure: ${text(policy.exposure)} · Candidate risk: ${text(policy.estimatedRiskRemoved)} · Automatic limits: ${text(policy.policy.maxChanges)} changes, ${text(policy.policy.maxAutomaticRisk)} risk per finding</p>
    <div class="risk-bar ${total ? '' : 'risk-empty'}" role="img" aria-label="${policy.candidates.length} automatic candidates and ${policy.held.length} held findings"><span style="width:${candidatePercent}%"></span></div>
    <div class="risk-legend"><span><i class="legend-auto"></i>Automatic · ${policy.candidates.length}</span><span><i class="legend-held"></i>Human review · ${policy.held.length}</span></div>
    <div class="split">${queue('Automatic candidates', policy.candidates)}${queue('Held for human review', policy.held)}</div>
  </section>`;
}

function timeline(steps, interruptions) {
  const stages = Object.entries(steps).map(([name, step]) => `<li>
    <div class="row"><h3>${text(name)}</h3>${badge(step.status)}</div>
    <div class="hint">Started: ${date(step.startedAt)} · Finished: ${date(step.finishedAt)}</div>
    ${step.error ? `<pre>${text(step.error)}</pre>` : ''}</li>`);
  const history = interruptions.map(item => `<li><strong>${text(item.stage)}</strong>
    <div class="hint">Started: ${date(item.startedAt)} · Detected: ${date(item.detectedAt)}</div></li>`);
  return `<section id="history"><h2>Run history</h2>
    ${stages.length ? `<ol>${stages.join('')}</ol>` : '<p>No stages recorded.</p>'}
    <h3>Interruptions</h3>${history.length ? `<ul>${history.join('')}</ul>` : '<p>None recorded.</p>'}
  </section>`;
}

// Engraved sunrise illustration for the archive masthead.
const sunLines = Array.from({ length: 22 }, (_, i) => {
  const y = 19 + i * 4;
  const half = Math.sqrt(Math.max(0, 51 ** 2 - (y - 69) ** 2));
  return `<path d="M${180 - half} ${y}h${half * 2}" stroke="#ff927d" stroke-width="${i < 9 ? 3 : 1.8}"/>`;
}).join('');
const contours = Array.from({ length: 8 }, (_, i) => {
  const y = 105 + i * 7;
  return `<path d="M12 ${y} C65 ${y - 22} 103 ${y + 20} 155 ${y} S245 ${y - 17} 328 ${y + 2}" stroke="${i % 3 === 0 ? '#72dfce' : '#a5acff'}" opacity="${.8 - i * .065}"/>`;
}).join('');
export const dawn = `<svg class="dawn" viewBox="0 0 340 170" aria-hidden="true" fill="none">
  <g class="sun-engraving">${sunLines}</g>
  <g class="contour-engraving" stroke-width="1.2">${contours}</g>
  <path d="M12 95h316" stroke="#d2fa80" opacity=".7"/>
  <path d="M20 20h10m-5-5v10M306 31h10m-5-5v10" stroke="#b0b9cb"/>
</svg>`;

function workflowMap(steps) {
  const stages = [
    ['inspect', '01', 'Scout', 'Inspect and prioritize'],
    ['tirion', '02', 'Tirion', 'Implement approved changes'],
    ['verify', '03', 'Reviewer', 'Verify and hand over']
  ];
  return `<section id="workflow" class="workflow"><div class="section-heading"><div><p class="eyebrow">Execution map</p><h2>Agent handoffs</h2></div><span class="section-note">Saved checkpoint</span></div>
    <ol class="stage-grid">${stages.map(([key, number, name, description]) => {
      const status = key === 'tirion' && steps[key]?.output?.skippedReason ? 'skipped' : steps[key]?.status ?? 'not_run';
      return `<li class="stage ${status === 'failed' ? 'stage-failed' : status === 'done' ? 'stage-done' : ''}">
        <div class="stage-top"><span class="stage-number">${number}</span>${badge(status)}</div>
        <h3>${name}</h3><p>${description}</p></li>`;
    }).join('')}</ol></section>`;
}

function verdict(receipt, policy, failed) {
  const { mergeEligible, blockers, tirion, interruptions } = receipt;
  return `<section id="overview" class="verdict ${mergeEligible ? 'eligible' : ''}">
    <div class="sky"><div><p class="label"><span class="signal" aria-hidden="true"></span> Merge eligibility</p>
      <h2>${mergeEligible ? 'Eligible for human review' : 'Not eligible to merge'}</h2>
      ${mergeEligible ? '<p>Automated checks passed. Human approval is still required.</p>' : list(blockers)}
      ${failed?.error ? `<p class="reason">${text(failed.error).split('\n')[0]}</p>` : ''}
    </div>${dawn}</div>
    <dl class="metrics">${field('Files changed', tirion.diff?.files.length ?? '—')}${field('Candidates', policy?.candidates.length ?? '—')}${field('Held items', policy?.held.length ?? '—')}${field('Interruptions', interruptions.length)}</dl>
  </section>`;
}

export function renderDashboard(state, runId, receipt) {
  const steps = state.steps ?? {};
  const policy = steps.inspect?.output?.raw?.policy;
  const failed = Object.values(steps).find(step => step.status === 'failed');
  const status = failed ? 'failed' : state.finishedAt ? 'completed' : 'incomplete';
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Morning report · ${text(runId)} · Nightshift Janitor</title>
  <style>${styles}</style>
</head><body>
<header>
  <div><div class="brand"><span aria-hidden="true"></span>Nightshift Janitor</div><h1>Morning report</h1><p class="subtitle">Engineering handover · Evidence console</p></div>
  <div class="identity"><div class="row"><strong>Run ${text(runId)}</strong>${badge(status)}</div>
    <p class="hint">Started: ${date(state.startedAt ?? state.createdAt)}<br>Finished: ${date(state.finishedAt)}</p>
  </div>
</header>
<nav aria-label="Report sections"><a href="#overview">Overview</a><a href="#workflow">Agent handoffs</a><a href="#verification">Verification</a><a href="#risk">Risk</a><a href="#history">History</a></nav>
<main>
  ${verdict(receipt, policy, failed)}
  ${workflowMap(steps)}
  <div class="split">
    <section id="verification"><h2>Verification</h2>
      ${evidence('Local checks', receipt.verification.local)}${evidence('SonarQube quality gate', receipt.verification.sonar)}
      ${inspection(receipt.inspection)}
    </section>
    <div class="stack">${changes(receipt)}${followUp(receipt, steps)}</div>
  </div>
  ${risk(policy)}
  ${timeline(steps, receipt.interruptions)}
</main>
<footer>Workspace: ${text(state.workspace)}<br>Receipt: ${date(receipt.generatedAt)} · Snapshot of saved evidence, not a live workspace check.</footer>
</body></html>`;
}

function followUp(receipt, steps) {
  const items = [];
  if (receipt.interruptions.length) items.push('Check for leftover workers and partial edits before retrying.');
  if (steps.inspect?.status !== 'done') items.push('Resolve inspection errors before relying on any findings.');
  if (receipt.tirion.diff?.files.length) items.push('Compare tirion.patch with the working tree and review each changed file.');
  if (receipt.policy?.held.length) items.push('Decide separately which held items to address.');
  if (receipt.verification.local.status !== 'passed') items.push('Run the project checks and confirm they pass.');
  if (receipt.verification.sonar.status !== 'passed') items.push('Confirm SonarQube configuration and obtain a computed passing gate.');
  items.push(receipt.mergeEligible ? 'Confirm the verified tree is unchanged. A human must approve and merge.' : 'Do not merge. Resolve the blockers and verify any new changes.');
  return `<section><h2>Human follow-up</h2>${list(items)}
    ${steps.verify?.output?.review ? `<details><summary>Reviewer note (not verification)</summary><pre>${text(steps.verify.output.review)}</pre></details>` : ''}
  </section>`;
}
