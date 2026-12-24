# Cross-assistant handoff

This is the shared handoff for GPT/Codex and Claude Pro. Both assistants work in the same repository. Read this file before taking over; update it at the end of a substantial session.

## Product direction

- **Track:** Tech debt night crew.
- **Product:** Nightshift Janitor, a free-first maintenance control plane for safe overnight fixes.
- **USP:** Bounded autonomy plus an evidence ledger. Every change has an issue, policy decision, Tirion-produced diff, checks, Sonar gate result, and recovery trail.
- **Merge rule:** No merge unless SonarQube passes and the human reviews. The app never auto-merges.
- **Free-first rule:** No new metered API/services. Default to local models where capable; disclose exact model, license, and data path. Existing Claude/GPT plans are optional and never silently used.

## Current state

- Tirion CLI/Desktop installed locally (v0.7.0.1003). `tirion doctor` reports OpenAI is not configured yet.
- Omega CLI installed (1.9.0); project packages `@future-agi/omega-core`, `omega-sdk`, and `omega-memory` 1.9.0 installed.
- Ollama installed and serving on loopback; `qwen2.5-coder:1.5b` (Apache-2.0, 986 MB) downloaded. Omega `runAgent` local smoke call returned `OK` (local model returned the short form of the requested string).
- Tirion offline/local connectivity check passed at `http://localhost:11434/api` with a 16k context. A read-only review took 51s and returned irrelevant content. Do not use this 1.5B model for code edits; it is only a plumbing demonstration. Use the user's existing GPT Plus/Claude Pro subscription when authenticated, or choose a better local model only if available RAM supports it.
- Homebrew Node 22.23.2 is available at `/opt/homebrew/opt/node@22/bin`; `.nvmrc` requests it. The shell default may still select another Node version.
- Tirion's ChatGPT subscription sign-in was started, then canceled before provider/model settings were saved. No credential was stored. For subscription-backed work, the owner can run `tirion auth login --setup`, choose ChatGPT sign-in, and personally review the OAuth consent step.
- No paid key or subscription credential was added. `.env` is configured for the free local model, and the npm scripts load it.
- No Git repo, GitHub remote, Sonar project, secret, required branch rule, public release, or 6-hour evidence run exists yet.
- The hackathon closed Dec 23, 2026; this is now a personal project.

## Implemented files

- `src/workflow.mjs`: Omega scout/reviewer handoffs, npm audit/outdated inspection, Tirion prompt, check execution, checkpoints.
- `src/policy.mjs`: deterministic risk cards and candidate caps.
- `src/state.mjs`: atomic JSON checkpoints and resumable stages.
- `src/report.mjs`: evidence-based morning report with risk summary.
- `.github/workflows/quality-gate.yml`: GitHub check that runs local check and waits for SonarQube gate.
- `README.md`, `ARCHITECTURE.md`, `PRODUCT_RESEARCH.md`, `DECISIONS.md`, this handoff, and `AGENTS.md`.

## Checks completed

- `npm install` succeeded; npm audit reported 0 vulnerabilities for the project dependencies.
- `npm run check` and direct `node --check` passed with Node 22.23.2.
- `omega --version` → 1.9.0; `tirion --version` → 0.7.0.1003.
- No full shift was run because Tirion's local model is not reliable for code work, and this workspace is not yet a Git repository.

## Next work, in order

1. Finish free model strategy: inspect hardware and exact licenses; optionally install Ollama and a small permissively licensed local coder model. Do not use the Qwen 3B size without reading its different license. Document quality limitations at 8 GB RAM.
2. Add worktree isolation and patch receipt (`change-receipt.json`) with a clear schema.
3. Implement fail-closed local Sonar gate polling, or explicitly mark local run “not merge eligible” when project setup is missing.
4. Add one sample fixture run using deterministic fake inspection input only; clearly label it as a fixture, not real evidence.
5. Use Tirion to review and edit the project after its owner completes subscription sign-in or local model setup.
6. Ask the owner for GitHub/Sonar account steps only when ready; require GitHub branch protection to require `SonarQube quality gate`.
7. Run the real workflow against a disposable sample repo before any personal repository.

## Suggested prompts

### Claude review

“Read AGENTS.md, HANDOFF.md, DECISIONS.md, and PRODUCT_RESEARCH.md. Review the current implementation against the safety invariants. Identify concrete bugs or mismatches, prioritize them, and implement the highest-priority local changes. Keep all agent edits routed through Tirion in runtime workflow, keep the Sonar gate fail-closed, and do not add paid services. Update HANDOFF.md with checks and remaining blockers.”

### GPT/Codex continuation

“Read AGENTS.md and HANDOFF.md first. Continue the next unfinished item. Keep the same free-first and human-merge-only rules. Avoid redoing work recorded as complete. Update the handoff when done.”
