# Nightshift Janitor

An overnight maintenance crew for dependency and code quality drift. Omega coordinates a scout and reviewer, saves each completed handoff to disk, and hands every proposed code change to Tirion. SonarQube's quality gate must pass before a pull request is eligible to merge. The crew never merges or deploys: a human reviews the evidence and approves the pull request.

## Why this project

Dependency drift and security advisories return every week, and unattended dependency bots often make broad upgrades without a useful handover. Nightshift Janitor prioritizes the Night Shift judging rubric: named agent roles, durable checkpoints, explicit Tirion work, local verification, optional SonarQube scanning, a timestamped audit log, and a candid morning report.

## Requirements

- Node.js **22.18 or later** (Omega requirement)
- Tirion CLI installed and authenticated with your chosen model
- Omega CLI authenticated to Claude Code with your Claude plan
- Tirion authenticated to the ChatGPT plan
- A Git repository as the target workspace, with npm scripts for useful checks
- Optional: SonarQube Cloud project and `sonar-scanner`

## Setup

```sh
export PATH="/opt/homebrew/opt/node@22/bin:/Users/anushkanair/.local/bin:$PATH" # installed paths on this Mac
node --version # 22.18 or later
npm install
cp .env.example .env # then replace /Users/your-name with your account path
```

The `npm` commands load `.env`. This project routes Omega's read-only Scout and Reviewer calls through `omega code-worker chat --provider claude-code`, which uses your existing Claude Code subscription sign-in. Tirion is the separate implementation worker and uses your ChatGPT subscription sign-in. Neither app receives a paid API key. Plan limits still apply. The tested 1.5B local model produced irrelevant review text, so Ollama is not the recommended reasoning path.

Authenticate the two subscription-backed tools:

```sh
claude auth login             # sign in with the Claude plan
omega login --reuse           # Omega reuses Claude Code's local sign-in
omega auth status             # confirm the local Claude provider state
tirion auth login --setup   # choose OpenAI → ChatGPT sign-in, then GPT-6.3 Astra
tirion auth status            # confirm Tirion saved the ChatGPT profile
```

Review each service's sign-in prompt and plan limits. Do not create an Anthropic or OpenAI API key for this setup.

The current workspace is this project itself. To scan another repository, set `WORKSPACE=/absolute/path/to/repo`. The target must be one you are authorized to modify. The worker does not create a branch or save a commit; inspect `git diff` before accepting its changes.

## Run

```sh
npm run check
npm test
npm run coverage
npm run nightshift
```

Each invocation performs one shift: inspect `npm outdated`, `npm audit`, and Git status; ask the Omega Night Scout (Claude plan via Omega) to triage evidence; hand findings to Tirion (ChatGPT plan) for implementation; run the target's `test` script (or `check` script if no test script exists); and ask the Omega Night Reviewer to write a candid handover. `npm run coverage` produces the LCOV report consumed by SonarQube Cloud. Local SonarScanner is optional and runs only when `SONAR_ENABLED=true`.

Every code change goes through Tirion. A failed local check or SonarQube gate blocks the run from being marked verified. The included GitHub Actions workflow waits for the SonarQube Cloud gate. The repository's active `Protect main with SonarQube` ruleset requires a PR and this status check, with no bypass list.

### USP: risk budget and evidence ledger

Each finding becomes a risk scored decision card. By default, only low risk items (score 16 or lower) reach Tirion, with at most three candidates per run. Major upgrades and higher severity security findings stay in a human review queue. The morning report shows exposure, proposed candidates, held items, raw evidence, and the checks that actually ran. This gives teams a visible limit on autonomous blast radius while still reducing routine toil.

Run identifier, checkpoint, event log, and report are saved under `runs/<run-id>/`. Re-run with the same `RUN_ID` to resume a stopped run:

```sh
RUN_ID=night-one npm run nightshift
```

For a scheduled multi-cycle shift, use `npm run watch`. It starts a fresh timestamped run each interval until `SHIFT_HOURS` elapses. Keep the process running and untouched for the full six-hour evidence window.

Completed stages are skipped on restart. A stage marked failed is retried. The checkpoint write is atomic.

Open `runs/<run-id>/morning-report.html` directly in a browser after a completed or failed run. The dashboard works offline, with no JavaScript or external assets. Expand the evidence sections for command output and tree IDs. `morning-report.md` remains alongside it with the raw findings.

Open `runs/index.html` for the shift console, an archive of saved reports. The index is refreshed after each run. Use `npm run console` to rebuild it from saved reports. Each report includes an agent handoff map, risk distribution, verification details and recovery history.

For a local view that refreshes every 20 seconds, run `npm run serve` and open `http://127.0.0.1:8766/`. It shows saved checkpoints and links to available reports. An open checkpoint does not prove that its worker is still running. The server binds to loopback and serves only the console and report pages.

Watch sessions save their start, planned end and cycle counts in `runs/watch-*/watch-status.json`. The console checks process presence and shows elapsed time; it cannot prove successful work from a PID alone. For an independent local heartbeat, run `python3 scripts/observe-watch.py runs/watch-<id>/watch-status.json`.

For a watch launched with its output redirected to `console.log` in that directory, run `node scripts/export-watch-evidence.mjs watch-<id>` after it stops. The exporter requires six hours of sampled process presence, removes raw output and writes a public log and summary. Review the cycle receipts for gate results before publishing.

To finalize automatically, start `node scripts/finalize-watch.mjs watch-<id>` alongside the observer. It waits for the observer to record the stopped process, then writes `finalization.json` and exports evidence only if the checks pass. A timeout or incomplete run is recorded locally. Review the exported files before publishing.

On macOS, the optional user LaunchAgent supervises a running watch and writes `runs/supervisor-nightshift/events.jsonl` and `supervisor-status.json`. It starts a new six hour window after a heartbeat gap or unexpected stop, once any active cycle finishes. It stops after three consecutive watches fail to complete a cycle or after a completed evidence export. Sleep and shutdown interrupt execution, so keep the lid open and the Mac powered. Install it from the repository with `python3 scripts/install-supervisor.py --watch-id watch-<id> --workspace /absolute/path/to/target --node /absolute/path/to/node`. Remove it with `python3 scripts/install-supervisor.py --uninstall`.

Add `--publish-repository owner/repo` when installing to create a pull request after a valid export. The publisher checks the repository against `origin`, rebuilds the log from allowed fields and retries temporary failures. It uses the existing GitHub Git credential and leaves the pull request for the quality gate and review. The pull request includes a timestamped log, an observed-time summary and a morning report with check outcomes and items needing attention. Raw checkpoints and worker output stay local.

See the [live console snapshot](runs/evidence-controlled-20261224/live-watch.jpg) and [evidence replay](runs/evidence-controlled-20261224/nightshift-evidence-replay.mp4). The replay uses saved screenshots and actual event logs; a live Tirion interface recording is still needed for the hackathon demo.

`npm run report -- <run-id>` rebuilds both files and prints Markdown from `checkpoint.json` and `change-receipt.json`. It does not restart workers, rerun checks or inspect the current workspace. Eligibility describes the saved snapshot; a missing or inconsistent receipt blocks eligibility. Review the current diff before approving anything. Reports can contain private paths and command output; review them before sharing screenshots or files.

## What the report tells you

The report lists completed and failed steps, raw inspection evidence, verification status, and explicit follow-up items. A successful scanner process is not proof of a passing quality gate; confirm the gate in SonarQube Cloud. A report is never generated from a fabricated six-hour run. The `watch` command can be configured for a longer run with `SHIFT_HOURS` and `SHIFT_INTERVAL_MINUTES`, but any qualifying unattended run needs real timestamps in `events.jsonl` and must be left untouched for at least six consecutive hours during the event.

## Tirion build prompt

Tirion is the intended coding agent for this project. To make its role auditable, open this repository in Tirion and use a prompt such as:

> Review the Nightshift Janitor architecture and code. Improve the Omega-to-Tirion overnight dependency maintenance workflow, preserving atomic restart checkpoints, readable timestamped logs, conservative changes, explicit verification, and the honest morning handover. Run `npm run check`. Do not commit, push, or claim a SonarQube gate passed unless you have evidence.

Record the actual Tirion session and SonarQube project link in your submission materials. Tirion has implemented the report dashboard. Fixture tests and a passing main quality gate are not evidence of a six-hour unattended run.

## Merge gate setup

1. The public project is connected to SonarQube Cloud as `nush1729_NightShift` under organization `nush1729`.
2. Add the Sonar project token as the GitHub Actions secret `SONAR_TOKEN`. Keep it out of `.env`, commits, chat, and logs. The checked-in `.env.example` already has the public organization and project key.
3. SonarQube Cloud uses CI-based analysis; Automatic Analysis is disabled to avoid duplicate-analysis failures. The latest main workflow passed, and Sonar reported a passing gate with 88.2% new-code coverage.
4. The active `Protect main with SonarQube` ruleset targets `main`, requires pull requests and the `SonarQube quality gate` status, requires an up-to-date branch, and has no bypass list.
5. This app does not merge PRs automatically, even when the gate passes.

## Demo outline (under 3 minutes)

1. Show the scout → Tirion → reviewer flow and one scoped maintenance finding.
2. Start a shift with a stable `RUN_ID`, stop it during an in-progress step, restart it, and show that completed steps are reused from `checkpoint.json`.
3. Show local check output, SonarQube evidence if configured, `events.jsonl`, and the morning report.
4. Show the diff awaiting human review. Do not present a short demo as the required six-hour unattended run.

## Hackathon status

The published hackathon deadline was Dec 23, 2026. WeMakeDevs later announced late submissions are open, but judging and prize eligibility for late entries have not been confirmed. This is a personal project in progress. Omega is signed in with Claude Pro and Tirion with ChatGPT Plus. The latest main SonarQube quality gate passed with 88.2% coverage on new code. The active GitHub ruleset requires the Sonar check for pull requests into `main`. No real six-hour unattended run, demo video, or hackathon crash-recovery recording exists yet.

## Other tools

Omega is the runtime and agent framework. Tirion is the intended coding and patch worker. The project itself uses Node.js and npm for orchestration and local checks.
