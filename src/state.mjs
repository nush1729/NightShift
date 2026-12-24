import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function loadState(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { version: 1, steps: {}, createdAt: new Date().toISOString() };
  }
}

export async function saveState(path, state) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

export async function once(state, path, name, action) {
  const existing = state.steps[name];
  if (existing?.status === 'done') return existing.output;
  // "running" on load means the previous process died mid-stage. Keep that fact for the report.
  if (existing?.status === 'running') {
    (state.interruptions ??= []).push({ stage: name, startedAt: existing.startedAt, detectedAt: new Date().toISOString() });
  }
  state.steps[name] = { status: 'running', startedAt: new Date().toISOString() };
  await saveState(path, state);
  try {
    const output = await action();
    state.steps[name] = { status: 'done', startedAt: state.steps[name].startedAt, finishedAt: new Date().toISOString(), output };
    await saveState(path, state);
    return output;
  } catch (error) {
    state.steps[name] = { status: 'failed', startedAt: state.steps[name].startedAt, finishedAt: new Date().toISOString(), error: error.message };
    await saveState(path, state);
    throw error;
  }
}
