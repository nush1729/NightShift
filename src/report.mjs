import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const time = value => value ? new Date(value).toLocaleString() : 'not recorded';

export function renderReport(state, runId) {
  const entries = Object.entries(state.steps ?? {});
  const done = entries.filter(([, step]) => step.status === 'done');
  const failed = entries.filter(([, step]) => step.status === 'failed');
  const findings = state.steps?.inspect?.output;
  const policy = findings?.policy;
  const verify = state.steps?.verify?.output;
  const table = entries.map(([name, step]) => `| ${name} | ${step.status} | ${step.error ?? summarize(step.output)} |`).join('\n') || '| none | not started | No steps recorded |';
  const attention = failed.length
    ? failed.map(([name, step]) => `- **${name}:** ${step.error}`).join('\n')
    : '- Review the generated diff before merging or deploying.\n- Confirm credentials, SonarQube project configuration, and any proposed dependency changes.';
  const risk = policy
    ? `- Risk exposure score: **${policy.exposure}**\n- Automatic candidates: **${policy.candidates.length} of at most ${policy.policy.maxChanges}**\n- Risk represented by candidates: **${policy.estimatedRiskRemoved}**\n- Held for human review: **${policy.held.length}**\n\n`
    : '';
  return `# Nightshift morning report

**Run:** ${runId}<br>
**Started:** ${time(state.createdAt)}<br>
**Generated:** ${new Date().toLocaleString()}

## Executive handover

${done.length} workflow steps completed; ${failed.length} need attention. Changes are left in the working tree for human review. This report reflects recorded command output and does not imply a passing SonarQube gate unless one is explicitly shown below.

## What happened

| Step | Status | Detail |
|---|---|---|
${table}

## Findings

${risk}\`\`\`json
${JSON.stringify(findings ?? { note: 'Inspection has not completed.' }, null, 2)}
\`\`\`

## Verification

${verify ? `- Local checks: ${verify.local ?? 'not recorded'}
- SonarQube: ${verify.sonar ?? 'not run'}` : 'Verification has not completed.'}

## Needs your attention

${attention}

## Recovery and audit

Checkpoint: \`runs/${runId}/checkpoint.json\`. Completed steps are reused after restart; failed or interrupted steps can be retried. See the timestamped JSONL event log beside this report.
`;
}

function summarize(value) {
  if (value == null) return 'No output';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.replaceAll('|', '\\|').slice(0, 180).replaceAll('\n', ' ');
}

export async function writeReport(state, runDir, runId) {
  await mkdir(dirname(`${runDir}/morning-report.md`), { recursive: true });
  await writeFile(`${runDir}/morning-report.md`, renderReport(state, runId));
}
