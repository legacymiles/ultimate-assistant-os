---
description: Final acceptance and shipping - audit against the spec, security gate, design gate, then deploy through the project's known path (only when the owner asked to ship) and re-audit the live URL.
argument-hint: "[optional: deploy target]"
---
Invoke the `app-pipeline` skill (Phase 8 in references/phases.md).
1. Run the `project-auditor` agent. NOT READY → report the blocking list and offer /repair; stop.
2. SHIP-READY → the design gate per house-standard (design check, Feature Legibility, jury ≥ 8.5) if not already run.
3. Deploy only through the project's known route (plugins app: its safe Cloudflare deploy recipe; client sites: their own repo/worker; otherwise ask). Target: $ARGUMENTS. Committing/pushing/deploying is outward-facing: running this command is the owner's request to ship, but confirm the target if it is ambiguous.
4. Re-run the click-audit against the live URL, fill "Deployment status" in ACCEPTANCE_REPORT.md, `project.mjs phase ship done`, final checkpoint, `log_activity`, `add_finding` on app-pipeline. Report: live URL, phone screenshot, the evidence line.
