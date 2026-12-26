---
name: 3d-builds
description: "Make real, detailed 3D assets the way the 'Opus 5.6 + 3D Builds' workflow does, on the owner's free tools: a picture (theirs, or three new concepts drawn for them to accept) -> plain-background hero, side, front, top and exploded views -> a parts list with real sizes -> a CAD build in Claude's 3D Builds -> a Three.js asset you can spin, take apart and click for specs, plus a loop or scroll film. Always three at a time, never the same idea twice, all saved in the 3D Assets app for any website or game. Use for: 3D builds, 3D asset, 3D model for my site, exploded view, take it apart on scroll, parts list, make me a model of X, a product teardown, a hero object, and whenever a website needs something real to show instead of a plain page."
metadata:
  source: "Chase AI, 'Opus 5.6 + 3D Builds Just Reinvented Web Design' (youtube.com/watch?v=JAK_xEmRack), watched 2026-12-26 - frames and transcript"
  owner-ask: 2026-12-26
  tool: tools/3d-builds/forge.mjs (plugins-app repo)
  library: /apps/3d-assets
---

# 3D Builds — a picture becomes a real 3D asset, three at a time

The owner, 2026-12-26: *"create a new 3d builds skill from this video and start using this in some of
my websites … i want to save credits so i think we should build 3 at a time so it will always be new
different 3d assests i can use for other projects … user has option to upload image or u can just show
the image and user accepts. then get the plain background image, a couple more angles and a exploded
image of the product. then get the 'parts list' and sizes then create the 3d build in claude code, then
create a 3d assest in 3js. these all will be saved in 1 place users can see and they can be used in
different websites games etc."*

## Core Ledger — every line is built, none is optional

| ID | Owner's words | You'll see it when |
|---|---|---|
| C1 | "build 3 at a time" | every run starts three assets; the idea bank shows three new families |
| C2 | "always be new different 3d assests" | no family repeats until the grammar is exhausted (`out/bank.json`) |
| C3 | "upload image or u can just show the image and user accepts" | `forge add --image` for theirs; drawn concepts sit at stage `concept` until `forge accept` |
| C4 | "plain background image, a couple more angles and a exploded image" | `plain`, `left`, `front`, `top`, `exploded` pictures beside the concept, same design |
| C5 | "the parts list and sizes" | `parts.json` passes `forge check`: every part has mm sizes, a parent, how it moves, a colour, an explode offset |
| C6 | "create the 3d build in claude code" | a 3D Builds artifact (Claude's CAD) for the asset, built, with its own parts list and exports |
| C7 | "create a 3d assest in 3js" | `model.glb` + `model.js` that spin, explode and show specs per part |
| C8 | "saved in 1 place users can see" | the asset is in the **3D Assets** app, with every picture, the parts list, the model and the loop |
| C9 | "used in different websites games etc." | the app gives a copy-paste embed and the GLB download; `assets` in a design brief can name it |
| C10 | "save credits" | every picture by gflow / Flux (free), every film by WanGP (free); no Higgsfield, no paid API |

## Free versions of the video's paid steps

| The video used | Here |
|---|---|
| Higgsfield MCP (Muse image) for references | **gflow** — Nano Banana 3 / 2.1 through Google Flow, Flux 2 Klein on the owner's GPU when the pools run out (`tools/jarvis-flow`, `docs/images.md`). Takes the concept as a reference so every view is the same object |
| Muse Video 2 for the film | **WanGP in Pinokio** — H3 from the plain hero picture, or a Three.js turntable captured to MP4 (free, exact) |
| Higgsfield cloud GPUs for Blender | the owner's RTX 3050, in the background, only on route B |
| Opus 5.6 in 3D Builds | **Claude's 3D Builds artifact type**, from this Claude Code session (`claude-artifacts` → `create_from_type`, type `8cb0ad20-41d2-4cbc-a6e0-5db7842d7614`) — the same CAD, on the owner's plan |

## The pipeline — `node tools/3d-builds/forge.mjs …` in the plugins-app repo

### 1. Three concepts, or the owner's picture
- `forge batch [theme] --n 3` draws three concepts from a grammar (family × material × character),
  differing on all three and never repeating a family in the bank. A theme fills the first slot only.
- `forge add "<title>" --image <file>` takes the owner's own picture; it is accepted already.
- **Show the concepts** (a contact sheet via SendUserFile, or the 3D Assets app's Concepts shelf) and
  wait for the yes. `forge accept <slug>` records it. Rejected ones stay in the bank so the idea is
  not offered again.

**Drawing:** forge calls the running gflow server (`127.0.0.1:3392/draw`) over HTTP, and the CLI only
when it is not up, because the CLI needs the bridge's Playwright and a worktree has none.

### 2. The views — `forge views <slug>`
Five pictures, each drawn with the concept as the reference, using the video's prompt: *"Keep the
design identical to the reference. One large, exact left side view. Plain light grey background, flat
even studio light, no perspective distortion, every edge sharp and visible."* Variants for `plain`
(three-quarter hero), `front`, `top` and `exploded` (every part pulled apart along its axis, nothing
missing, nothing added). Look at all five next to the concept. A view that changed the design is
redrawn with `--only <view> --again`.

### 3. The parts list — `forge parts-prompt <slug>`, then `forge check <slug>`
You (the session) read the pictures and write `parts.json` with the video's prompt: *"Look at these
reference images and write a parts list before you model anything. Give every part a name, a size in
millimetres, what it's attached to and how it moves. Where the images disagree, pick one and tell
me."* The schema adds colour, material, detail and an explode offset, which the Three.js asset needs.
Sizes are informed guesses from the pictures and the object's real-world scale. They do not have to
be exact; they must be consistent.

### 4. The 3D build — Claude's 3D Builds CAD
Create one artifact per asset with `create_from_type` (type above, title = the asset's title) and
follow the instructions that come with it exactly: its Scope rule (no weapons, no weapon look-alikes,
no armed vehicles; say what the object is before building), Partdown files, the verified `cli.mjs`
build, a picture after every build, save as you go, Try it. Feed it the five pictures and
`parts.json`, then build **section by section** with the video's step-3 pattern: *"Build the
<section> of the <title>: <its parts>. Move each joint through its full range and check that nothing
hits anything else."* **Three at a time:** the three builds are independent, so each runs in its own
background agent (the type allows this) while you keep talking to the owner. When a build is done,
export STL or 3MF and the picture into `out/<slug>/cad/`.

### 5. The Three.js asset (route A, the default)
The video's prompt: *"Build this 3D Builds model straight into Three.js, without Blender. Use the
exported parts and the parts list. Write the paint, wear and lighting in code. Don't change or add to
its shape."* Output in `out/<slug>/`:
- `model.glb`: one named node per part (the `parts.json` id), so any page can explode, highlight and
  label it. Each node's `extras` hold `{ name, size_mm, moves, explode_mm }`.
- `model.js`: `export function build(THREE) → Group` with the materials written in code (paint,
  wear, decals, emissive lights), and an `explode(t)` helper.
- `turntable.mp4` + `poster.webp`: captured from the Three.js scene in a real browser, so the loop is
  exact and free.
- **Route B, Blender**, only when the asset is going to a game, Unreal or a film: the
  `blender-to-web` skill, with an outside evaluator against the 3D Builds model as the quality bar.
  It costs far more time, and the video's side-by-side showed little visible gain for a website.

### 6. Motion from the free studio
- A **loop** for cards and heroes: the turntable, or H3 on WanGP from the `plain` picture (first and
  last frame the same, for a seamless loop).
- A **scroll film**: `h3-scroll-world` or `scroll-craft` with the exploded view as the destination.
- Never autoplay a heavy film in the hero (the video's advice): a "Watch the film" button.

### 7. Publish — the 3D Assets app
`forge publish [slug…]` sends each asset (record, concept, five views, parts list, CAD link,
model, loop, poster) to **/apps/3d-assets** through `/api/3d-assets/publish`, with the same token and
hub as the jarvis-memory connector (read from `~/.claude.json`, or `JARVIS_MCP_TOKEN` + `JARVIS_HUB_URL`).
Files over 4 MB go straight to Storage on a signed PUT. That page is the one place the owner sees and
reuses them. Accept/Pass in the app is recorded there; run `forge publish` again after each stage.

### 8. Use it on a website
The video's step-5 prompt, adapted per site: *"Build a scrolling page around this model. It starts
asleep in the dark, and a button wakes it up. As I scroll, move in on the [signature part], then take
the machine apart. When I click a piece, bring it forward and show its real specs from the parts
list."* "In the dark" is the video's site, not a rule: the page still goes through the design brief
(`brief.mjs`) and the mockup gate, with this asset named under `assets` (`{skill: "3d-builds"}`), and
the ground comes from the site's own world. Lean into the schematic: every part is real and has a size.

## The judge
- The five views put side by side with the concept: the same object, by eye or by a vision check.
- `forge check` passes. The 3D Builds build has no errors or clashes, and every joint moves through
  its range.
- The GLB node count matches the parts list, and explode/click works in a real browser.
- Three assets per batch, with three different families in `bank.json`.
- Cost: zero paid credits. Say so in the report, with the time each step took.

## Safety
3D Builds' Scope rule applies to every concept, not just the CAD step: the grammar holds no weapons,
and the concept prompt says "no weapons". If a drawn concept looks like a weapon or an armed vehicle,
discard it and draw another; do not build it.
