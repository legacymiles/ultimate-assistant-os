---
description: Phase 6 - test the RUNNING app in a real browser at phone and desktop: every journey plus the click-audit, with screenshots and a report.
argument-hint: "[optional: journey name filter or URL]"
---
Invoke the `app-pipeline` skill. Read `project.mjs status` for `app.url` / `app.start`; start the app if it is not answering (never two dev servers on one .next).
Run the `test-engineer` agent (it writes missing journeys first, covering every F-id in the ledger). Filter/URL: $ARGUMENTS
Then read `test-results/journeys/journeys.md` and `test-results/click-audit/click-audit.md` yourself and open 2-3 phone screenshots. Report pass/fail with evidence. Any failure → offer /repair (or run it straight away when this was part of /build or /new-project).
