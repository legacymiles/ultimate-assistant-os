---
description: Phase 7 - diagnose and fix failing journeys, click-audit fails or a reported bug at the root cause, rerun the failed test, then the full suite; three rounds max.
argument-hint: "[optional: the bug in plain words]"
---
Invoke the `app-pipeline` skill and `superpowers:systematic-debugging`.
Gather the failures: `test-results/journeys/journeys.json`, `test-results/click-audit/click-audit.json`, plus the owner's report: $ARGUMENTS (in the plugins app also call the `site_errors` connector tool first).
Run the `debugger` agent (parallel debuggers only for failure groups that touch different files). After each round rerun the FULL suite yourself (journeys + click-audit). Never weaken or skip a test. After three rounds on the same failure, stop and give the owner 2-3 options.
