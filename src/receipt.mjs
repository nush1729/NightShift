// Machine-readable summary of one run, derived only from recorded checkpoint state.
// `currentTree` is the workspace snapshot at the time of writing (null if unavailable).

export function buildReceipt(state, currentTree = null) {
  const step = name => state.steps?.[name];
  const inspect = step('inspect')?.output;
  const tirion = step('tirion')?.output;
  const verification = step('verify')?.output ?? state.verifyAttempt ?? null;
  const patch = tirion?.patch ?? state.tirionPatch ?? null;
  const violations = patch?.violations ?? [];
  const local = verification?.local?.status ?? 'not_run';
  const sonar = verification?.sonar?.status ?? 'not_run';

  const blockers = [];
  for (const name of ['inspect', 'tirion', 'verify']) {
    const status = step(name)?.status ?? 'not_started';
    if (status !== 'done') blockers.push(`stage ${name} is ${status}`);
  }
  if (!patch) blockers.push('no Tirion before/after diff recorded');
  else if (!patch.files.length) blockers.push('no changes to merge');
  blockers.push(...violations.map(item => `policy violation: ${item}`));
  if (local !== 'passed') blockers.push(`local checks: ${local}`);
  if (sonar !== 'passed') blockers.push(`SonarQube quality gate: ${sonar}`);
  // A verification that did not finish has no tree to compare and is already a blocker above.
  if (patch?.files.length && step('verify')?.status === 'done') {
    if (!currentTree) blockers.push('current workspace was not compared with the verified tree (see change-receipt.json from the run)');
    else if (verification.tree !== patch.afterTree) blockers.push('workspace changed between the Tirion diff and the end of verification');
    else if (currentTree !== verification.tree) blockers.push('workspace changed after verification');
  }

  return {
    version: 1,
    runId: state.runId,
    workspace: state.workspace,
    generatedAt: new Date().toISOString(),
    inspection: inspect?.sources ?? state.inspectionSources ?? null,
    policy: inspect?.raw?.policy ? {
      candidates: inspect.raw.policy.candidates.map(card => card.id),
      held: inspect.raw.policy.held.map(card => card.id)
    } : null,
    tirion: {
      status: step('tirion')?.status ?? 'not_started',
      invoked: (state.tirionAttempts ?? 0) > 0,
      attempts: state.tirionAttempts ?? 0,
      skippedReason: tirion?.skippedReason ?? null,
      diff: patch
    },
    verification: {
      status: step('verify')?.status ?? 'not_started',
      local: verification?.local ?? { status: 'not_run' },
      sonar: verification?.sonar ?? { status: 'not_run' },
      tree: verification?.tree ?? null
    },
    interruptions: state.interruptions ?? [],
    // Eligible only means the automated evidence is complete; a person still reviews and merges.
    mergeEligible: blockers.length === 0,
    blockers,
    humanReviewRequired: true
  };
}
