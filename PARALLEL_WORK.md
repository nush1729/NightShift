# Parallel work protocol

Claude and GPT/Codex can contribute concurrently. They must not edit the same checkout or files at the same time.

## Current lane ownership

| Lane | Worktree | Files | Provider |
|---|---|---|---|
| GPT/Codex | `/Users/anushkanair/nighshift` | Provider integration, Sonar/GitHub configuration, README, architecture, handoff | Tirion with ChatGPT plan when signed in |
| Claude | `../nighshift-claude` | `src/**` and new `test/**` only | Omega code-worker with Claude Code Pro sign-in |

The two providers use separate local subscription sign-ins and have separate plan limits. One does not automatically inherit the other's context, credentials, or file changes. Claude reads `CLAUDE.md` and `CLAUDE_TASK.md`; GPT/Codex reads `AGENTS.md` and `HANDOFF.md`.

## Start Claude's lane

From the main repository, after the current Codex changes are committed:

```sh
git worktree add ../nighshift-claude -b claude/runtime-hardening HEAD
```

If the worktree or branch already exists, inspect it instead of creating a duplicate. Claude Code can work directly in that directory, or Omega can invoke it:

```sh
omega code-worker chat \
  --provider claude-code \
  --sandbox-root ../nighshift-claude \
  --permission-mode acceptEdits --allow-accept-edits \
  --task-file CLAUDE_TASK.md
```

Run the command from the main repo so `CLAUDE_TASK.md` is available as input, or copy the prompt text into the task argument. Omega runs the owner's signed-in Claude Code CLI. The task confines Claude to its worktree; the permission flag allows edits within that root. Review its diff before integration.

## Integrate

1. GPT/Codex finishes its docs/provider/Sonar changes in the main worktree and records the base commit.
2. Claude works only in the dedicated runtime worktree and reports the exact branch/diff and check evidence.
3. GPT/Codex reviews the source diff and resolves conflicts deliberately. It may cherry-pick Claude's reviewed commit or apply selected changes; do not merge blindly.
4. Run the consolidated checks after integration and update `HANDOFF.md` with actual evidence and remaining external setup.
5. Remove the extra worktree only after integration is complete: `git worktree remove ../nighshift-claude`.

## Safe concurrency rules

- Never launch both assistants in the same working directory.
- Never assign both lanes the same file; edit `PARALLEL_WORK.md` first if ownership must change.
- Do not let two agents push to `main`, change Sonar secrets, or update branch protection concurrently.
- Stop a lane before moving its uncommitted files. A worktree isolates working files, but both lanes still share Git refs and can race if they create or move the same branch.
- Treat OAuth codes and provider sign-ins as private; do not paste them into Markdown, issue text, commits, or run logs.
