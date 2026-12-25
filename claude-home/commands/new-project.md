---
description: Start a complete app or website from one sentence - runs the app-pipeline company end to end (discover, architecture, design, prototype, build, test, repair, ship), stopping only at the owner gates.
argument-hint: "<one sentence describing the app or website>"
---
Invoke the `app-pipeline` skill and read `references/phases.md` in it. Then act as the project lead for this idea:

> $ARGUMENTS

1. Phase 0: choose the home (global CLAUDE.md "Where new things go"), run `node ~/.claude/tools/dev-team/project.mjs init <root> --name "<Name>"`, state the depth and the look stack line.
2. Phase 1 with the `product-discovery` agent, then show the feature picks and the flow map from Phase 2 (`product-architect`) together, and END THE TURN for the owner's picks.
3. On later turns continue phase by phase (design → prototype need the owner's yes; build → test → repair → ship run straight through), using `/continue` logic: always read STATE.json first.
If $ARGUMENTS is empty, ask for the one sentence.
