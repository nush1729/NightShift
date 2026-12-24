import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./dashboard.css', import.meta.url), 'utf8');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

// Only link to generated reports in direct child directories of runs/.
export function renderConsole(runs) {
  runs = runs.filter(run => typeof run.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(run.id));
  const completed = runs.filter(run => run.status === 'completed').length;
  const attention = runs.filter(run => run.status !== 'completed').length;
  const rows = runs.map(run => `<article class="run-card">
    <div class="row"><span class="eyebrow">Shift record</span><span class="badge ${run.status === 'completed' ? 'good' : 'bad'}">${escape(run.status)}</span></div>
    <h2>${escape(run.id)}</h2><p class="hint">Started ${escape(run.startedAt || 'not recorded')}</p>
    <p class="hint">${Number.isSafeInteger(run.files) ? run.files : 0} changed files · ${Number.isSafeInteger(run.interruptions) ? run.interruptions : 0} interruptions</p>
    <a class="report-link" href="${encodeURIComponent(run.id)}/morning-report.html">Open morning report <span aria-hidden="true">→</span></a>
  </article>`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>Shift console · Nightshift Janitor</title>
  <style>${css}</style></head><body>
  <header><div><div class="brand"><span aria-hidden="true"></span>Nightshift Janitor</div><h1>Shift console</h1><p class="subtitle">Your saved engineering handovers</p></div></header>
  <main><section class="verdict"><div class="sky"><div><p class="label"><span class="signal" aria-hidden="true"></span> Archive overview</p><h2>Morning handovers</h2><p>Review recorded shifts and their evidence.</p></div></div>
  <dl class="metrics">${[['Reports', runs.length], ['Completed', completed], ['Needs attention', attention]].map(([label, count]) => `<div><dt>${label}</dt><dd>${count}</dd></div>`).join('')}</dl></section>
  <section><div class="section-heading"><div><p class="eyebrow">Report archive</p><h2>Recent shifts</h2></div><span class="section-note">${runs.length} records</span></div>
  <div class="run-grid">${rows.join('') || '<p>No saved reports yet. Run a shift to create one.</p>'}</div></section></main>
  <footer>Saved evidence only · Open a report for its verification and merge eligibility.</footer></body></html>`;
}

export async function writeConsole(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const runs = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(entry.name)) continue;
    const folder = join(directory, entry.name);
    try {
      const state = JSON.parse(await readFile(join(folder, 'checkpoint.json'), 'utf8'));
      await readFile(join(folder, 'morning-report.html'));
      const failed = Object.values(state.steps ?? {}).some(step => step.status === 'failed');
      runs.push({
        id: entry.name, startedAt: state.startedAt ?? state.createdAt,
        status: failed ? 'failed' : state.finishedAt ? 'completed' : 'incomplete',
        files: state.steps?.tirion?.output?.patch?.files?.length ?? 0,
        interruptions: state.interruptions?.length ?? 0
      });
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
  }
  runs.sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  const file = join(directory, 'index.html');
  await writeFile(file, renderConsole(runs));
  return file;
}
