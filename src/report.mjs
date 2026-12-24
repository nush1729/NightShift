import { writeFile, mkdir } from 'node:fs/promises';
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

${done.length} workflow steps completed; ${unfinished.length} need attention. Changes are left in the working tree for human review. This report reflects recorded command output and does not imply a passing SonarQube gate unless one is explicitly shown below.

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

export async function writeReport(state, runDir, runId, receipt) {
  await mkdir(runDir, { recursive: true });
  await writeFile(`${runDir}/morning-report.md`, renderReport(state, runId, receipt));
}
