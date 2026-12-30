# Game Studio

Route: `/apps/game-studio` · Category: Apps · Live

Record reviewed: 2026-12-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- game-studio "what to change"`.

## What it does

Give it a reference — clips, pictures, a brief — and get a playable game with proof. **Projects**
(the default section) is that pipeline: REFERENCE → ANALYSIS → BLUEPRINT → ASSETS → CONSTRUCTION →
PLAYTEST → CAPTURE → COMPARE → IMPROVE, held to six gates that are computed from recorded evidence
only (no score without a run or a look). Jarvis chat (`game_studio` tool), Claude Code (`game_*`
connector tools) and the page itself all run the same operations, so a game has one project
whichever door it came in by. God's Army is the first project.

Every game in one place. **Catalog** is the browsable wall of 4,697 PS4 and PS5 titles — the list from the Overdrive catalog, searchable and filterable. Create is Game Creator: describe a game and Unreal Engine on your PC designs it, builds the gameplay, playtests it, takes screenshots from the player's eye and packages it, all in a gallery that updates live. Unfinished games is the shelf of games that play but are not done yet — Slippery Escape and Item Storm Arena today — each playable right there in the list, one tap from full screen, with a Finish it button that hands the rest of the work to Claude Code through your In Queue.

## Features

- **One chat look, First Light (Dec 30 2026)** — "New game or change" is the shared message box: pictures, Talk and Send.

- **Projects workspace** (`GameProjects.tsx`, `?section=projects&p=<id>&tab=<panel>`) — project list
  with gate bars; the live game in a frame (Magic UI Border Beam) with preview links (play, quick
  match, roster sheets, maps); the ten-stage pipeline strip and the next step; a panel rail naming
  every panel: Pipeline (six gates + requests), References (what was seen per clip), Blueprint
  (mechanics with their checks, controls, objectives), Characters, Environment, Animation, Assets
  (counts by status, filter, source + licence per row, stand-ins with what replaces them), Engine
  (choice, alternatives, budget against the latest real run), Playtests (checks, fps, draw calls,
  uploaded screenshots), Visual QA, Issues, Versions.
- **Faithful / Creative mode** switch per project.
- **New game or change** box with pictures — files a `request`; a game already here gets the request
  instead of a copy.
- **Regenerate this section** on design, visual, animation, technical and assets — files a request
  naming only that section.
- **Jarvis hands games here** — the chat tool `game_studio` (website lane too) creates or finds the
  project with the turn's pictures and opens it; App Builder is told games are not its job.
- **Playtests from the PC** — `node tools/game-qa/playtest.mjs --url <match> --record` plays the game
  in real Chrome (GPU), checks every mechanic, and saves the run with its screenshots on the project.
  It clicks the game's "Click to fight" veil and steers under pointer lock (or drag-to-look), and
  accepts a rig with 8-way clips (`walk_f`) as well as a plain `walk`. Use it for frame rates: the
  Claude browser pane throttles a hidden pane to ~2 fps, so fps read there mean nothing.
- **Every game is held to the house standard + jury** (owner, 2026-12-11) — `house-standard` on the
  lobby and HUD, a blind `jury` critic before and after, the playtest on every map, characters that
  follow the brief's theme, and third-person movement at the bar of a real shooter.
- **100-point release scorecard** (owner, 2026-12-12) — `src/lib/game-studio/scorecard.ts`: eight
  categories (gameplay 15, characters 15, environment 15, graphics 10, audio 10, UI 10, multiplayer
  15, performance 10) and critical tests (launch, move, turn all the way round, jump, fire, reload,
  damage, eliminations, match end, rigged, no missing assets, no walking through walls, fps floor
  50/30, no console errors, no stand-ins, nothing faked, and two-client sync for multiplayer).
  Release-ready = 90+ AND every critical test passing on its own evidence AND no category under 60%
  AND every score citing evidence. `testsFromRun` fills what a playtest proves; the rest stay
  "not tested". Recorded with op `record_scorecard` (connector `game_update` too); the Pipeline panel
  shows it under the gates; the Final gate fails until it is release-ready. Theme-free, so every
  shooter is held to it — the skill is `shooter-quality-standard`.
- **Playtest proves turning round** — a deliberate 360° mouse turn mid-run, checked as `turned`.
- **Catalog** (`?section=catalog`) — 4,697 PS4 and PS5 titles to browse: search by name, studio,
  publisher or title ID; narrow by platform, genre, download-size band, release year, region,
  feature, host, VR and flags (direct link, rated, has art, twin release); nine sorts; cover grid or
  dense table; a detail drawer per title with hero art, release, region, size, Metacritic, hosts and
  click-to-filter pills. The filters live in the page's own `#hash`, so a view can be linked.
  The catalog is a self-contained static page under `public/game-catalog/` (`index.html`,
  `styles.css`, `app.js`, `games.json` — 4,697 rows built from the Overdrive `catalog.js`), framed
  same origin by `src/components/game-studio/GameCatalog.tsx` with `?embed=1`, which makes the page
  drop its own wordmark and show a **Full screen** link in its toolbar instead. Deliberately not
  ported to React: the lazy renderer, facet tallies and cover-fallback chain already work, and
  `public/` ships as Workers Assets, so its 1.9 MB of data never enters the Worker script.
- **Unreal builds** (Game Creator) and **Unfinished games** stay as sections.

## Must keep working

- Gates only pass on recorded evidence: a run for Construction/Playable, a QA report that names the
  images it looked at for Visual. Nothing on the page invents a score.
- Jarvis, Claude Code and the page reach the same project for the same game (no duplicates).
- Screenshots on a run are uploaded with it; a capture left on the PC says so instead of breaking.
- A high scorecard total never hides a failing or untested critical test; a category score with no
  evidence counts as zero.
- Catalog paginates as you scroll — 120 rows at a time, past the first page. Proven in a real
  browser at 390 and 1440 px, standalone and framed.
- Catalog's path is spelled `/game-catalog/index.html`. Next serves `public/` by exact path and
  resolves no directory index, so the bare folder is a 404 in dev even though Workers Assets would
  resolve it live.
- A catalog frame that does not come up shows a panel with plain words, **Try again** and a link to
  the page, and the failure reaches the error log. The frame fires `load` for its own error page
  too, so `GameCatalog.tsx` checks the frame really contains the catalog before calling it ready.

## Requested, not built yet

- **Reverse Engineer Studio hand-off** — its analyses should land as reference analyses. Blocked: the
  studio (C:\dev\reverse-engineer-anything-studio, port 4780) has no account yet and its first
  sign-up becomes the owner, so the owner has to create it before anything can be wired and tested.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/game-studio` — owner's sign-in
- `src/app/api/game-studio/`
- `src/components/game-studio/`
- `src/lib/game-studio/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/game-studio` | owner's sign-in |
| GET | `/api/game-studio/media` | owner's sign-in |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/game-studio/server/store.ts`

### Keys & outside services

- _None._

### Tests

- `src/lib/game-studio/fromChat.test.ts`
- `src/lib/game-studio/game-studio.test.ts`
- `src/lib/game-studio/scorecard.test.ts`
- `src/lib/game-studio/workspace.test.ts`
<!-- code:end -->
