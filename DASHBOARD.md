# NightShift dashboard

- [Live dashboard](https://nush1729.github.io/NightShift/)
- [Live morning report](https://nush1729.github.io/NightShift/morning-report.html)
- [Timestamped run log](https://nush1729.github.io/NightShift/data/public-run-log.jsonl)

[![NightShift dashboard](docs/dashboard/index.png)](https://nush1729.github.io/NightShift/)

[![Morning report](docs/dashboard/morning-report.png)](https://nush1729.github.io/NightShift/morning-report.html)

The site is a read-only snapshot of the curated overnight evidence. It includes the illustrated recap, verification ledger, controlled patch and recovery timeline. It does not expose local checkpoints or run agents.

Build locally with `node site/build.mjs` and open `_site/index.html`. GitHub Actions publishes the generated site on updates to `main`.
