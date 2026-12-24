# Controlled maintenance target

This example is the post-change state of a real isolated Tirion run on 24 December 2026. The original target deliberately pinned `picocolors` to 1.0.0; Tirion updated the manifest and lockfile to 1.1.1. The patch and timestamped events are in [the evidence folder](../../runs/evidence-controlled-20261224/).

Run `npm ci --ignore-scripts` and `npm test` in this directory. CI also analyzes its source with SonarQube Cloud as part of the Nightshift project. The original local run had Sonar disabled, so its receipt does not claim a passing gate.

For an isolated recovery exercise, run `python3 scripts/recovery-demo.py` from the project root with Node, npm, Omega and Tirion on PATH. It creates a disposable local repository, interrupts the real Tirion stage, then resumes the same checkpoint. Logs and the target are retained for inspection.
