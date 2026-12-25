---
description: Phase 4 - wire the approved screens into a clickable prototype with real links, working forms and sample data, and prove 0 dead controls with click-audit.
argument-hint: "[optional notes]"
---
Invoke the `app-pipeline` skill. Phase 3 should be approved (if not, say so).
Run the `prototype-builder` agent with the standard brief. Notes: $ARGUMENTS
Then confirm yourself: serve `design/screens` over HTTP, rerun `node ~/.claude/tools/dev-team/click-audit.mjs <url>/<entry>.html --sitemap <docs>/sitemap.json --all --out test-results/proto-audit` and open the prototype in the browser pane. Report the URL, the walkable flows and the audit line, and ask the owner to try it and approve.
