---
description: Phase 3 - design system first, then every screen at phone and desktop on a review board. "/design <screen-id>: <change>" edits that one screen only.
argument-hint: "[<screen-id>: <change>]"
---
Invoke the `app-pipeline` skill and follow house-standard + design-intelligence (state the look stack line).
- If "$ARGUMENTS" starts with a screen id and a colon, this is the one-screen edit contract: give the `ui-ux-designer` agent ONLY `design/screens/<id>.html` to change, as described in its file, then rebuild the board and show that screen at both widths.
- Otherwise run the full Phase 3 with the `ui-ux-designer` agent (parallel agents on disjoint screen lists for big apps, after the design system exists). Then `board.mjs`, `flowmap.mjs --screens`, serve `design/` over HTTP, screenshot the board, look at every phone frame, and ask the owner to approve or name screen changes. Notes: $ARGUMENTS

**Both boards reach the owner, every time.** The style board first (three coded directions);
once they pick, every user page in that style on one board. `SendUserFile design/board.html` or
publish it - leaving it on disk is why they had never seen a mockup (2026-12-24). Then record it
with `board.mjs design --shown "..."`; `board.mjs design --check` must pass.
