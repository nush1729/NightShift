import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAttestation } from '../scripts/sonar-attestation.mjs';

test('attestation binds a computed gate to revision and target hashes', async () => {
  const requests = [];
  const fetcher = async url => {
    requests.push(url);
    const body = url.includes('/api/ce/task')
      ? { task: { status: 'SUCCESS', analysisId: 'analysis-1', componentKey: 'project' } }
      : { projectStatus: { status: 'OK' } };
    return { ok: true, json: async () => body };
  };
  const input = { metadata: 'ceTaskId=task-1\nprojectKey=project', token: 'fixture',
    revision: 'revision', files: [{ name: 'package.json', contents: 'abc' }], patch: 'abc', fetcher };
  const result = await makeAttestation(input);
  assert.equal(result.qualityGate, 'OK');
  assert.equal(result.revision, 'revision');
  assert.equal(result.targetSha256['package.json'], 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(result.tirionPatchSha256, result.targetSha256['package.json']);
  assert.match(requests[1], /analysisId=analysis-1/);
  await assert.rejects(makeAttestation({ ...input, token: '' }), /SONAR_TOKEN/);
  await assert.rejects(makeAttestation({ ...input, metadata: '' }), /incomplete/);
  await assert.rejects(makeAttestation({ ...input, fetcher: async () => ({ ok: true, json: async () => ({ task: { status: 'PENDING' } }) }) }), /not complete/);
  await assert.rejects(makeAttestation({ ...input, fetcher: async url => ({
    ok: true, json: async () => url.includes('/api/ce/task') ? { task: { status: 'SUCCESS', analysisId: 'id', componentKey: 'project' } } : { projectStatus: { status: 'ERROR' } }
  }) }), /did not pass/);
});
