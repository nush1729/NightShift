# Cross-assistant handoff

Read `AGENTS.md`, `PARALLEL_WORK.md`, and this file before taking over.

## Project and guardrails

Nightshift Janitor is a personal project for the tech-debt night crew track. Omega runs a Scout and Reviewer through the Claude Code subscription route; Tirion is the implementation worker configured with the ChatGPT subscription sign-in. A deterministic risk budget gates what Tirion receives. A computed SonarQube pass is required for merge eligibility, and a human reviews and merges. Do not claim a six-hour run or hackathon evidence unless a real qualifying run exists.

## Current repo state

- Public repository: `https://github.com/nush1729/NightShift`
- SonarQube Cloud project: `https://sonarcloud.io/summary/overall?id=nush1729_NightShift&branch=main`
- Submission form and stable links: see `SUBMISSION_LINKS.md`.
- Runtime hardening from `claude/runtime-hardening` has been reviewed and merged into `main` as `b73e829` (merge commit follows).
- Runtime fixtures: `npm test` has 9 passing cases, including interrupted Tirion retry and computed Sonar pass behavior. `npm run check` passed before integration; rerun both on current main.
- GitHub Actions secret `SONAR_TOKEN` and variables `SONAR_ORGANIZATION=nush1729`, `SONAR_PROJECT_KEY=nush1729_NightShift` are configured. Never print or commit the token.
- The last observed `SonarQube quality gate` run failed because SonarQube Cloud Automatic Analysis conflicted with CI analysis. Automatic Analysis has now been disabled; push the merged changes and verify the fresh workflow run.
- The `main` branch protection/ruleset has not yet been confirmed. Require the `SonarQube quality gate` status before merging once a successful run exists.
- Omega is authenticated using Claude Pro via Claude Code; Tirion is configured with ChatGPT subscription sign-in. Plan limits apply.
- No genuine six-hour unattended run, video, or pull-the-plug demo has been recorded. Do not claim one.

## Runtime behavior

- `src/workflow.mjs` orchestrates inspection, Omega, Tirion, checks, and report writing.
- `src/policy.mjs` builds risk cards, limits approved candidates, and checks actual package changes.
- `src/evidence.mjs` rejects unusable npm results and recognizes only a computed Sonar gate.
- `src/git.mjs` creates read-only Git tree snapshots and the before/after patch.
- `src/receipt.mjs` records merge eligibility and blockers.
- `src/state.mjs` stores atomic checkpoints and records interrupted stages.
- `src/report.mjs` writes the morning report, including what failed and what needs human review.
- `test/runtime.test.mjs` uses temporary fixture repositories and stand-in commands; it is not evidence of a real overnight run.

## Next actions

1. Run `npm run check` and `npm test` after the merged changes.
2. Push the merge and inspect the newest GitHub Actions `SonarQube quality gate` run.
3. If it passes, set a `main` branch rule requiring that exact check; verify the rule is active.
4. Resolve any real Sonar findings without weakening the gate.
5. Keep demo, run evidence, submission answers, and morning report honest and update the stable pages when genuine assets exist.
