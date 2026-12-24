# Architecture: Nightshift Janitor

## Goal and boundaries

Nightshift Janitor performs a cautious overnight dependency and quality review. It gathers evidence from a target repository, delegates interpretation to Omega, delegates any scoped edit to Tirion, then runs the target's checks and produces an auditable morning report. The human owns review, merge, and deployment.

## Components

| Component | Responsibility | Durable output |
|---|---|---|
| CLI (`src/cli.mjs`) | Start one shift, long watch mode, or render an existing report | Process arguments and exit status |
| Omega Night Scout (Omega code-worker, Claude plan via Claude Code) | Prioritize inspection evidence and identify safe versus human-only work | Scout triage in checkpoint |
| Repository inspector (`workflow.mjs`) | Collect npm outdated, npm audit, Git status, optional SonarScanner output | Raw inspection evidence |
| Tirion worker | Receive a constrained prompt, implement only justified changes, run existing checks | Captured stdout/stderr and target working tree diff |
| Omega Night Reviewer (Omega code-worker, Claude plan via Claude Code) | Explain evidence and verification without inferring success | Reviewer handover in checkpoint |
| Checkpoint store (`state.mjs`) | Atomically persist stage status and outputs before/after work | `runs/<id>/checkpoint.json` |
| Event log | Append timestamped workflow events | `runs/<id>/events.jsonl` |
| Report renderer (`report.mjs`, `dashboard.mjs`, `dashboard.css`) | Render Markdown and a self-contained offline dashboard from the checkpoint and receipt on success, failure or explicit replay | `runs/<id>/morning-report.md`, `runs/<id>/morning-report.html` |
| Shift console (`console.mjs`) | Index saved report files and checkpoint status | `runs/index.html` |
| Local console server (`server.mjs`) | Serve a read-only, refreshing view of saved checkpoints on loopback | `http://127.0.0.1:8766/` |
| Policy engine (`policy.mjs`) | Convert advisories and outdated packages into risk scored cards; cap automatic work | Candidates and held queue in checkpoint |
| Evidence parser (`evidence.mjs`) | Reject unusable npm inspection output and require a computed Sonar pass | Explicit source and gate statuses |
| Git evidence (`git.mjs`) | Snapshot workspace trees without touching its real Git index; compare before/after files | Tree IDs and patch basis |
| Change receipt (`receipt.mjs`) | Derive merge eligibility from recorded patch, checks, gate, and current tree | `runs/<id>/change-receipt.json` |
| GitHub quality gate workflow | Run local checks and wait for SonarQube Cloud on each pull request | Required status when repository rules enforce it |

## Workflow

```mermaid
flowchart TD
  A[Start or resume shift] --> B[Load checkpoint]
  B --> C[Inspect npm, audit, Git, optional Sonar]
  C --> D[Omega Night Scout triage]
  D --> P[Risk budget separates candidates and held queue]
  P --> E[Tirion receives scoped maintenance prompt]
  E --> F[Local test or check script]
  F --> G[Optional SonarScanner]
  G --> H{SonarQube gate passed?}
  H -->|No or unknown| K[Block verified status and report attention]
  H -->|Yes| R[Omega Night Reviewer checks evidence]
  R --> I[Persist report and event log]
  I --> J[Human reviews local diff]
  F -. failure .-> K[Persist failure and report attention item]
```

Each stage uses `once()`: before execution it writes `running`; after a successful result it atomically writes `done` and the output. A restart skips `done` stages. A failed stage is retried on the next run. The Tirion baseline is saved before the first attempt and reused on retry, so partial changes are captured in a patch and checked against policy. Interrupted stages are listed in the report. A child Tirion process may outlive a killed parent; inspect `git diff` before resuming and stop any leftover worker before restarting.

## Data and trust model

- API credentials are environment variables and are not copied into checkpoint files.
- The target repository is supplied by `WORKSPACE`; inspect the path and Git status before running.
- Omega model output is treated as an explanation and task direction, not proof.
- Tirion receives findings, not authority to merge or deploy. It is explicitly asked to avoid broad upgrades and unrelated edits.
- Local command output and SonarQube gate status are reported separately. Scanner exit code alone does not establish that the remote quality gate passed.
- An inspection source that fails or returns malformed output blocks triage rather than being treated as no findings.
- Tirion receives only approved candidates. Afterward, the actual manifest, lockfile and scripts are checked against policy; the recorded tree must remain unchanged through verification.
- A merge receipt is eligible only when inspection, Tirion, local checks, a computed Sonar pass, policy validation, and tree consistency all pass. Human review and merge remain required.
- The policy engine permits at most three low risk candidates by default (score 16 or lower). Major version updates and higher severity security items remain visible for human judgment. Operators can lower the limits with `MAX_AUTOMATIC_RISK` and `MAX_AUTOMATIC_CHANGES`.
- SonarQube Cloud must return a passing quality gate before a change is eligible to merge. GitHub Actions waits for the gate; repository branch rules must require its status and disable bypasses. Nightshift itself never merges.
- The checkpoint contains inspection results and agent text. Treat it as potentially sensitive when the target repository contains private dependency or issue details.

## Recovery behavior

`checkpoint.json.tmp` is written and renamed over `checkpoint.json`, reducing the chance of a partially written state document. Every stage status is saved before external work begins. If the process stops during a stage, the next invocation retries that stage. It does not repeat earlier completed stages. JSONL event records are append-only and include UTC ISO timestamps.

## Configuration

| Variable | Purpose |
|---|---|
| `WORKSPACE` | Repository inspected and modified by Tirion |
| `OMEGA_BIN`, `OMEGA_AGENT_PROVIDER` | Omega CLI command and subscription-backed `claude-code` worker |
| `TIRION_BIN` | Tirion executable path or command name |
| `SONAR_ENABLED` | Enable SonarScanner calls when `true` |
| `SONAR_TOKEN`, `SONAR_HOST_URL`, `SONAR_ORGANIZATION`, `SONAR_PROJECT_KEY` | SonarQube Cloud configuration |
| `RUN_ID` | Stable identifier for deliberate resume |
| `SHIFT_HOURS`, `SHIFT_INTERVAL_MINUTES` | Watch duration and interval |
| `MAX_AUTOMATIC_RISK`, `MAX_AUTOMATIC_CHANGES` | Risk budget and candidate cap |

## Known limits and next engineering steps

1. Pin the exact Omega package versions after installing against the current registry and compile a typed API example against those versions.
2. Add an Omega durable workflow primitive when the integration is validated; the current explicit disk checkpoint is the fallback boundary and should be demonstrated by process restart.
3. Add an allowlist for target commands and repository paths, plus a clean-worktree requirement before enabling automated edits.
4. Run inspection and remediation on an isolated Git worktree, then export a patch for review.
5. Verify the SonarQube Cloud CI-based analysis workflow and require its check in a `main` branch rule.
6. Add a real six-hour unattended run, verified by timestamps, and connect the project to a SonarQube Cloud quality gate before claiming hackathon qualification.

The event page's challenge also requires actual Tirion authoring, a public GitHub repository, SonarQube Cloud gate pass, a six-hour run, a pull-the-plug demo, and feedback submission. These are external evidence requirements, not things a local scaffold can truthfully assert.
