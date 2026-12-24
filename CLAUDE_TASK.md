# Claude task: runtime hardening

Use this prompt in Claude Code or through Omega's Claude subscription worker. This task is intentionally separate from Codex's active provider, Sonar, and documentation setup.

## Ready-to-run prompt

> Read `CLAUDE.md`, `AGENTS.md`, `HANDOFF.md`, `ARCHITECTURE.md`, and the current source before editing. Work only in sibling worktree `../nighshift-claude`, branch `claude/runtime-hardening`. Do not edit the shared worktree. If that worktree already exists, inspect its branch, status, and diff before proceeding. Own only `src/**` and new `test/**` files.
>
> Audit and harden the Nightshift Janitor runtime around bounded changes, crash recovery, and honest morning evidence. First report a short plan. Then implement the highest-value source changes that fit this scope. In particular, inspect whether: (1) inspection failures remain visible instead of becoming empty findings, (2) a stage interrupted halfway through can be retried without false completion, (3) Tirion output is linked to an exact before/after diff, (4) policy-held changes cannot reach Tirion, and (5) verification cannot claim a Sonar pass when Sonar is disabled or has not returned a computed passing gate. Add a small machine-readable change receipt if it can be done without broadening the project.
>
> Keep all code edits performed by the product routed through Tirion. Do not make the Omega Scout/Reviewer edit the target repository. Do not auto-merge, push, deploy, create credentials, or add paid services. Keep provider auth in local sign-in stores; never write tokens to files, logs, or reports. Avoid fake fixtures being reported as real runs.
>
> Run `npm run check` and any focused tests you add. Review your diff for unrelated edits. Do not commit or merge. Return: changed files, behavior improved, exact commands and outcomes, remaining blockers, and the worktree branch/commit or diff state. Do not say Sonar passes unless a real computed Sonar pass is present.

## Expected deliverable

A focused source diff on the dedicated worktree, plus concise evidence that recovery and gate status stay honest. If you cannot access that worktree or a requirement conflicts with current code, explain the blocker and stop before touching the shared root.
