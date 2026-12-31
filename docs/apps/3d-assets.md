# 3D Assets

Route: `/apps/3d-assets` · Category: Image · Live

Record reviewed: 2026-12-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- 3d-assets "what to change"`.
> **How a machine is actually built — the goal, the six steps, every prompt, the checks and the
> model lock — is `tools/3d-builds/RUNBOOK.md`.** Read it before changing any build step.

## What it does

Every 3D build in one place. New machines arrive three at a time as concepts drawn free with gflow, or from a photo you drop or send the chief engineer (the Jarvis chat on the table). Build it starts it on your PC, which carries it all the way by itself: five views (plain, side, front, top, exploded), a parts list with sizes in millimetres, a CAD build, a Three.js model and a looping 720p film. The parts, CAD and Three.js steps run only on Opus 5.6. The newest is taped down as a blueprint you pull apart with a steel ruler; hold any print for a marking menu; every machine has a blueprint page with its parts table and a copy-paste embed and GLB for your websites and games. Nothing paid: pictures on gflow/Flux, films on WanGP.

## Features

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The chief's chat is the shared pane, with its buttons on one row in the narrow column.
- **The whole line runs by itself** (owner, 2026-12-27: "make sure this is a complete working workflow users can create from the 3d assests app"). Build it, a dropped photo or a machine described to the chief starts a build; `tools/3d-builds/worker.mjs` on the PC does concept → views → parts → CAD → Three.js → film → done and reports every step. It starts at sign-in (`--install`), does one machine at a time, never repeats a finished step, and picks up where it stopped after a restart.
- **Opus 5.6 only** for parts, CAD and Three.js (owner, 2026-12-27: "only done using opus 5.6 until furthur notice"). `tools/3d-builds/opus.mjs`: no fallback, no subagents, no API key; if any other model answers, the step stops and its work is not used. To change it: `BUILD_MODEL` there and in `engine.ts`.
- **The looping film** (owner: "h3 auto create the looping video after th 3js is done … at the 700 resolution"): MiniMax H3 on the owner's GPU, 1280 × 720, 2.5 to 5 s, looped between the two moments where the machine looks and moves alike, so it wraps without a jump or a ghost; when nothing in the film repeats it plays forward and back instead (`tools/3d-builds/loop.mjs`). Plays on the blueprint page with a download.
- **The build slip** on the blueprint page (`BuildSlip.tsx`): what the PC is doing right now, or why it is stuck, with the one button that helps: Start the build, Make the film, Try again now, Sign Claude in.
- **Jarvis can start builds** from any chat with `build_3d_asset` (`src/lib/three-d-assets/fromChat.ts`).

- **A card in Jarvis › App plugins** (`PLUGIN_SLUGS`, owner 2026-12-27: "make sure the app is in the app plugins i dont see it").
- **The build table** (picked from the style board 2026-12-26, lane 3 "Bold"): a green cutting mat seen from above, 1400 × 1570 on a laptop with zoom (80 / 100 / 125 %) and a corner map; one stack in reading order on a phone. Look in `three-d-assets.css`, scoped under `.tda`; fonts `tdaDisplay` / `tdaMono` (Bricolage, JetBrains Mono).
- **The lead sheet**: the picked machine (else the newest past concept) taped down as a blueprint: plate A (plain view), plate B (assembled ↔ exploded crossfade, or the live GLB once it exists), callouts from the three biggest parts, title block (parts, L×W×H, files, stage, cost).
- **The steel ruler** = explode amount, five detents 0/25/50/75/100 (a radiogroup; arrow keys step). It also drives the GLB viewer's parts out along each part's `explode_mm`.
- **Concepts corner**: up to three waiting concepts with Build it / Pass stamps (`accept` / `pass`), or "Draw 3 new concepts" (`batch`: the PC draws them and they land one by one).
- **Drop a photo**: drag or pick a photo, optional name → it is shrunk to 1600 px, saved as the concept, put on the table at once and its build starts (`upload`).
- **Ask the chief**: the one Jarvis chat (`JarvisChatPane purpose="assets"`). A photo starts its build, a described machine is drawn and then waits for Build it (`describe`), "surprise me" draws three ideas, a question is answered on the page.
- **Prints**: older builds as pinned polaroids; click = put it on the big sheet; hold / right-click / ⋯ = the marking menu (Explode, Blueprint, Use in a site, Watch film when a loop exists). More than four → an envelope "+N".
- **Six stamps to done**: Concept · Views · Parts list · CAD · Three.js · Loop, worked out from the files (`view.ts` `stamps`), never stored.
- **Status island**: what the PC is building now and how far (`islandLine`), with a button to open it.
- **Blueprint page** (`?view=sheet&asset=<slug>`): big exploded plate + plain/side/front/top, the ruler, the parts table, Use it in a site (copy the embed, download the GLB, "Used in…" list), a sheet picker.
- **⌘K / Ctrl+K finder** by name, family or material, arrow keys + Enter.
- **The PC side**: `tools/3d-builds/forge.mjs` (the `3d-builds` skill) draws concepts and views free over gflow HTTP (`127.0.0.1:3392/draw`), and `forge publish` sends the record and files to `/api/3d-assets/publish` with the connector token (big files by signed upload).
- **The Three.js step**: `forge threejs <slug> --built <export.json> --cad <link>` turns a finished 3D Builds CAD export (`$cad project --built`) into `model.glb` (`tools/3d-builds/glb.mjs`, no dependencies: one named node per part, Y-up metres, `extras.explode_mm` spread WIDE — 1.5× each part's distance plus a third of the model's size) and rewrites `parts.json` from the real model (counts, sizes, materials, mass). First three built this way: mechanical hummingbird (68 parts), robotic manta ray explorer (42), solar-sail deep-space probe (60).
- **Small files for big part counts**: bodies that share a shape (feathers, screws, slats) share one mesh in the GLB and only carry their own position and turn. The 374-part hummingbird went from 16.6 MB to 5.4 MB with every part in the same place (worst difference 0.00001 mm).
- **Studio light on every GLB** (viewer and embed): a soft room for metal to reflect, so dark anodised parts no longer render black.
- **The showcase set**: `forge batch --set showcase --n 12` draws the curated robotic animals and futuristic machines (never armed or military); the exploded-view prompt asks for parts spread across the whole frame.
- **The GLB viewer backs the camera off as the ruler explodes the model**, so every part stays in frame at 100 %.

## Must keep working

- Build it / Pass on a concept changes its stage and the table updates without a reload.
- A dropped photo, a photo in the chat, a described machine and Build it each start exactly ONE build, however often they are pressed; nothing is filed in In Queue.
- Parts, CAD and Three.js never run on any model but Opus 5.6, and never on a paid key.
- A film is always 1280 × 720.
- A build that stops says why in plain words and has a button; one waiting for the PC, memory, the drawing allowance or the Claude sign-in carries on by itself.
- Weapons, copies of them and military vehicles are turned down, by words in the app and by shape in every unattended prompt.
- The ruler's five detents work by click and arrow keys; the exploded picture (or GLB) follows.
- Every failure shows plain words and a button (Reload / OK) and is logged with `reportCaught` / `reportServer`.
- No sideways scroll at 390 px; the phone layout is one stack.
- A picture the PC publishes ({slug, files} only) never renames the machine or blanks its material and size — only the fields an update carries change.
- The rail's labels fit on one line at every width from 901 to 1440 px.
- A GLB at 100 % explode keeps every part in frame.
- The embed runs when pasted into a plain page: add-ons come from esm.sh (a raw CDN copy fails on the bare "three" import), the camera fits the model whatever its size, and it loads `<slug>.glb` from beside the page, never the library's private link (that expires within the hour). Download GLB saves under that same name.
- Dark metal (the violet and emerald hummingbird) is readable in the viewer, not black.
- `forge publish` with the connector token lands files and the parts list in the library.

## Requested, not built yet

- Building on the PC for accounts other than the owner's: the PC's builder serves the one library its token belongs to.
- "Start using this in some of my websites" (owner, 2026-12-26): put finished machines on real sites through the design brief and the mockup gate, once their GLBs exist.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/3d-assets` — owner's sign-in
- `src/app/api/3d-assets/`
- `src/components/three-d-assets/`
- `src/lib/three-d-assets/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/3d-assets` | owner's sign-in |
| GET | `/api/3d-assets/file` | owner's sign-in |
| POST | `/api/3d-assets/publish` | per-account key (no session) |
| GET POST | `/api/3d-assets/worker` | per-account key (no session) |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/three-d-assets/server/store.ts`

### Keys & outside services

- `JARVIS_MCP_TOKEN` — `src/lib/three-d-assets/server/auth.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/three-d-assets/server/auth.ts`

### Tests

- `src/lib/three-d-assets/engine.test.ts`
- `src/lib/three-d-assets/view.test.ts`
<!-- code:end -->
