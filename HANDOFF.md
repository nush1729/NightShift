# Cross-assistant handoff

Read `AGENTS.md`, `PARALLEL_WORK.md`, and this file before taking over.

## Project and guardrails

Nightshift Janitor is a personal project for the tech-debt night crew track. Omega runs a Scout and Reviewer through the Claude Code subscription route; Tirion is the implementation worker configured with the ChatGPT subscription sign-in. A deterministic risk budget gates what Tirion receives. A computed SonarQube pass is required for merge eligibility, and a human reviews and merges. Do not claim a six-hour run or hackathon evidence unless a real qualifying run exists.

## Current repo state

- Public repository: `https://github.com/nush1729/NightShift`
- SonarQube Cloud project: `https://sonarcloud.io/summary/overall?id=nush1729_NightShift&branch=main`
- Submission form and stable links: see `SUBMISSION_LINKS.md`.
- Runtime hardening from `claude/runtime-hardening` was merged into `main` before the coverage PR.
- Dashboard branch: `src/dashboard.mjs` and `src/dashboard.css` render offline HTML alongside Markdown on success and failure. `src/report.mjs` and `src/cli.mjs` rebuild both with `npm run report -- <run-id>` from the checkpoint and matching receipt. Replay describes the saved snapshot, never a fresh workspace comparison. Missing, stale or inconsistent evidence blocks eligibility. No changes to risk policy, runtime dependencies or lockfile.
- `package.json` includes the renderer in syntax checks. `test/dashboard.test.mjs` and `test/runtime.test.mjs` cover hostile text, missing/stale receipts, verification failures, interruption recovery and a fixture pass. `README.md` and `ARCHITECTURE.md` describe output and replay.
- Local checks on this branch: `npm run check`, `npm test` (14/14), `npm run coverage` (95.7% lines overall, 100% for dashboard and report), and `npm audit --audit-level=moderate` all passed. Checked a temporary blocked fixture in managed Chrome at 1366px and 360px. No real shift was run.
- GitHub Actions secret `SONAR_TOKEN` and variables `SONAR_ORGANIZATION=nush1729`, `SONAR_PROJECT_KEY=nush1729_NightShift` are configured. Never print or commit the token.
- SonarQube Cloud is on CI-based analysis. Main workflow run 7 completed successfully after PR #1; the main quality-gate API reported `OK` with 88.2% new-code coverage.
- Active ruleset `Protect main with SonarQube` targets `main`, requires PRs, requires the `SonarQube quality gate` check and an up-to-date branch, blocks force pushes/deletion, and has an empty bypass list. Required approval count is 0 because this is a personal repo.
- PR #1 (`Report test coverage to SonarQube`) merged as `3d8ebe9`; its pull-request Sonar check passed. Coverage instrumentation uses c8 and LCOV; local npm audit currently reports zero vulnerabilities.
- Omega is authenticated using Claude Pro via Claude Code; Tirion is configured with ChatGPT subscription sign-in and used to implement the report dashboard. Plan limits apply.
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

1. Review Tirion's dashboard feature on `feature/morning-report-dashboard`; local `npm run check`, `npm test`, `npm run coverage`, and `npm audit --audit-level=moderate` already pass.
2. Push the feature through a PR and wait for the required Sonar gate before merging.
3. Update `MORNING_REPORT.md` with a real generated run report only after an actual run.
4. Record a demo and a genuine six-hour unattended run only if WeMakeDevs confirms late evidence can qualify; do not invent event evidence.
