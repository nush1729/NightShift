import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// CI-only receipt: bind a computed Sonar gate to the checked out revision and target files.
export async function makeAttestation({ metadata, token, revision, files, patch, fetcher = fetch }) {
  if (!token) throw new Error('SONAR_TOKEN is required.');
  const fields = Object.fromEntries(metadata.split(/\r?\n/).filter(line => line.includes('=')).map(line => {
    const at = line.indexOf('=');
    return [line.slice(0, at), line.slice(at + 1)];
  }));
  if (!fields.ceTaskId || !fields.projectKey) throw new Error('Scanner task metadata is incomplete.');
  async function get(path) {
    const response = await fetcher(`https://sonarcloud.io/${path}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}` },
      signal: AbortSignal.timeout(20000), redirect: 'error'
    });
    if (!response.ok) throw new Error(`Sonar API returned HTTP ${response.status}.`);
    return response.json();
  }
  const { task } = await get(`api/ce/task?id=${encodeURIComponent(fields.ceTaskId)}`);
  if (task?.status !== 'SUCCESS' || !task.analysisId) throw new Error('Sonar analysis is not complete.');
  if (task.componentKey !== fields.projectKey) throw new Error('Sonar project key does not match.');
  const { projectStatus } = await get(`api/qualitygates/project_status?analysisId=${encodeURIComponent(task.analysisId)}`);
  if (projectStatus?.status !== 'OK') throw new Error('Sonar quality gate did not pass.');
  const hashes = {};
  for (const file of files) hashes[file.name] = createHash('sha256').update(file.contents).digest('hex');
  return {
    generatedAt: new Date().toISOString(), revision, projectKey: fields.projectKey,
    analysisId: task.analysisId, qualityGate: projectStatus.status, targetSha256: hashes,
    ...(patch ? { tirionPatchSha256: createHash('sha256').update(patch).digest('hex') } : {})
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const names = ['package.json', 'package-lock.json', 'src/status.mjs'];
  const files = await Promise.all(names.map(async name => ({
    name, contents: await readFile(`examples/controlled-target/${name}`)
  })));
  const receipt = await makeAttestation({
    metadata: await readFile('sonar-report-task.txt', 'utf8'),
    token: process.env.SONAR_TOKEN,
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    patch: await readFile('runs/evidence-controlled-20261224/tirion.patch'),
    files
  });
  await writeFile('sonar-attestation.json', `${JSON.stringify(receipt, null, 2)}\n`);
  console.log('Saved computed Sonar quality gate attestation.');
}
