import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { renderDashboard } from './dashboard.mjs';
import { buildReceipt } from './receipt.mjs';

const time = value => value ? new Date(value).toLocaleString() : 'not recorded';
const oneLine = text => String(text).replaceAll('\n', ' ').replaceAll('|', '\\|');

export function renderReport(state, runId, receipt = buildReceipt(state)) {
  const entries = Object.entries(state.steps ?? {});
  const done = entries.filter(([, step]) => step.status === 'done');
  const unfinished = entries.filter(([, step]) => step.status !== 'done');
  const findings = state.steps?.inspect?.output;
  const policy = findings?.raw?.policy;
  const patch = receipt.tirion.diff;
  const { local, sonar } = receipt.verification;
  const changeSummary = patch?.files?.length
    ? `Changes are left in the working tree for human review (${patch.files.length} file(s)).`
    : 'No code changes were made during this run.';
  const table = entries.map(([name, step]) => `| ${name} | ${step.status} | ${step.error ? oneLine(step.error) : summarize(step.output)} |`).join('\n') || '| none | not started | No steps recorded |';
  const attention = unfinished.length
    ? unfinished.map(([name, step]) => `- **${name}** (${step.status}): ${step.error ? oneLine(step.error) : 'did not finish'}`).join('\n')
    : '- Review the generated diff before merging or deploying.\n- Confirm credentials, SonarQube project configuration, and any proposed dependency changes.';
  const risk = policy
    ? `- Risk exposure score: **${policy.exposure}**\n- Automatic candidates: **${policy.candidates.length} of at most ${policy.policy.maxChanges}**\n- Risk represented by candidates: **${policy.estimatedRiskRemoved}**\n- Held for human review: **${policy.held.length}**\n\n`
    : '';
  return `# Nightshift morning report

**Run:** ${runId}<br>
**Started:** ${time(state.createdAt)}<br>
**Generated:** ${new Date().toLocaleString()}

## Executive handover

${done.length} workflow steps completed; ${unfinished.length} need attention. ${changeSummary} This report reflects recorded command output and does not imply a passing SonarQube gate unless one is explicitly shown below.

**Merge eligible:** ${receipt.mergeEligible ? 'yes, pending human review' : 'no'}
${receipt.blockers.map(item => `- ${oneLine(item)}`).join('\n')}

## What happened

| Step | Status | Detail |
|---|---|---|
${table}

## Findings

${risk}\`\`\`json
${JSON.stringify(findings ?? { note: 'Inspection has not completed.', sources: state.inspectionSources }, null, 2)}
\`\`\`

## Tirion changes

${patch ? `- Diff: \`${patch.beforeTree}\` to \`${patch.afterTree}\` (\`${patch.patchFile}\`)
- Files: ${patch.files.join(', ') || 'none'}` : 'No before/after diff recorded.'}
- Tirion attempts: ${receipt.tirion.attempts}
- Interrupted stages: ${receipt.interruptions.map(item => item.stage).join(', ') || 'none recorded'}

## Verification

- Local checks: ${local.status}${local.script ? ` (npm run ${local.script})` : ''}
- SonarQube quality gate: ${sonar.status}

## Needs your attention

${attention}

## Recovery and audit

Checkpoint: \`runs/${runId}/checkpoint.json\`. Receipt: \`runs/${runId}/change-receipt.json\`. Completed steps are reused after restart; failed or interrupted steps can be retried. See the timestamped JSONL event log beside this report.
`;
}

function summarize(value) {
  if (value == null) return 'No output';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return oneLine(text.slice(0, 180));
}

export async function writeReport(state, runDir, runId, receipt = buildReceipt(state)) {
  await mkdir(runDir, { recursive: true });
  const markdown = renderReport(state, runId, receipt);
  await writeFile(`${runDir}/morning-report.md`, markdown);
  await writeFile(`${runDir}/morning-report.html`, renderDashboard(state, runId, receipt));
  return markdown;
}

// Replay the recorded decision, never compare an archived run to today's workspace.
async function savedReceipt(state, runDir, runId) {
  let saved;
  try {
    saved = JSON.parse(await readFile(`${runDir}/change-receipt.json`, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
  // Only a matching receipt can attest to the final workspace comparison. Recheck
  // all other blockers from the checkpoint, including the patch vs. verified tree.
  const expected = buildReceipt(state, state.steps?.verify?.output?.tree);
  const recorded = {
    ...expected,
    generatedAt: saved?.generatedAt,
    blockers: saved?.blockers,
    mergeEligible: saved?.mergeEligible
  };
  // A resumed run may reuse every step but stop before replacing its old receipt.
  const issued = Date.parse(saved?.generatedAt);
  const current = Number.isFinite(issued) && (!state.finishedAt || issued >= Date.parse(state.finishedAt));
  if (state.runId !== runId || !current || !Array.isArray(saved.blockers) || !isDeepStrictEqual(saved, recorded)) {
    const fallback = buildReceipt(state);
    fallback.mergeEligible = false;
    fallback.blockers.unshift('Saved change receipt is missing, invalid, stale or inconsistent with the checkpoint.');
    fallback.generatedAt = null;
    return fallback;
  }
  const blockers = [...new Set([...saved.blockers, ...expected.blockers])];
  if (saved.mergeEligible !== true && !blockers.length) blockers.push('Saved receipt does not authorize merge eligibility.');
  if (!state.finishedAt && !blockers.length) blockers.push('Run completion was not recorded.');
  return { ...saved, blockers, mergeEligible: blockers.length === 0 };
}

export async function regenerateReport(runDir, runId) {
  // Unlike loadState, a missing checkpoint must not create a new run or timestamp.
  const state = JSON.parse(await readFile(`${runDir}/checkpoint.json`, 'utf8'));
  return writeReport(state, runDir, runId, await savedReceipt(state, runDir, runId));
}
