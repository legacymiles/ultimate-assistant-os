# Motion Lab

Route: `/apps/motion-lab` · Category: Video · Live

Record reviewed: 2026-12-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- motion-lab "what to change"`.

## What it does

Upload any song and Motion Lab listens to it for real — tempo and its changes, every kick, snare and hi-hat, the individual notes and the chords under them, which instruments are playing, where the song builds, drops and goes quiet — then builds a 3D film where a ball, dozens of instrument objects and the architecture around them land EXACTLY on those moments. Not a visualiser: impact times come from the music and every launch is solved backwards from them, so 100% of the landings sit inside one video frame of the note they belong to, measured and printed. Ten looks that blend, a camera director that cuts on bar lines, per-instrument lighting and particles, and a world that changes with each section. Tell it what you want in plain words and it changes only that — the rest of the film stays as it was. Exports real MP4 up to 4K in any shape with your own audio muxed in sync, in the browser or on your PC.

## Features

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The director's box is the shared one, with the Jarvis router. Enter sends (it was Ctrl+Enter).
**The ASMR redesign (2026-12-23)** — the owner: *"still a black basic boring app … minimal buttons, it
should have dropdown components … the videos are too basic … just bouncing exactly to the beat … I want
mine more cool, entertaining, interactive, realistic ASMR … the balls have to be in a more complex
environment … the same mesmerizing effect."* Spec + Core Ledger: `docs/superpowers/specs/motion-lab/asmr-redesign.md`.
- **The film is the page** (`MotionLab.tsx`, `ui/`): the stage fills the window behind everything; with
  no song a real world film (`ui/WorldDemo.tsx`, Keyboard Fall → Rain on Clouds → Marble Machine, one per
  visit) plays bright and sharp behind a compact "Drop a song in." card in the lower third. Glass and
  accents take the current world's palette.
- **Minimal buttons, real dropdowns**: top bar = Motion Lab · **Song ▾** (now playing, New song, Rename,
  scenes, looks, renders, every film with Open/Remove+Undo) · **World ▾** (Type a world, Surprise, Idea
  Bank, picture tiles for every place and cast) · **Surprise me** (Magic UI border beam) · **More ▾**
  (The look, Idea Bank, In sync?, Before/after, Export, All player controls, Genre bench, Preview
  quality). `ui/Dropdown.tsx`: spring open, menu roles, arrows/Home/End/Esc, ≥ 44 px rows; on a phone
  every menu is a vaul bottom sheet. Direct it is a floating pill → panel (same one chat harness).
  Components: dropdown, spotlight, border-beam, shine-border, number-ticker, animated-list, 3d-card.
- **ASMR contact sounds** (`worlds/sound/`): every landing rings a physically modelled sound ON its note
  — glass, metal, bell, wood (marimba), felt (piano), water (bubble plip), fire (sizzle), jelly — chosen
  by the landing's `material`, panned by position, in a shared room reverb, through a soft clipper.
  **Sound ▾** in the player: Song + ASMR · ASMR only · Song only + a level slider (saved). Scheduled on
  the AudioContext clock (onsets within 1 ms of the landing, tested); the MP4 export mixes the same
  synth in with an OfflineAudioContext, never re-timing the song.
- **Interactive**: tap the film → a guest marble lands on the next free note with its sound
  (`WorldStage.addGuest`); drag to orbit (eases back after 3 s); "D" drops one. Live only, not exported.
- **Marble Machine**, a 6th world (`render/marble.ts`): graded glockenspiel rows (aluminium + rosewood,
  felt rails) that wobble and flash when struck, glass spiral tubes, a brass coin-funnel vortex on long
  gaps, brass glide rails — bodies ROLL along a continuous path and still arrive on the note — and a back
  layer of turning gears, helix towers, lift wheels and a glass conveyor. 6 worlds × 5 casts × … =
  **4,590** worlds (`grammarSize()`).
- **Moments director** (`worlds/moments.ts`, `render/moments-fx.ts`): 5–9 seeded surprises per film, never
  the same sequence twice — split, slow-mo orbit (only where nothing lands), domino chain, gravity flip,
  macro close-up, morph (the hero becomes another body for a section), glass shatter finale.
- **Realism**: a procedural studio environment (softboxes, strips, rim) replaces RoomEnvironment for every
  world; glass cat's-eye marbles (twisted coloured vanes, bubbles), water raindrops, squash-and-stretch
  with a damped-spring settle, people tumbling into four landing poses. Shared geometry/texture cache
  and lazy world building: setFilm + first frame ≤ ~300 ms (was 1–5 s live).

**New song, Remove with Undo (2026-12-23)** — the owner: *"I can't delete songs that I've uploaded and
try a new one easy and error free."* Remove used `window.confirm()`, which the in-app browser answers
with Cancel, so nothing could be deleted; and dropping a song replaced the song inside the open film.
Now **New song** leads the top rail and opens the file picker at once, a song can be dropped anywhere
on the page, and every new song gets its own film (an open film with no song is reused) — the last one
stays in the list. **Remove** is a full-size button: the row goes and the song stops at once, an
**Undo** bar stays for 8 s, then it is deleted (a second Remove or leaving the page finishes it at
once). `useMotionLab.ts` `removeSoon` / `undoRemove` / `startSong`. **And the delete itself never
worked on the live site:** `deleteProject` wrote `null` over the project, which the live `server_docs`
table refuses (data is NOT NULL) while the local file store accepts it — so every Remove failed with a
503 live and passed every local test. It now really deletes (`docStore.ts` `deleteDoc`).

**A new world for every song (rebuilt 2026-12-23)** — `src/lib/motion-lab/worlds/`. The owner's ask:
*"it should be complete new environments, objects, settings etc… 4 raindrops bouncing on clouds 1 song,
3 balls on fire bouncing in puddles to another song, 5 people falling on a colourful endless keyboard…
I do not want ideas repeated, save them all"*, and the reference video (Polyfjord's light comets landing
on sheet music). A film now has a **world** (`WorldFilm`) on top of the old engine:
- **Concept grammar** (`grammar.ts`) — world × cast × count 1–5 × camera × palette, with an optional
  mid-song turn: 5 worlds (The Score, Clouds, Puddles street, Endless Keyboard, Block Drop) × 5 casts
  (light comet, raindrop, fireball, person, glass marble) × 4 cameras × 6 palettes = 3,150 worlds (4,590 since the Marble Machine). The
  owner's four examples are the signatures and come first.
- **Never repeats** — each song draws a world not in the **Idea Bank** (`bank.ts`, synced key
  `motion-lab:bank:v1`) that differs from the last one on at least four axes (always a new world AND a
  new cast). Only when every world is spent does the least-used one come back.
- **Pitch is a place, time is a moment** (`film.ts`) — each landing's position comes from its note (a
  notehead on the staff, a cloud at its pitch's height, the key itself on the keyboard, a puddle lane,
  a block tier), its time from the note; arcs between landings are solved in closed form, so 100% land
  on their note (the In sync? number now measures the world's own landings). Chord fans: two bodies
  split off to land a chord's 3rd and 5th. The turn happens at the song's biggest arousal jump.
- **Renderers** (`render/`) — Three.js with bloom + depth of field: `score.ts` (paper, staves, clefs,
  ink noteheads that light and stay lit), `clouds.ts` (gradient sky, instanced puffs, cloud sea),
  `puddles.ts` (wet asphalt, neon signs, reflections, steam), `keyboard.ts` (endless candy keys that
  press and glow), `blocks.ts` (tetrominoes that drop and lock on the beat into a wall), `cast.ts`
  (comet ribbons, glass drops, fireballs with embers, marbles, articulated people — never stick
  figures), `stage.ts` (camera per style that backs off when the bodies are spread wide, look blending
  across a turn, title card).
- **On screen fast** — the analyser hands over a quick reading (beat, sections, drums) before the
  melody pass; the world moves 1.7 s after the drop (was ~6.4 s) and the notes swap in at ~3.7 s.
- **World bar + Idea Bank** (`Worlds.tsx`) — the world's name and line over the stage; **Surprise me**
  (a brand-new world in ~0.6 s, nothing re-analysed); **Type a world** ("3 balls on fire bouncing in
  puddles", read locally, no model needed); **Idea Bank** — every world made, with a thumbnail, Use
  this world and ★ Favourite. The chat also understands world words first.

**Listening** — `src/lib/motion-lab/analyze.client.ts` decodes the file in the browser and runs eight
stages, each reporting itself. Tempo, the beat grid, bar lines, sections, the drum lanes (kick, snare,
hat, bass) and the energy curve come from the shared stack in `src/lib/seedance/audio/`; pitch, notes,
chords and per-instrument activity are this app's own (`notes.ts` — log-domain Harmonic Product
Spectrum with a floor, refined on the raw spectrum, plus a chromagram matched against triads). Only a
file that will not decode is fatal; every other stage that fails degrades and says so in the chat.

**One event stream** — `music.ts` merges every measurement onto one clock as `MotionEvent`s with a
timestamp, kind, strength, duration, pitch and confidence. Strength is normalised PER KIND against its
own 90th percentile (not the maximum, or one clipped transient flattens the song), and events closer
than one frame at 30 fps are collapsed to the louder one, because the eye cannot see two.

**Choreography that cannot drift** — `choreograph.ts` picks which events get landed on (a budget per
bar from the genre, scaled by the section's energy, drops first, then a share of melody notes, then
drums), and `solver.ts` solves each launch velocity BACKWARDS in closed form from the time it has to
land. Geometry is then placed under the landing points. This is the whole architecture: impact times
come from the music and are never a simulation's output, so they cannot slide.

**Real physics where it cannot hurt** — `sim.ts` is a fixed-step rigid-body sim with a keyframe cache,
used for debris and loose objects only. Nothing the music depends on is simulated.

**Genre behaviour** — `genres.ts` holds a profile per genre (impacts a bar, arc shape, gravity, melody
share, effect power, shot length, camera travel, world churn) and guesses the genre from the measured
signals. A slow R&B track gets 1.6 landings a bar and 4.6 s shots; EDM gets 3.5 and 1.9 s.

**Ten looks, blended** — `presets.ts`. Neon Geometry, Cosmic Journey, Satisfying Physics, Chrome World,
Liquid Dreams, Glass World, Abstract Motion, Minimal Luxury, Explosive Energy, Nature Reimagined. The
Look sheet's slider is a real mix: palette, materials, shapes, worlds and arc shape all interpolate.
Colours can also be named in words ("dark with gold and purple"), which become a `tint` on the film.

**Camera director** — `camera.ts` cuts only on bar lines, picks from ten shot kinds, shortens shots as
the section's arousal rises with a 1.3 s floor, and hard-cuts only on a drop or a section start. A
vertical film never gets a wide shot.

**Lighting, particles, VFX** — `effects.ts` gives each instrument lane its own visual identity (bass →
shockwave and bloom, kick → flash and burst, snare → flash and ring, hat → sparks, note → ripple and
trail, chord → colour shift, drop → all four), cued off the film's SOLVED impacts rather than the raw
analysis, and thinned to the strongest few per 100 ms so nothing strobes.

**Scene evolution** — one scene per detected section, each with its own world, path, seed and intent.
`scenes.ts` has eight path kinds and twelve worlds; the genre's world churn decides how often it
changes. The ball does not bounce down the same staircase for three minutes.

**The three-pane workspace (replaced 2026-12-23 by the full-screen film + dropdowns above)** — `MotionLab.tsx`: your films and assets on the left, the stage and
timeline in the middle, the director on the right, with a Feature Rail above all three. The stage
takes film-time from the AudioContext (`ctx.currentTime - startedAt + offset`), so a dropped frame
moves the picture, never the music.

**The timeline** — waveform drawn from the analysis's own peaks with section bands, bar lines and a
mark under every hero landing; section buttons that jump; six lanes (animation, instruments, camera,
scene, lighting, particles); beat-locked scrubbing (bar or beat or free; Alt-drag ignores the grid;
← → step a beat, Shift + ← → a bar).

**Revisions are patches** — `patchFilm` in `film.ts` has four branches: lighting-only touches no
geometry at all, a scene-local change rebuilds only the named sections, camera or effects alone
re-direct nothing else, and only a global change rebuilds the film. An empty patch returns the same
object. The previous film is kept one deep for Before / after.

**The director** — the chat asks through the ONE harness (`askJarvisText` from `@/lib/jarvis-brain`):
the owner's PC Claude, then the cloud, then a free model. `direct.ts` holds a closed vocabulary and
coerces every number the model returns, dropping and REPORTING any preset, world, path or section it
invented. If no brain answers at all, the rules in `offlinePatch` answer — covering every phrasing in
the owner's own example list — and the turn says it was the rules, not a model.

**Export** — `encode.ts` renders frame by frame with WebCodecs and muxes with `mp4-muxer`, the owner's
own decoded audio first so frame *i* and sample *i·(rate/fps)* share one clock. 720p / 1080p / 1440p /
4K, 24 / 30 / 60 fps, 16:9 / 9:16 / 1:1 / 4:5. A size the browser refuses steps down with a note
naming the size used. WebM, and any browser without WebCodecs, is an honest real-time capture and is
labelled as one. "Render it on my PC" files the whole film plan in In Queue `app:motion-lab`.

**Measured, not claimed** — `accuracy.ts` compares every solved landing against the musical event it
was planned for and checks eleven rules from the brief. The stage shows the share within one frame
live; the In sync? sheet shows the full report.

**The genre bench** — `bench.ts` synthesises one song per genre (hip-hop, R&B, EDM, classical, rock,
ambient, cinematic orchestral, slow instrumental), choreographs all eight and measures them, including
how DIFFERENT they are from each other. Run it from the Feature Rail.

**The opening screen is a real film** — `DemoStage.tsx`. With no song yet, the stage runs the engine
on one of the bench's own synthetic songs (a different one per visit): same choreographer, solver,
camera and effects, just no audio. It is the app arguing for itself with its own output, and it was
added because a blind review of the first screen said the idea was legible only from the copy —
nothing in any frame showed a film. It renders at half size and 20 fps on a narrow screen, and
`prefers-reduced-motion` gets a single still instead of a loop.

**A look can be picked before there is a song.** The opening screen's button used to open nothing:
the look sheet was gated on a film existing, so on the one screen where it is offered it did
nothing. Now the sheet opens with no film, reads "Start in this look", and the pick is held until a
song arrives — the first cut is built wearing it. The demo film on that screen repaints in the
chosen look immediately, and the caption names it ("Explosive Energy · 35% Cosmic Journey"), so the
pick changes the picture in front of you before anything is uploaded. Found on the live site, not
locally: the local sweep had a film loaded, which is the state where the button already worked.

**Three.js is not in the first load** — the stage, Compare and the encoder are all reached with
`await import`, and the codec probes live in their own `codecs.ts` so the export sheet can ask what
this browser supports without pulling the renderer. First Load JS for the page went 522 kB → 332 kB.

## Must keep working

- **Every button on the EMPTY screen works.** That screen has its own state, and a control that is
  fine with a film loaded can be dead without one. Test the opening screen separately.
- **A pick changes the picture.** Choosing a look repaints the stage — the demo film before a song,
  the real film after. A pick that only changes state is a bug, not a preference.
- **Drop a song in → a finished first cut, with no chat turn.** The upload path builds a film on its
  own; the chat is for changing it, never for getting one.
- **Impacts land on their events.** `measureAccuracy` must keep reporting ~100% within one frame. If
  that number drops, something has started simulating what should be solved.
- **A patch preserves what it did not touch.** Changing the lighting must not move one piece of
  geometry; changing the chorus must leave the verses byte-identical.
- **The export is in sync.** The audio muxed in is the owner's own decoded buffer, never re-synthesised
  and never re-timed afterwards.
- **It works with no keys and no brain.** No model reachable → `offlinePatch` answers and says so. No
  WebGL → the preview is off and says so, and the plan still renders on the PC.
- **The song is never required to be on the server.** A project whose audio is only on this device
  still plays and still exports here; it says plainly that it will not follow you to your phone.
- **Nothing reports progress it is not making.** Every bar in this app is fed by the decoder or the
  encoder itself.
- **Space / ← → / Shift + ← →** on the stage, and Escape closing a sheet.
- **Every target is at least 40 × 40 px and labelled**, the skip link is the first tab stop, every
  focusable thing draws a visible ring, and no control answers the pointer with a colour alone. These
  were each measured and each were once wrong.
- **Nothing decorative owns opacity.** Entrance animations move only: a frozen animation (background
  tab, throttled phone) once left a sheet at 0.265 opacity and a counter reading 0.

- **The page is never a dark wall**: the empty screen shows a real world film, sharp and bright.
- **Every contact sound starts on its landing** (within 1 ms in the export) and the song itself is
  never re-timed in any Sound mode.
- **Every old feature is reachable from Song ▾, World ▾ or More ▾** — nothing was removed, only moved.
- **Moments never move a landing**: every moment kind is tested at 100% on the note in all 8 genres.
- **Remove never uses a browser dialog** and stops the song at once; Undo brings the film back. A
  `confirm()` here is invisible in the in-app browser and silently cancels.
- **Remove is checked on the LIVE site**, not only locally: the local file store accepts writes the
  live table refuses.
- **A new song never overwrites a film** — it always opens its own film.
- **A new song never repeats a world** and differs from the last on ≥ 4 axes; the Idea Bank keeps every
  one. `worlds.test.ts` runs 20 songs in a row to prove it.
- **Every world lands 100% on its notes** in all eight genres (worst miss < 1 mm in the tests).
- **The owner's three example sentences** typed into Type a world build exactly those worlds.
- **A moving world within ~2 s of the drop.** If the quick reading stops being shown, this regresses.
- **No world renders blown-out white.** Each world's `look` sets `env` (reflection strength); every
  one was tuned on screen after its first render was a white haze.

## Requested, not built yet

- **Match the owner's ASMR reference video** — they saw a friend's ASMR music-ball video; no link yet.
  Ask for it and compare side by side.
- **ASMR in the PC render and on guest drops in the export** — the PC renderer gets no ASMR layer, and
  tapped-in guest marbles are live only. NOT BUILT.
- **Two-line title cards on narrow frames** — the page scales the frame so the title fits; real wrapping
  belongs in `player.ts` `compositeWorld`. NOT BUILT.

- **Flux backdrop plates and a Blender figure** for the worlds (planned as free assets on WanGP /
  Blender) — WanGP was not running during the rebuild. NOT BUILT.
- **Render on my PC with a world film** — the FILM JSON hand-off is cut at 120k characters, which a
  long song's world film can exceed. Untested.

- **Post it to a persona** — hand a finished render to Personas Studio's posting queue, the way Money
  Agent Studio does. The render is already stored under a key the hand-off could read. NOT BUILT.
- **Render on my PC, proved end to end.** The button files a real In Queue request in folder
  `app:motion-lab` with the film JSON, and `tools/film3d-render` is the pattern it follows, but the
  round trip has not been run on the PC yet. Until it has, treat it as untested rather than working.
- **Zoom is disabled site-wide.** `src/app/layout.tsx` sets `maximumScale: 1`, which is the only
  accessibility violation axe finds on this page. It belongs to every app here, so it was left alone
  rather than changed from inside one of them.
- **A real audio library** — songs are stored per project; the same song used twice is stored twice.
  `TrackRef.hash` exists so this can be de-duplicated without re-analysing.
- **Source separation.** Pitch detection reads the loudest melodic voice, so a dense mix yields fewer,
  less confident notes. Every note carries its confidence and the choreographer spends its tuned
  objects on the top of that list, which is the honest half-measure until stems are real.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/motion-lab` — owner's sign-in
- `src/app/api/motion-lab/`
- `src/components/motion-lab/`
- `src/lib/motion-lab/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST DELETE | `/api/motion-lab` | owner's sign-in |
| GET POST | `/api/motion-lab/audio` | owner's sign-in |
| GET POST | `/api/motion-lab/render` | owner's sign-in |

### Data & database rules

- Saved data `motion-lab:bank:v1` — `src/lib/motion-lab/worlds/bank.ts`
- Saved data `motion-lab:demo-world:v1` — `src/components/motion-lab/MotionLab.tsx`
- Saved data `motion-lab:mix:v1` — `src/lib/motion-lab/worlds/sound/prefs.ts`
- Saved data `motion-lab:tap-hint:v1` — `src/components/motion-lab/Stage.tsx`
- Saved data `motion-lab:v1` — `src/lib/motion-lab/client.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/motion-lab/server/store.ts`

### Keys & outside services

- `MOTION_LAB_DATA_DIR` — `src/lib/motion-lab/server/store.ts`
- `VIDEO_HUB_DATA_DIR` — `src/lib/motion-lab/server/store.ts`

### Tests

- `src/lib/motion-lab/motion-lab.test.ts`
- `src/lib/motion-lab/worlds/moments.test.ts`
- `src/lib/motion-lab/worlds/sound/sound.test.ts`
- `src/lib/motion-lab/worlds/worlds.test.ts`
<!-- code:end -->
