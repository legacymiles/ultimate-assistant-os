---
description: Phase 1 - turn an idea (or a change request) into PROJECT_SPEC.md with the feature ledger, depth, stack and named quality bar, then show feature picks.
argument-hint: "<idea or change request>"
---
Invoke the `app-pipeline` skill. Find the project with `node ~/.claude/tools/dev-team/project.mjs status` (if none exists and this is a new idea, run `project.mjs init` first as in /new-project).
Run the `product-discovery` agent with the standard brief from `references/phases.md` and the owner's words verbatim:

> $ARGUMENTS

For an existing project this is a delta: new or changed F-rows only, nothing silently removed. Show the ledger and the feature picks (propose_features), then end the turn and wait for the owner's choices.
