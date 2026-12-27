import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const out = new URL('_site/', root);
const read = path => readFile(new URL(path, root), 'utf8');
const evidence = 'runs/evidence-watch-auto-1798112177440/';
const summary = JSON.parse(await read(evidence + 'public-summary.json'));
const report = await read(evidence + 'morning-report.md');
const events = (await read(evidence + 'public-run-log.jsonl')).trim().split('\n').map(JSON.parse);
const recovery = (await read('runs/evidence-controlled-20261224/recovery-events.jsonl')).trim().split('\n').map(JSON.parse);
const count = label => {
  const match = report.match(new RegExp('^- ' + label + ': (\\d+)$', 'm'));
  if (!match) throw Error('Missing report count: ' + label);
  return Number(match[1]);
};
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hours = Math.floor(summary.observedElapsedMs / 3600000);
const minutes = Math.floor(summary.observedElapsedMs / 60000) % 60;
const date = summary.firstPresentAt.slice(0,10);
const invoked = count('Tirion invoked'), skipped = count('Tirion skipped');
const local = count('Local checks passed'), disabled = count('Sonar disabled in cycles');
const inspections = events.filter(row => row.event === 'scout.completed').length;
const eligible = count('Changes eligible for human review');
const utc = value => escape(value.slice(11, 19)) + ' UTC';
const stages = [
  ['01', 'Scout', 'Inspected dependencies and audit findings.', inspections + ' inspections', 'mint'],
  ['02', 'Tirion', 'Applied approved changes when work was selected.', invoked + ' invoked · ' + skipped + ' skipped', 'orange'],
  ['03', 'Reviewer', 'Recorded local checks and handed over evidence.', local + ' local checks passed', 'violet']
];
const comics = [
  ['01', 'Scout opens the ledger', inspections + ' inspections completed.', '◉'],
  ['02', 'Tirion takes the queue', invoked + ' invocations, ' + skipped + ' skips.', '✎'],
  ['03', 'Reviewer checks the work', local + ' local checks passed.', '✓'],
  ['04', 'Morning handover', eligible + ' changes eligible for review.', '☀']
];
// Original vector panels, drawn from the recorded workflow roles.
const art = index => {
  const robot = '<rect x="62" y="23" width="47" height="34" rx="10" fill="#b4a8ff"/><path d="M85 23v-8m-5 0h10"/><circle cx="75" cy="39" r="3" fill="#19202c"/><circle cx="96" cy="39" r="3" fill="#19202c"/><path d="M78 49q8 5 16 0M70 59l-6 16h44l-6-16" fill="#81e6c3"/>';
  const props = [
    '<circle cx="127" cy="41" r="13" fill="#81e6c3"/><path d="m136 51 12 12" stroke-width="5"/>',
    '<path d="m121 61 25-30 8 7-25 30-12 3z" fill="#ffb68f"/><path d="m121 61 8 7"/>',
    '<path d="m132 24 19 7v15q-2 14-19 23-17-9-19-23V31z" fill="#81e6c3"/><path d="m121 45 8 8 14-17" stroke-width="3"/>',
    '<path d="M115 27h34v42h-34z" fill="#ffb68f"/><path d="M121 36h21m-21 8h21m-21 8h14m-14 8h18"/>'
  ];
  return `<svg viewBox="0 0 180 86" role="img" aria-label="Workflow illustration"><g stroke="#d5d9ec" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${robot}${props[index]}</g></svg>`;
};
const nav = current => `<header class="mast"><a class="brand" href="./"><span class="mark">N</span><span>NightShift <b>Janitor</b></span></a><nav aria-label="Main navigation"><a class="${current === 'home' ? 'active' : ''}" href="./">Dashboard</a><a class="${current === 'report' ? 'active' : ''}" href="morning-report.html">Morning report</a><a href="data/public-run-log.jsonl">Run log ↗</a></nav></header>`;
const shell = (title, current, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="NightShift Janitor archived engineering handover"><title>${title} · NightShift Janitor</title><link rel="stylesheet" href="dashboard.css"></head><body>${nav(current)}<main>${body}</main><footer>NightShift Janitor <span>Archived evidence · ${date} · UTC</span></footer></body></html>`;
const stat = (label, value, detail, tone) => `<article class="stat ${tone}"><span class="eyebrow">${label}</span><strong>${value}</strong><small>${detail}</small></article>`;
const stats = `<div class="stats">${stat('Observed window', hours + 'h ' + minutes + 'm', 'Sampled process presence', 'mint')}${stat('Completed cycles', summary.completedCycles, summary.failedCycles + ' failed cycles', 'violet')}${stat('Tirion invoked', invoked, skipped + ' cycles skipped', 'orange')}${stat('Local checks', local, disabled + ' local Sonar scans disabled', 'blue')}</div>`;
const crew = `<section id="crew"><div class="section-head"><div><span class="eyebrow">01 / Handoffs</span><h2>The night crew</h2></div><span class="tag">Recorded workflow</span></div><div class="crew">${stages.map(([n, name, text, outcome, tone]) => `<article class="crew-card ${tone}"><span class="number">${n}</span><h3>${name}</h3><p>${text}</p><div class="outcome">${outcome}</div></article>`).join('')}</div></section>`;
const recap = `<section id="recap"><div class="section-head"><div><span class="eyebrow">02 / Recap</span><h2>Night in four frames</h2></div><span class="tag">Illustrated summary</span></div><div class="comic">${comics.map(([n, title, detail, icon]) => `<article class="frame"><div class="drawing"><span>${n}</span>${art(Number(n) - 1)}</div><h3>${title}</h3><p>${detail}</p></article>`).join('')}</div></section>`;
const verification = `<section id="verification"><div class="section-head"><div><span class="eyebrow">03 / Verification</span><h2>Evidence ledger</h2></div></div><div class="ledger"><div><span>Local checks passed</span><b>${local} / ${summary.completedCycles}</b></div><div><span>Sonar gates passed in this watch</span><b>${count('Sonar gates passed in cycles')}</b></div><div><span>Local Sonar scans disabled</span><b>${disabled}</b></div><div><span>Changes eligible for human review</span><b>${eligible}</b></div></div><p class="note">The repository’s CI gate is separate from these local receipts. The watch sampled process presence and does not prove continuous productive work.</p></section>`;
const home = `<div class="hero"><div><span class="eyebrow"><i class="dot"></i> Archived night shift · ${date}</span><h1>Morning <em>handovers</em></h1><p>A readable record of the crew’s overnight maintenance work.</p><a class="button" href="morning-report.html">Open morning report <span>→</span></a></div><div class="art" aria-hidden="true"><div class="sun"></div><div class="horizon"></div></div></div>${stats}${crew}${recap}${verification}`;
const recoveryList = recovery.map(row => `<li><span>${escape(row.event)}</span><time>${utc(row.at)}</time></li>`).join('');
const handover = `<div class="report-hero"><span class="eyebrow"><i class="dot"></i> Morning report · ${date}</span><h1>Night shift <em>handover</em></h1><p>What ran, what changed and what the evidence supports.</p></div>${stats}${recap}${verification}<section><div class="section-head"><div><span class="eyebrow">04 / Controlled fix</span><h2>Dependency patch</h2></div><span class="tag">Separate controlled run</span></div><p class="note">Tirion updated picocolors from 1.0.0 to 1.1.1 in the manifest and lockfile. Local tests passed. The local Sonar gate was disabled, so the change was not merge eligible.</p><a class="button" href="data/tirion.patch">Inspect recorded patch →</a></section><section><div class="section-head"><div><span class="eyebrow">05 / Recovery exercise</span><h2>Pull-the-plug timeline</h2></div><span class="tag">Separate controlled run</span></div><ol class="timeline">${recoveryList}</ol><p class="note">A separate controlled worker was interrupted and resumed. These events are not part of the overnight watch.</p></section><a class="button" href="data/public-run-log.jsonl">Read timestamped log →</a>`;

await mkdir(new URL('data/', out), {recursive:true});
await writeFile(new URL('index.html', out), shell('Dashboard', 'home', home));
await writeFile(new URL('morning-report.html', out), shell('Morning report', 'report', handover));
await copyFile(new URL('dashboard.css', import.meta.url), new URL('dashboard.css', out));
await copyFile(new URL(evidence + 'public-run-log.jsonl', root), new URL('data/public-run-log.jsonl', out));
await copyFile(new URL(evidence + 'public-summary.json', root), new URL('data/public-summary.json', out));
await copyFile(new URL('runs/evidence-controlled-20261224/tirion.patch', root), new URL('data/tirion.patch', out));
console.log('Built public evidence dashboard at ' + fileURLToPath(out));
