import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { dawn } from './dashboard.mjs';

const css = readFileSync(new URL('./dashboard.css', import.meta.url), 'utf8');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

// Only link to generated reports in direct child directories of runs/.
export function renderConsole(runs, { live = false, watches = [], supervisor = null } = {}) {
  runs = runs.filter(run => typeof run.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(run.id));
  const completed = runs.filter(run => run.status === 'completed').length;
  const active = runs.filter(run => run.status === 'running').length;
  const attention = runs.filter(run => !['completed', 'running'].includes(run.status)).length;
  const latestReport = runs.find(run => run.reportAvailable !== false);
  const reportPath = latestReport ? `${encodeURIComponent(latestReport.id)}/morning-report.html` : null;
  const rows = runs.map(run => `<article class="run-card">
    <div class="row"><span class="eyebrow">Shift record</span><span class="badge ${run.status === 'completed' ? 'good' : run.status === 'running' ? 'neutral' : 'bad'}">${escape(run.status)}</span></div>
    <h2>${escape(run.id)}</h2><p class="hint">Started ${escape(run.startedAt || 'not recorded')}</p>
    <p class="hint">${Number.isSafeInteger(run.files) ? run.files : 0} changed files · ${Number.isSafeInteger(run.interruptions) ? run.interruptions : 0} interruptions</p>
    ${run.reportAvailable === false ? '<p class="hint">Waiting for a saved report.</p>' : `<a class="report-link" href="${encodeURIComponent(run.id)}/morning-report.html">Open morning report <span aria-hidden="true">→</span></a>`}
  </article>`);
  const watchCards = watches.map(watch => `<article class="watch-card">
    <div class="row"><div><p class="eyebrow">Watch session</p><h2>Night watch</h2></div><span class="badge ${watch.state === 'process present' ? 'good' : watch.state === 'stopped' ? 'bad' : 'neutral'}">${escape(watch.state)}</span></div>
    <progress max="100" value="${Number.isFinite(watch.percent) ? Math.max(0, Math.min(100, watch.percent)) : 0}" aria-label="Elapsed share of scheduled watch"></progress>
    <div class="row"><strong>${escape(watch.elapsed)}</strong><span class="hint">Scheduled end: ${escape(watch.plannedEnd)}</span></div>
    <p class="hint">Started ${escape(watch.startedAt)} · ${escape(watch.id)}</p>
    ${Number.isSafeInteger(watch.completedCycles) && Number.isSafeInteger(watch.failedCycles) ? `<p class="hint">${watch.completedCycles} completed cycles · ${watch.failedCycles} failed</p>` : ''}
  </article>`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  ${live ? '<meta http-equiv="refresh" content="20">' : ''}
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>Shift console · Nightshift Janitor</title>
  <style>${css}</style></head><body>
  <header class="console-masthead"><div class="brand"><span aria-hidden="true"></span>Nightshift Janitor</div><div class="edition">Engineering archive <i></i> Shift console</div></header>
  <nav class="console-nav" aria-label="Console sections"><a href="#overview">Overview</a>${watches.length ? '<a href="#watches">Watch sessions</a>' : ''}${supervisor ? '<a href="#supervisor">Supervisor</a>' : ''}<a href="#archive">Report archive</a>
    ${reportPath ? `<span class="nav-divider" aria-hidden="true"></span><a href="${reportPath}#workflow">Agent handoffs</a><a href="${reportPath}#verification">Verification</a><a href="${reportPath}#risk">Risk</a><a href="${reportPath}#history">History</a>` : ''}</nav>
  <main><section id="overview" class="verdict"><div class="sky"><div><p class="label"><span class="signal" aria-hidden="true"></span> Archive overview</p><h1>Morning <em>handovers</em></h1><p class="hero-deck">Review recorded shifts and their evidence.</p></div>${dawn}</div>
  <dl class="metrics">${[['Records', runs.length], ['Completed', completed], ['Open checkpoints', active], ['Needs attention', attention]].map(([label, count]) => `<div><dt>${label}</dt><dd>${count}</dd></div>`).join('')}</dl></section>
  ${watchCards.length ? `<section id="watches"><div class="section-heading"><div><p class="eyebrow">Unattended work</p><h2>Watch sessions</h2></div><span class="section-note">${watchCards.length} sessions</span></div>
    <div class="featured-watch">${watchCards[0]}</div>
    ${watchCards.length > 1 ? `<details class="past-watches"><summary>Earlier watch sessions · ${watchCards.length - 1}</summary><div class="run-grid">${watchCards.slice(1).join('')}</div></details>` : ''}</section>` : ''}
  ${supervisor ? `<section id="supervisor"><div class="section-heading"><div><p class="eyebrow">Automatic recovery</p><h2>Supervisor activity</h2></div><span class="badge ${supervisor.state === 'complete' || supervisor.fresh ? 'good' : 'bad'}">${supervisor.state === 'complete' ? 'Complete' : supervisor.fresh ? 'Updating' : 'Stale'}</span></div>
    <p class="hint">${escape(supervisor.state)} · ${Number.isSafeInteger(supervisor.restarts) ? supervisor.restarts : 0} restarts · Updated ${escape(supervisor.updatedAt)}</p>
    <ol class="activity-list">${supervisor.events.map(event => `<li><strong>${escape(event.event)}</strong><span class="hint">${escape(event.at)}${event.watchId ? ` · ${escape(event.watchId)}` : ''}</span></li>`).join('')}</ol></section>` : ''}
  <section id="archive"><div class="section-heading"><div><p class="eyebrow">Report archive</p><h2>Recent shifts</h2></div><span class="section-note">${runs.length} records</span></div>
  <div class="run-grid">${rows.join('') || '<p>No saved reports yet. Run a shift to create one.</p>'}</div></section></main>
  <footer>Saved evidence only · Open a report for its verification and merge eligibility.${live ? ' Refreshes every 20 seconds; open checkpoints may belong to stopped processes.' : ''}</footer></body></html>`;
}

export async function readSupervisor(directory, now = Date.now()) {
  try {
    const folder = join(directory, 'supervisor-nightshift');
    const [status, log] = await Promise.all([
      readFile(join(folder, 'supervisor-status.json'), 'utf8'), readFile(join(folder, 'events.jsonl'), 'utf8')
    ]);
    const data = JSON.parse(status);
    const events = log.trim().split('\n').slice(-8).flatMap(line => {
      try {
        const event = JSON.parse(line);
        return [{ at: event.at, event: event.event, watchId: event.watchId }];
      } catch { return []; }
    }).reverse();
    return { state: data.state, restarts: data.restarts, updatedAt: data.updatedAt,
      fresh: Number.isFinite(Date.parse(data.updatedAt)) && now - Date.parse(data.updatedAt) < 180000, events };
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
    throw error;
  }
}

export async function readWatches(directory, now = Date.now()) {
  const entries = await readdir(directory, { withFileTypes: true });
  const watches = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^watch-[a-zA-Z0-9._-]+$/.test(entry.name)) continue;
    try {
      const status = JSON.parse(await readFile(join(directory, entry.name, 'watch-status.json'), 'utf8'));
      const start = Date.parse(status.startedAt);
      const end = Date.parse(status.plannedEnd);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      let state = status.status;
      if (state === 'running') {
        state = 'stopped';
        if (Number.isSafeInteger(status.processId) && status.processId > 1) {
          try { process.kill(status.processId, 0); state = 'process present'; }
          catch (error) { if (error.code === 'EPERM') state = 'unknown'; }
        }
      }
      const finish = status.finishedAt ? Date.parse(status.finishedAt) : now;
      if (!Number.isFinite(finish)) continue;
      const elapsed = Math.max(0, finish - start);
      const minutes = Math.floor(elapsed / 60000);
      watches.push({
        id: entry.name, state, startedAt: status.startedAt, plannedEnd: status.plannedEnd,
        percent: Math.min(100, Math.round(elapsed / (end - start) * 100)),
        elapsed: `${Math.floor(minutes / 60)}h ${minutes % 60}m ${state === 'stopped' ? 'since start' : 'elapsed'}`,
        completedCycles: status.completedCycles, failedCycles: status.failedCycles
      });
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
  }
  return watches.sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
}

export async function readRuns(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const runs = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(entry.name)) continue;
    const folder = join(directory, entry.name);
    try {
      const state = JSON.parse(await readFile(join(folder, 'checkpoint.json'), 'utf8'));
      const reportAvailable = await readFile(join(folder, 'morning-report.html')).then(() => true, error => {
        if (error.code === 'ENOENT') return false;
        throw error;
      });
      const failed = Object.values(state.steps ?? {}).some(step => step.status === 'failed');
      const running = Object.values(state.steps ?? {}).some(step => step.status === 'running');
      runs.push({
        id: entry.name, startedAt: state.startedAt ?? state.createdAt,
        status: failed ? 'failed' : state.finishedAt ? 'completed' : running ? 'running' : 'incomplete',
        reportAvailable,
        files: state.steps?.tirion?.output?.patch?.files?.length ?? 0,
        interruptions: state.interruptions?.length ?? 0
      });
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
  }
  runs.sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  return runs;
}

export async function writeConsole(directory) {
  const runs = (await readRuns(directory)).filter(run => run.reportAvailable);
  const file = join(directory, 'index.html');
  await writeFile(file, renderConsole(runs));
  return file;
}
