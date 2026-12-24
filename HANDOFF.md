# Cross-assistant handoff

This repository is shared by GPT/Codex and Claude Code. Read `AGENTS.md`, `PARALLEL_WORK.md`, and this file before taking over.

## Product

- Track: tech debt night crew.
- Product: Nightshift Janitor, a bounded overnight dependency and code quality maintenance crew.
- USP: a deterministic risk budget and evidence ledger. Every proposed change should have source evidence, policy decision, Tirion output, actual checks, Sonar status, and recovery history.
- Merge rule: a computed Sonar pass is required, then a human reviews and merges. The product never auto-merges.
- Cost rule: no new paid APIs or services. Omega uses Claude Code Pro sign-in; Tirion is intended to use ChatGPT subscription sign-in. Plan limits apply.

## Current external state

- Public repo: `https://github.com/nush1729/NightShift`, main commit currently on GitHub is `7153925 Build Nightshift Janitor project`.
- SonarQube Cloud organization: `nush1729`; project key: `nush1729_NightShift`; project URL: `https://sonarcloud.io/summary/overall?id=nush1729_NightShift&branch=main`.
- Sonar imported and analyzed main, but the dashboard currently says **Quality gate: Not computed**. Do not claim a pass.
- Claude Code CLI updated to 2.1.358. Omega `1.9.0` confirms `claude-code` signed in with the Claude Pro plan. No Anthropic API token was created.
- Tirion `0.7.0.1003` is installed and signed in to ChatGPT Plus with profile `chatgpt`, model GPT-6.3 Astra at high reasoning, and Workspace access. A read-only Tirion prompt returned `READY` with no tool calls. Tirion prints API-equivalent usage in its session summary; do not interpret that estimate as an API key or claim unlimited use.
- No Sonar token is stored as a GitHub Actions secret; no required branch status rule is confirmed.
- No real shift, six-hour log, pull-the-plug recording, or demo video exists. The hackathon deadline was Dec 23, 2026. WeMakeDevs has announced late submissions are open, but eligibility for judging/prizes is unconfirmed.

## Work in progress in the main worktree

Uncommitted changes route Omega Scout and Reviewer calls through `omega code-worker chat --provider claude-code`, switch `.env.example` away from the weak local model, update README/architecture, and add `CLAUDE_TASK.md`, `PARALLEL_WORK.md`, and `SUBMISSION_DRAFT.md`. Review these changes before committing.

## Current implementation

- `src/workflow.mjs`: Omega Scout/Reviewer, repository inspection, Tirion prompt, verification, checkpoint orchestration.
- `src/policy.mjs`: deterministic risk cards and candidate caps.
- `src/state.mjs`: atomic JSON checkpoints and resumable stages.
- `src/report.mjs`: evidence-based morning report.
- `.github/workflows/quality-gate.yml`: GitHub workflow that runs local checks and waits for SonarQube Cloud; it needs `SONAR_TOKEN` configured before it can pass.
- `CLAUDE.md` and `CLAUDE_TASK.md`: Claude operating instructions and bounded runtime-hardening assignment.
- `PARALLEL_WORK.md`: lane ownership and worktree integration steps.
- `SUBMISSION_DRAFT.md`: honest form answers and missing evidence checklist.

## Parallel lane plan

- GPT/Codex owns provider auth, Sonar/GitHub setup, README/architecture/handoff/submission docs in the main worktree.
- Claude owns `src/**` and new `test/**` only in sibling worktree `../nighshift-claude`, branch `claude/runtime-hardening`.
- Do not run both assistants in the same checkout. Integrate Claude's branch only after reviewing its diff.

## Checks already completed

- Package install completed; npm audit showed zero vulnerabilities at that time.
- Earlier `npm run check` passed before the current workflow/provider change. Re-run after current integration changes; do not describe it as current validation until then.
- Omega local-model smoke call once returned `OK`, but the small Qwen 1.5B model produced irrelevant review text. It is not recommended for reasoning.

## Next actions

1. Commit current main-worktree changes, then create the dedicated Claude worktree as described in `PARALLEL_WORK.md`.
2. Run Claude's bounded runtime task via Omega on that separate worktree; review and integrate its result.
4. Set up the Sonar project token in GitHub Actions secrets and the required status check/rule. Never put the token in repo files or logs.
5. Recheck Sonar until it reports a computed result. Fix genuine findings; do not weaken the gate.
6. Run actual workflow/recovery evidence and update this file with exact outputs. Keep qualification claims separate from personal-project progress.
7. Confirm with WeMakeDevs whether late submissions qualify before submitting prize claims.

## Context for Claude and GPT/Codex

Claude prompt: read `CLAUDE.md` and `CLAUDE_TASK.md`, then follow the dedicated-worktree instructions.

GPT/Codex prompt: read `AGENTS.md`, `PARALLEL_WORK.md`, and this file; continue the next incomplete main-worktree item without editing Claude-owned source files.
