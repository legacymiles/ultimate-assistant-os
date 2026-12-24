# Motion Lab — the ASMR redesign (2026-12-23)

The owner, after the worlds rebuild shipped:

> "so it is still a black basic boring app, u failed miserably at making it feel cool the design and
> layout and minimal buttons, it should have dropdown compontents etc. u should definetly be looking at
> the website request and add custom wed design compontents on top of the web design skill … the
> website works but it still is not that cool … i expected u to take my idea and make it 100x better …
> i dont like the videos they are to basic and not captivating or entertaining enough, theres not
> enough dynamic or changes or suprise its literally just bouncing exactly to the beat i seen another
> that was more asmr, i want mines to be more cool entertaining, interactive more or realistic asmr
> videos, i said the one with people falling cause thats more unexpected etc then basic balls falling,
> the balls have to be in a more complex envirorment or soemthing cool … i need the same mesmerizing
> effect."

## Core Ledger — every line is built, none is optional

| ID | Owner's words | Built means | You'll see it when |
|---|---|---|---|
| C1 | "still a black basic boring app" | The film IS the page: full-bleed live world behind everything; before a song the demo world plays full-bleed. No black or navy panel walls. | A screenshot of the page at 1440 and 390 px is mostly the colourful world, not dark UI |
| C2 | "minimal buttons" | Top bar ≤ 5 controls; everything else behind dropdowns/drawers. The eleven-card rail and the left "Your films" pane are gone as walls | Count of visible top-level buttons ≤ 7 on desktop, ≤ 5 on phone |
| C3 | "dropdown compontents" | Real animated glass dropdowns: Song ▾ (films list, New song, Remove/Undo), World ▾ (world, cast, count, camera, palette as pickers), Look ▾, Sound ▾ (ASMR level), More ▾ (Idea Bank, In sync, Export, Genre bench, Before/after, Quality) | Each opens with a spring, closes on Esc/outside click, works by keyboard, ≥ 44 px rows |
| C4 | "custom web design components on top of the web design skill" | `house-standard` + `interactive-web-studio` lead; real Magic UI / Aceternity components (border-beam, spotlight, shine/aurora, number-ticker, animated list) marked `data-component`; one `data-standout` | `grep data-component` finds ≥ 3 distinct real components on the page |
| C5 | "not enough dynamic or changes or suprise … just bouncing exactly to the beat" | A **moments director**: each film gets 5–9 seeded surprise moments from a grammar (split, slow-mo orbit, chain cascade, world morph, gravity flip, macro close-up, shatter finale…), never the same order twice; bodies roll, slide, spiral and chain — not only ballistic hops | Three songs show three different moment sequences; each film has ≥ 5 moments; landings still 100% on the note |
| C6 | "realistic asmr videos … mesmerizing effect" | ASMR is sound + texture + slowness: (a) every landing makes a physically-modelled contact sound pitched to its note (glass tink, water plip, sizzle, felt key, bell), mixed with the song and into the export; (b) realistic materials — glass with transmission/IOR, chrome, jelly with squash-and-stretch and wobble; (c) macro camera + shallow depth of field + slow drifting light | With sound on, every impact is heard on its note; a frame looks like glass/metal/jelly, not flat plastic |
| C7 | "people falling … more unexpected" | Keep people; people tumble, ragdoll-ish spin, land in poses; plus the moments make the unexpected happen | People land in different poses; a moment surprises in every film |
| C8 | "balls have to be in a more complex envirorment" | New world **Marble Machine**: clear glass tubes, spiral ramps, a coin-funnel vortex, glass/metal xylophone bars per pitch that ring, rails, brass; balls ROLL between landings | A marble rolls down a spiral, drops through a funnel and rings a bar on its note |
| C9 | "interactive" | Tap/click the film → an extra marble drops and lands on the next note with its sound; drag to orbit the camera (eases back after 3 s idle) | Tapping during play adds a ball that lands on the next note; dragging turns the view |
| C10 | "working backend functions" | Everything that worked keeps working: upload, quick film < 2 s, chat edits, Idea Bank sync, Remove/Undo, export MP4 with audio, render on PC | Live check of each after deploy |
| R1 | Reference: the ASMR music-ball video a friend shared (no link yet) | Ask for the link; until then the genre's known traits: macro glass marbles, instruments that ring, chain reactions, slow satisfying motion | Side-by-side once the link arrives |
| S1 | Speed: Surprise me takes 1–5 s live (one long main-thread task in `WorldStage.setFilm`) | Build world kits lazily (only the acts near the playhead), cache shared geometry/textures, target < 300 ms | Measured on bighomieai.com before/after |

Earlier asks still hold (docs/apps/motion-lab.md → Must keep working): 100% on the note, a new world
per song (novelty engine + Idea Bank), quick film within ~2 s, no world blown-out white, ≥ 40 px
targets, no confirm(), Remove with Undo.

## Who builds what (parallel, separate files — never edit another lane's files)

- **UI lane** — `src/components/motion-lab/{MotionLab,Worlds,ProjectPanel,Sheets}.tsx`, `motion-lab.css`,
  new `src/components/motion-lab/ui/*` (Dropdown etc.). Not `Stage.tsx`.
- **Sound + interaction lane** — `src/lib/motion-lab/worlds/sound/*` (new), `player.ts`, `encode.ts`,
  `useMotionLab.ts`, `src/components/motion-lab/Stage.tsx` (transport, Sound ▾ inside the stage
  controls, tap-to-drop, drag-to-orbit).
- **World lane** — `src/lib/motion-lab/worlds/render/*` (incl. new `marble.ts`, `cast.ts`, `stage.ts`),
  `worlds/film.ts`, `worlds/grammar.ts`, `worlds/moments.ts` (new), `worlds/worlds.test.ts`.

Contract between the sound and world lanes (`WorldStage` in `stage.ts`, called via `player.ts`):

```ts
/** Add a guest body that lands on the next note after `t`. null when nothing is ahead. */
addGuest(t: number): { atSec: number; midi: number; material: ContactMaterial } | null;
/** Camera orbit offset from a drag, radians; eases back to 0 by itself after 3 s idle. */
orbit(dYaw: number, dPitch: number): void;
```

and the film data the sound lane reads: every `WorldFilm.landings[i]` gains
`material: ContactMaterial` (`"glass" | "metal" | "water" | "fire" | "felt" | "bell" | "wood" | "jelly"`),
set by the world lane from cast × world. Until the world lane lands it, the sound lane derives it
from `film.concept` (cast/world) itself — `materialFor(cast, world)` in `worlds/sound/material.ts`,
which the world lane then reuses.
