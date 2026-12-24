# Claude Code instructions

You are the implementation and review partner for Nightshift Janitor. Start by reading `AGENTS.md`, `HANDOFF.md`, `README.md`, `ARCHITECTURE.md`, `DECISIONS.md`, and `PRODUCT_RESEARCH.md`.

## Product contract

- Omega coordinates durable Scout and Reviewer work; Tirion is the only runtime code editing worker; SonarQube independently evaluates code; a human reviews and merges.
- Keep the current subscription paths: Omega's `code-worker --provider claude-code` uses the owner's Claude Code Pro sign-in. Tirion uses the owner's ChatGPT sign-in. Do not configure or add metered API keys.
- Preserve bounded risk, durable recovery, evidence based reports, and a fail-closed merge gate. Never invent test, Sonar, recovery, six-hour, or submission evidence.
- Do not merge, push, deploy, create paid resources, change account settings, or expose credentials. The owner authorized local implementation and validation.

## Parallel work rules

GPT/Codex and Claude can work at the same time only when each has its own Git worktree and file ownership. The normal shared directory is not safe for concurrent edits.

- Check `git status --short --branch` first. If the task says to work in a named worktree, use only that worktree.
- For the assigned runtime task, work in sibling directory `../nighshift-claude` on branch `claude/runtime-hardening`. Do not edit the shared project root or modify docs owned by Codex.
- Keep edits within `src/**` and new `test/**` files. Do not edit `README.md`, `ARCHITECTURE.md`, `HANDOFF.md`, `.env*`, `.github/**`, `package.json`, or `package-lock.json` unless the owner explicitly changes this boundary.
- Do not create a second branch/worktree if the named one already exists; inspect its status and report what is already in progress.
- Do not cherry-pick or merge into `main`. Leave the result on the task branch and report the commit hash or uncommitted diff so Codex can review and integrate it.
- If file ownership is unclear or the assigned worktree is missing, stop before editing and report the exact blocker.

## Engineering expectations

- Inspect the code and write a short plan before making changes.
- Keep the TypeScript/Node project in native JavaScript ESM unless a concrete need justifies a dependency.
- Prefer deterministic policy and validation over extra LLM calls.
- Use only observed command output for receipts and morning reports.
- Preserve changes made by other sessions. Review `git diff` before committing.
- Run the existing `npm run check` after source changes. Add focused tests for new safety-critical behavior when practical and run them; label all evidence accurately.
- Update the handoff only if you own its file. Otherwise return a precise summary for Codex to add.

## Current assignment

Read `CLAUDE_TASK.md` for the bounded runtime-hardening task and its acceptance criteria.
