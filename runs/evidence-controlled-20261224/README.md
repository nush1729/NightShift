# Controlled Tirion run

The timestamped events and patch were copied from a real Nightshift run against an isolated Git repository on 24 December 2026. The baseline intentionally pinned `picocolors` to 1.0.0. Omega selected the low risk update; Tirion changed the manifest and lockfile to 1.1.1; the target's test passed. The post-change target is in `examples/controlled-target`.

The local run had Sonar disabled and was not merge eligible. The project CI separately analyzes the example and project source with SonarQube Cloud; consult the corresponding pull request and main branch gate for results. This short controlled run is not six-hour evidence.
