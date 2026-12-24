# Product decisions

## Chosen track

**Tech debt night crew**, narrowed to low-risk SonarQube and dependency maintenance findings.

## Product promise

Nightshift proposes a small, risk-budgeted maintenance patch overnight, routes every code edit through Tirion, verifies it with repository checks and SonarQube, survives a process restart, and leaves a reviewer-ready change receipt. No automatic merge or deploy.

## USP

**Bounded-autonomy evidence ledger:** every proposed change includes the source finding, confidence/risk decision, exact patch, test commands and results, Sonar gate state, and recovery history. Missing evidence means “held,” never “passed.”

## Why not build another dependency bot?

Dependabot and Renovate already solve dependency detection, scheduling, grouping, dashboards, and PR creation well. Nightshift uses their same ecosystem evidence but focuses on what is safe to let an agent do and what a reviewer needs to trust a patch.

## Free-first constraint

- Do not add paid API calls or paid SaaS dependencies to the default path.
- Use local models (e.g. Ollama) when the exact model license and device capacity permit.
- Existing Claude Pro/GPT Plus subscriptions may be used manually by the owner, but project defaults must not assume either or silently cause metered API charges.
- Public repo + free SonarQube Cloud is optional, never the only execution path.
- Before adding a tool, record license, free-tier limits, data exposure, and whether it can be replaced locally.

## Safety invariants

1. Every source-code edit is done by Tirion; Omega can inspect, decide, and orchestrate but cannot patch files directly.
2. Only policy-approved, low-risk candidates are passed to Tirion.
3. Every candidate gets repository checks and a SonarQube result. Gate failure, timeout, unknown state, missing token, or missing project config means not merge-eligible.
4. Never auto-merge, push, deploy, or publish. Human review is always required.
5. Persist checkpoints before/after each phase; do not repeat completed phases after restart.
6. Never fabricate reports, timestamps, tests, or Sonar status.
7. Don't send private source to cloud models or services without explicit owner choice.

## Current code vs target

The initial CLI and risk-card scaffold exists. The Sonar GitHub Actions workflow is present, but the GitHub repository rules, Sonar project, secrets, and real gate result are not configured. Local code still needs an isolated worktree/patch receipt implementation and model/auth setup before it should be used on another repository.
