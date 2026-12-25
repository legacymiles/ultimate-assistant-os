---
description: Phase 8 check - independent audit of the running app against the approved spec: requirements matrix (VERIFIED/FAILING/UNTESTED), the 15 non-negotiables, security and design gates.
argument-hint: "[optional focus]"
---
Invoke the `app-pipeline` skill. Run the `project-auditor` agent with the standard brief (it reruns journeys and click-audit fresh, runs `acceptance.mjs`, checks the ledger history for silently dropped requirements, and runs the security gate). Focus: $ARGUMENTS
Report the verdict, the matrix counts, and the ranked blocking list with which agent fixes each. Do not fix anything in this command.
