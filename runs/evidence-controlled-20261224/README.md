# Controlled Tirion run

The timestamped events and patch were copied from a real Nightshift run against an isolated Git repository on 24 December 2026. The baseline intentionally pinned `picocolors` to 1.0.0. Omega selected the low risk update; Tirion changed the manifest and lockfile to 1.1.1; the target's test passed. The post-change target is in `examples/controlled-target`.

The local run had Sonar disabled and was not merge eligible. The project CI separately analyzes the example and project source with SonarQube Cloud; consult the corresponding pull request and main branch gate for results. This short controlled run is not six-hour evidence.

The recovery exercise killed a real process during its Tirion stage and resumed the same checkpoint. The resumed run completed with two changed files and passing local tests. Its local Sonar gate was disabled. The two recovery JSONL files contain the recorded process and workflow events with local paths removed.

The screenshots and silent evidence replay show the report UI, actual patch and recovery timestamps. The replay is assembled from saved evidence; it is not a live recording of Tirion's interface. To regenerate it on macOS, install Pillow and ffmpeg and run `python3 scripts/render-demo.py`.

The 88-second `nightshift-handover-replay.mp4` also includes the completed overnight watch and its morning report. It is a labelled evidence replay. The public watch artifacts are in `runs/evidence-watch-auto-1798112177440`.

The Sonar CI job checks that the recorded patch reverses cleanly against the scanned target, then uploads a gate attestation with the analysis ID, checked out revision, patch hash and hashes of the controlled target files. This is a separate project scan; it does not retroactively turn the local run's disabled gate into a pass.
