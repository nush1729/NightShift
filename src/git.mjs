// Read-only view of the target repository. Snapshots use a throwaway index, so the
// real index, HEAD and working files are never touched.
import { execFile } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, isAbsolute } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

async function git(cwd, args, env = {}) {
  const { stdout } = await run('git', args, { cwd, env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

export async function headCommit(workspace) {
  try { return (await git(workspace, ['rev-parse', '--verify', '-q', 'HEAD'])).trim(); }
  catch (error) {
    if (error.code === 1) return null; // repository with no commits yet
    throw error;
  }
}

// Returns a tree id for the current working files, including untracked ones but not ignored ones.
export async function snapshot(workspace, excludeDir) {
  const root = await realpath((await git(workspace, ['rev-parse', '--show-toplevel'])).trim());
  const scratch = await mkdtemp(join(tmpdir(), 'nightshift-index-'));
  const env = { GIT_INDEX_FILE: join(scratch, 'index') };
  try {
    if (await headCommit(root)) await git(root, ['read-tree', 'HEAD'], env);
    await git(root, ['add', '-A'], env);
    const inside = excludeDir ? relative(root, await realpath(excludeDir)) : '';
    if (inside && !inside.startsWith('..') && !isAbsolute(inside)) {
      await git(root, ['rm', '-r', '--cached', '-q', '--ignore-unmatch', '--', inside], env);
    }
    return (await git(root, ['write-tree'], env)).trim();
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function changedFiles(workspace, before, after) {
  const output = await git(workspace, ['diff', '--name-only', '--no-renames', '-z', before, after]);
  return output.split('\0').filter(Boolean);
}

export async function patchBetween(workspace, before, after) {
  return git(workspace, ['diff', '--binary', '--no-ext-diff', '--no-textconv', '--no-color', before, after]);
}

// Parsed JSON of a workspace file as it was in a snapshot, or null if it did not exist.
export async function jsonAt(workspace, tree, file) {
  const listed = await git(workspace, ['ls-tree', '--name-only', tree, '--', file]);
  if (!listed.trim()) return null;
  return JSON.parse(await git(workspace, ['show', `${tree}:./${file}`]));
}
