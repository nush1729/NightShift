# NightShift Janitor

Risk-aware overnight software maintenance with Omega, Tirion and SonarQube.

[![NightShift Janitor demo thumbnail](docs/demo/thumbnail.png)](https://youtu.be/r5ByNUCyYgg?si=LiqSEUV3uxtjYovB)

[Watch the demo on YouTube](https://youtu.be/r5ByNUCyYgg?si=LiqSEUV3uxtjYovB) · [Live dashboard](https://nush1729.github.io/NightShift/) · [Morning report](https://nush1729.github.io/NightShift/morning-report.html)

## Features

- **Risk-based triage** — prioritizes dependency and audit findings, holding higher-risk work for human review.
- **Agent handoffs** — Omega coordinates the Scout and Reviewer, with Tirion handling scoped code edits.
- **Crash recovery** — atomic checkpoints preserve completed stages and resume unfinished work.
- **Quality verification** — records the patch, local checks and SonarQube gate separately. Missing or failed gates block merge eligibility.
- **Morning console** — browse reports, risk decisions, handoffs, watch sessions and recovery history.
- **Audit trail** — timestamped events and change receipts explain what ran, what failed and what needs attention.

## Architecture

```mermaid
flowchart TD
    A[Repository inspection] --> B[Omega Scout]
    B --> C{Risk policy}
    C -->|Hold| H[Human review queue]
    C -->|Approved| D[Tirion code edit]
    D --> E[Local checks and patch]
    E --> F[SonarQube gate]
    E --> G[Omega Reviewer]
    F --> G
    G --> I[Morning report and receipt]
    H --> I
    I --> J{Passing evidence?}
    J -->|Yes| K[Eligible for human review]
    J -->|No| L[Hold]
    I -. Checkpoint and events .-> M[Durable local storage]
    M -. Resume .-> B
```

The crew never merges or deploys. Local Sonar scanning is optional and a disabled gate cannot make a change merge eligible. GitHub Actions independently waits for the repository's SonarQube Cloud gate.

## Run locally

Requires Node.js 22.18+, Git, Omega and Tirion. For the subscription route, sign in to Claude Code for Omega and ChatGPT for Tirion.

```sh
npm ci
claude auth login
omega login --reuse
tirion auth login openai-codex
npm run check
npm test
npm run nightshift
```

Set `WORKSPACE` to an authorized Git repository in a local `.env` file if needed. The worker can edit that repository. Keep credentials out of Git.

```sh
RUN_ID=night-one npm run nightshift  # resume the same shift
npm run watch                       # scheduled maintenance cycles
npm run serve                       # console at http://127.0.0.1:8766/
```

## Recorded evidence

The curated watch log and morning report are in `runs/evidence-watch-auto-1798112177440/`. The watch sampled process presence for 6h 5m across 12 completed cycles. Tirion ran twice and was skipped ten times. Local Sonar was disabled, and the repository CI gate is separate evidence.

The narrated 2:54 demo is included in `docs/demo/nightshift-demo.mp4`.
