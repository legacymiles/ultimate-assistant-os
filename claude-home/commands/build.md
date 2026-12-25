---
description: Phase 5 - build the real application from the approved plan, data first, with parallel agents on disjoint files and a passing journey plus checkpoint per task.
argument-hint: "[optional: one task or area to build]"
---
Invoke the `app-pipeline` skill and read the Phase 5 section of `references/phases.md`.
Read `project.mjs status` and `IMPLEMENTATION_PLAN.md`. If the design/prototype gates are not approved, say which and ask whether to proceed anyway.
Run the waves: `backend-dev` (data, seed, access rules, API) while `test-engineer` writes journeys from USER_FLOWS.md; then `frontend-dev` and `integration-engineer` agents in parallel on disjoint files; then auth/roles and polish. After every agent, rerun its done-when journey yourself and `checkpoint.mjs save`. Scope: $ARGUMENTS
Record `app.url` and `app.start` with project.mjs. Finish by running /test logic.
