# Motion Lab

Route: `/apps/motion-lab` · Category: Video · Live

Record reviewed: 2026-12-18

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- motion-lab "what to change"`.

## What it does

Upload any song and Motion Lab listens to it for real — tempo and its changes, every kick, snare and hi-hat, the individual notes and the chords under them, which instruments are playing, where the song builds, drops and goes quiet — then builds a 3D film where a ball, dozens of instrument objects and the architecture around them land EXACTLY on those moments. Not a visualiser: impact times come from the music and every launch is solved backwards from them, so 100% of the landings sit inside one video frame of the note they belong to, measured and printed. Ten looks that blend, a camera director that cuts on bar lines, per-instrument lighting and particles, and a world that changes with each section. Tell it what you want in plain words and it changes only that — the rest of the film stays as it was. Exports real MP4 up to 4K in any shape with your own audio muxed in sync, in the browser or on your PC.

## Features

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

**The three-pane workspace** — `MotionLab.tsx`: your films and assets on the left, the stage and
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

## Requested, not built yet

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

- Saved data `motion-lab:v1` — `src/lib/motion-lab/client.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/motion-lab/server/store.ts`

### Keys & outside services

- `MOTION_LAB_DATA_DIR` — `src/lib/motion-lab/server/store.ts`
- `VIDEO_HUB_DATA_DIR` — `src/lib/motion-lab/server/store.ts`

### Tests

- `src/lib/motion-lab/motion-lab.test.ts`
<!-- code:end -->
