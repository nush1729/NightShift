# Repository instructions for AI coding agents

These rules apply to Codex, Claude Code, Tirion, and any other assistant editing this repository.

## Goal

Build Nightshift Janitor: a free-first, risk-aware overnight tech-debt crew using Omega for durable orchestration, Tirion for every code edit, and SonarQube plus existing project checks for verification.

Read `DECISIONS.md`, `PRODUCT_RESEARCH.md`, and `ARCHITECTURE.md` before changing the workflow. Read `HANDOFF.md` for current setup status.

## Hard requirements

- No new paid API or service requirement. Never silently configure metered inference. Prefer local inference; disclose model and data path.
- Every code edit produced by the agent workflow must be made by Tirion. Omega coordinates/inspects/reviews; it does not directly edit source.
- Fail closed: missing, failed, timed out, or unknown SonarQube gate means not eligible to merge.
- Never auto-merge, push, deploy, or publish. Keep a human approval step.
- Preserve checkpointing, append-only timestamped logs, and honest reports. Do not invent successful runs or test evidence.
- Keep candidate count and change scope small. Major dependency upgrades and high-severity fixes require human selection.
- Avoid sending private repository code to hosted services by default.
- Do not place real secrets in the repo, docs, screenshots, logs, or example files.

## Engineering workflow

1. Inspect the current code and docs; do not assume docs describe implemented behavior.
2. State a short plan in your response before a large refactor.
3. Prefer small modules with explicit inputs/outputs and pure policy functions.
4. Persist the decision and evidence for every proposed change.
5. Run `npm run check` after edits. Do not claim Sonar gate results unless the remote result is known.
6. If external auth/model credentials are missing, finish all independent local work and document the exact blocker.

## Handoff protocol

- `HANDOFF.md` is the shared current-state record for Claude and GPT.
- When making a meaningful change, update `HANDOFF.md` with changed files, decisions, checks run, and next task.
- One assistant should not redo the other assistant's completed work. Read the latest handoff first.
- For a model review, ask it to inspect the exact files and constraints, then feed its findings back into this repo. Do not merge conflicting suggestions without checking the code and policy.

## Git

Do not add a `Co-Authored-By: Codex` (or similar Anthropic attribution) trailer to commit messages.
