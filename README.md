# Nightshift Janitor

An overnight maintenance crew for dependency and code quality drift. Omega coordinates a scout and reviewer, saves each completed handoff to disk, and hands every proposed code change to Tirion. SonarQube's quality gate must pass before a pull request is eligible to merge. The crew never merges or deploys: a human reviews the evidence and approves the pull request.

## Why this project

Dependency drift and security advisories return every week, and unattended dependency bots often make broad upgrades without a useful handover. Nightshift Janitor prioritizes the Night Shift judging rubric: named agent roles, durable checkpoints, explicit Tirion work, local verification, optional SonarQube scanning, a timestamped audit log, and a candid morning report.

## Requirements

- Node.js **22.18 or later** (Omega requirement)
- Tirion CLI installed and authenticated with your chosen model
- An Omega supported model provider configured; set `OMEGA_MODEL` to `vendor:model`
- A Git repository as the target workspace, with npm scripts for useful checks
- Optional: SonarQube Cloud project and `sonar-scanner`

## Setup

```sh
export PATH="/opt/homebrew/opt/node@22/bin:/Users/anushkanair/.local/bin:$PATH" # installed paths on this Mac
node --version # 22.18 or later
npm install
cp .env.example .env # then replace /Users/your-name with your account path
```

The `npm` commands load `.env`. Omega requires a model provider for agent reasoning, but it does not require a code-specialized model. The free-first default is `OMEGA_MODEL=ollama:qwen2.5-coder:1.5b`; keep Ollama running locally. `OLLAMA_NUM_CTX=16384` gives Tirion room for its tool instructions while keeping memory use below a 32k context. This small model is intended for triage and handover, not unsupervised complex repairs. Tirion is intentionally a separate installation: set `TIRION_BIN` if its executable is not named `tirion` or is not on `PATH`.

The current workspace is this project itself. To scan another repository, set `WORKSPACE=/absolute/path/to/repo`. The target must be one you are authorized to modify. The worker does not create a branch or save a commit; inspect `git diff` before accepting its changes.

## Run

```sh
ollama serve # leave running in another terminal; then:
ollama run qwen2.5-coder:1.5b
npm run check
npm run nightshift
```

Each invocation performs one shift: inspect `npm outdated`, `npm audit`, and Git status; ask the Omega Night Scout to triage evidence; hand findings to Tirion; run the target's `test` script (or `check` script if no test script exists); and ask the Omega Night Reviewer to write a candid handover. SonarScanner is optional and runs only when `SONAR_ENABLED=true`.

Every code change goes through Tirion. A failed local check or SonarQube gate blocks the run from being marked verified. The included GitHub Actions workflow waits for the SonarQube Cloud gate. In GitHub repository settings, make the `SonarQube quality gate` check required on the default branch and disallow bypasses; the workflow cannot enforce repository branch protection by itself.

### USP: risk budget and evidence ledger

Each finding becomes a risk scored decision card. By default, only low risk items (score 16 or lower) reach Tirion, with at most three candidates per run. Major upgrades and higher severity security findings stay in a human review queue. The morning report shows exposure, proposed candidates, held items, raw evidence, and the checks that actually ran. This gives teams a visible limit on autonomous blast radius while still reducing routine toil.

Run identifier, checkpoint, event log, and report are saved under `runs/<run-id>/`. Re-run with the same `RUN_ID` to resume a stopped run:

```sh
RUN_ID=night-one npm run nightshift
```

For a scheduled multi-cycle shift, use `npm run watch`. It starts a fresh timestamped run each interval until `SHIFT_HOURS` elapses. Keep the process running and untouched for the full six-hour evidence window.

Completed stages are skipped on restart. A stage marked failed is retried. The checkpoint write is atomic. `npm run report -- <run-id>` renders the report from saved state.

## What the report tells you

The report lists completed and failed steps, raw inspection evidence, verification status, and explicit follow-up items. A successful scanner process is not proof of a passing quality gate; confirm the gate in SonarQube Cloud. A report is never generated from a fabricated six-hour run. The `watch` command can be configured for a longer run with `SHIFT_HOURS` and `SHIFT_INTERVAL_MINUTES`, but any qualifying unattended run needs real timestamps in `events.jsonl` and must be left untouched for at least six consecutive hours during the event.

## Tirion build prompt

Tirion is the intended coding agent for this project. To make its role auditable, open this repository in Tirion and use a prompt such as:

> Review the Nightshift Janitor architecture and code. Improve the Omega-to-Tirion overnight dependency maintenance workflow, preserving atomic restart checkpoints, readable timestamped logs, conservative changes, explicit verification, and the honest morning handover. Run `npm run check`. Do not commit, push, or claim a SonarQube gate passed unless you have evidence.

Record the actual Tirion session and SonarQube project link in your submission materials. This repository does not claim that Tirion or SonarQube has already run.

## Merge gate setup

1. Create a SonarQube Cloud project and add GitHub repository variables `SONAR_ORGANIZATION`, `SONAR_PROJECT_KEY` and secret `SONAR_TOKEN`.
2. Enable the included `SonarQube quality gate` workflow.
3. In GitHub branch protection or rulesets, require the `SonarQube quality gate` status check before merge and turn off bypass exceptions.
4. This app does not merge PRs automatically, even when the gate passes.

## Demo outline (under 3 minutes)

1. Show the scout → Tirion → reviewer flow and one scoped maintenance finding.
2. Start a shift with a stable `RUN_ID`, stop it during an in-progress step, restart it, and show that completed steps are reused from `checkpoint.json`.
3. Show local check output, SonarQube evidence if configured, `events.jsonl`, and the morning report.
4. Show the diff awaiting human review. Do not present a short demo as the required six-hour unattended run.

## Hackathon status

The linked Night Shift page lists the event as Dec 17–23, 2026. This project scaffold does not register a participant, connect a GitHub repository to SonarQube Cloud, submit a project, or create real run evidence. Those need the participant's accounts and the event submission portal.

## Other tools

Omega is the runtime and agent framework. Tirion is the intended coding and patch worker. The project itself uses Node.js and npm for orchestration and local checks.
