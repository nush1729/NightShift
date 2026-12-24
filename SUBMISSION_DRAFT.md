# Night Shift submission draft

The official WeMakeDevs channel announced that late submissions are open. The published deadline was Wednesday, Dec 23, 2026 at 11:59 PM IST. Confirm that the live form accepts this entry and ask WeMakeDevs whether late submissions are eligible for judging or prizes before making any such claim.

## Project details

**Project title**  
Nightshift Janitor — Risk-Aware Overnight Tech Debt Crew

**GitHub repository**  
https://github.com/nush1729/NightShift

**SonarQube Cloud project**  
https://sonarcloud.io/summary/overall?id=nush1729_NightShift&branch=main

Current observed state: Sonar imported and analyzed `main`, but the dashboard says **Quality gate: Not computed**. Do not describe this as passing until a real computed pass is visible.

**Demo video**  
Not recorded yet. Required asset: public or unlisted YouTube/Loom video, no longer than three minutes, showing Tirion building the project, agents running, and crash recovery.

**Run log**  
No qualifying six-hour run log exists yet. Do not link `runs/.gitkeep` or fabricate timestamps. A genuine qualifying run must have happened during the event window; confirm late-submission rules with the organizers.

## What chore do your agents take care of, and how do they work?

Nightshift Janitor triages routine dependency and code-quality debt in a repository. Omega's Scout inspects `npm outdated`, `npm audit`, and repository state, then applies a deterministic risk budget so only small, low-risk candidates reach Tirion. Tirion is the implementation worker. Omega's Reviewer compares recorded findings and actual verification output, then writes a morning handover with completed work, held items, failures, and follow-up. Atomic checkpoints and timestamped run events are designed to let a restarted process resume completed stages without claiming that interrupted work finished. SonarQube is the independent quality gate; a change is not merge-eligible unless the gate actually passes, and a human owns the merge.

Current implementation status: source and docs are in progress. Omega is signed in through the Claude Pro subscription path. Tirion's ChatGPT plan sign-in is not yet confirmed. Sonar is connected, but its gate is not computed. No unattended run or crash-recovery demonstration is claimed.

## How far did you take Tirion, Omega and SonarQube?

Omega CLI and its Claude Code Pro worker are installed and authenticated; the source uses Omega's `code-worker --provider claude-code` path for the Scout and Reviewer. Tirion is installed and updated, and the project routes code implementation through its CLI, but ChatGPT plan authentication and an actual Tirion edit are still pending. SonarQube Cloud has imported the public repository and analyzed `main`; the quality gate is not computed yet. The GitHub Actions Sonar token and required branch rule still need setup. This is a truthful status update, not a claim that the qualification checklist is complete.

## Feedback draft

Edit these answers to reflect your own experience before submitting.

**Tirion — what worked, broke, and is missing**  
The CLI gives the project a clear coding-worker handoff and can use a ChatGPT subscription sign-in rather than an API key. I have not completed that sign-in or run an end-to-end Tirion edit yet, so I cannot assess its coding quality in this project. The setup would benefit from clearer guidance on subscription authentication and the distinction between a subscription allowance and API billing.

**Omega — what worked, broke, and is missing**  
Omega's Claude Code worker path gives a subscription-backed route for agent work without adding an Anthropic API key, and its CLI exposes the delegation needed for this project. The project still needs an end-to-end run to verify recovery and provider behavior. Clearer examples for combining the CLI worker with the JavaScript SDK and for distinguishing provider login state would help.

## Before submitting

- [ ] Confirm late-entry eligibility with WeMakeDevs; the public form being open does not settle judging or prize eligibility.
- [ ] Complete and verify Tirion's ChatGPT subscription login.
- [ ] Produce a real passing Sonar quality gate on `main`; configure the GitHub secret and required check.
- [ ] Complete a genuine unattended run only if the organizers confirm it can count; record the actual event timestamps and logs.
- [ ] Record a demo of at most three minutes and upload it to YouTube or Loom.
- [ ] Review the required feedback answers so they describe your experience accurately.
