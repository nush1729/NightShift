# Night Shift submission draft

The official WeMakeDevs channel announced that late submissions are open. The published deadline was Wednesday, Dec 23, 2026 at 11:59 PM IST. Confirm that the live form accepts this entry and ask WeMakeDevs whether late submissions are eligible for judging or prizes before making any such claim.

## Project details

**Project title**  
Nightshift Janitor — Risk-Aware Overnight Tech Debt Crew

**GitHub repository**  
https://github.com/nush1729/NightShift

**SonarQube Cloud project**  
https://sonarcloud.io/summary/overall?id=nush1729_NightShift&branch=main

Live status: the latest main SonarQube Cloud analysis passed with 88.2% coverage on new code. GitHub Actions also passed, and the active `main` ruleset requires the `SonarQube quality gate` status on pull requests.

**Demo video**  
Stable project placeholder: https://github.com/nush1729/NightShift/blob/main/DEMO.md . Replace the contents of `DEMO.md` with the final public/unlisted YouTube or Loom URL (3 minutes max) once recorded. This placeholder is not itself a demo video and should not be submitted as video evidence.

**Run log**  
Stable project placeholder: https://github.com/nush1729/NightShift/blob/main/runs/README.md . Replace this with a direct link to a genuine timestamped log under `runs/` after a qualifying run. The placeholder is not evidence of six hours of autonomous work.

## What chore do your agents take care of, and how do they work?

Nightshift Janitor triages routine dependency and code-quality debt in a repository. Omega's Scout inspects `npm outdated`, `npm audit`, and repository state, then applies a deterministic risk budget so only small, low-risk candidates reach Tirion. Tirion is the implementation worker. Omega's Reviewer compares recorded findings and actual verification output, then writes a morning handover with completed work, held items, failures, and follow-up. Atomic checkpoints and timestamped run events are designed to let a restarted process resume completed stages without claiming that interrupted work finished. SonarQube is the independent quality gate; a change is not merge-eligible unless the gate actually passes, and a human owns the merge.

Current implementation status: Omega is signed in through the Claude Pro subscription path, and Tirion is configured with ChatGPT subscription sign-in. Omega's Claude Code worker hardened the resumable workflow. Tirion has implemented the static morning-report dashboard on a feature branch. Fixture tests cover interruption recovery, but no six-hour unattended run or recorded crash-recovery demo is claimed.

## How far did you take Tirion, Omega and SonarQube?

Omega CLI and its Claude Code Pro worker are installed and authenticated; Scout and Reviewer use Omega's `code-worker --provider claude-code` path. Tirion is installed, configured for ChatGPT subscription sign-in, and used to implement the report dashboard. Fourteen fixture tests pass with 95.7% line coverage locally. SonarQube Cloud and the required GitHub Actions gate passed on `main`. No six-hour unattended run or recorded pull-the-plug demo is claimed.

## Feedback draft

Edit these answers to reflect your own experience before submitting.

**Tirion — what worked, broke, and is missing**  
Tirion used the ChatGPT subscription profile to implement a static, offline morning-report dashboard and supporting tests. The handoff kept it on a feature branch until the checks could be reviewed. I have not run a full overnight maintenance shift yet, so that behavior still needs a real run. Clearer setup guidance for subscription authentication and plan usage limits would help.

**Omega — what worked, broke, and is missing**  
Omega's Claude Code worker path let Scout and Reviewer use the authenticated Claude Pro CLI, and it handled runtime hardening in an isolated branch. Fixture tests cover interruption recovery; unattended reliability still needs a real run. Clearer examples for combining CLI workers with the JavaScript SDK would help.

## Before submitting

- [ ] Confirm late-entry eligibility with WeMakeDevs; the public form being open does not settle judging or prize eligibility.
- [x] Configure Tirion's ChatGPT subscription login.
- [x] Produce a passing Sonar quality gate on `main` and require it in a GitHub ruleset.
- [ ] Complete a genuine unattended run only if the organizers confirm it can count; record the actual event timestamps and logs.
- [ ] Record a demo of at most three minutes and upload it to YouTube or Loom.
- [ ] Review the required feedback answers so they describe your experience accurately.
