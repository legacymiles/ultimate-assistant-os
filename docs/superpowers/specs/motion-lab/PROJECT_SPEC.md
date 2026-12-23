# Motion Lab — Project spec (rebuild, 2026-12-23)

> The contract. Phase 1 writes it; every approved change updates it in the same turn. Nothing is
> built that is not in the feature table, and nothing in the table is silently dropped.
> Created 2026-12-23 for the rebuild. The first build (2026-12-18) is described in
> `docs/apps/motion-lab.md`; its engine (listening, the backwards solver, timeline, chat, export)
> is kept and measured — this rebuild replaces what the owner sees and how fast it arrives.

## The idea in one sentence
"Create a premium AI-powered 3D music animation studio … upload any song, describe the visual
experience … mesmerizing 3D music videos synchronized to the actual music. Think of the musical
bouncing-ball experiments demonstrated by Polyfjord." — owner, 2026-12-18

## Why a rebuild (owner, 2026-12-23)
"i just made a app called motion lab and it is terrible and nothing like the video i gave it and it
would probabaly take a while to generate … i said it should be different with new songs. it barely
changes. it should be complete new enviroments, objects, settings etc."

## End goal beyond the goal (Felix)
- **End goal:** any song becomes a film people cannot stop watching — the Polyfjord feeling, where
  you SEE every note land — and it is a different world every time.
- **Beyond:** a song-to-film machine the owner can post from daily (Personas), whose ideas never run
  out because every concept is banked and none repeats.

## Core Ledger (Felix Step 1 — nothing here is ever cut, swapped or deferred)

| ID | Owner's words (quoted) | Built means | You'll see it when… | Evidence |
|---|---|---|---|---|
| C1 | "upload any song … 3D music videos synchronized to the actual music" | MP3/WAV/M4A in → a 3D film locked to that song | a real song plays with its film, impacts on its notes | |
| C2 | "Think of the musical bouncing-ball experiments demonstrated by Polyfjord" + reference It9DOTaFA7Q | the Score world (R1–R5) exists and is the reference recreated | side-by-side frames, reference vs build | |
| C3 | "This is NOT a traditional audio visualizer" | nothing pulses to a beat; things travel and LAND on notes | no object scales/pulses without landing | |
| C4 | "hit objects precisely on individual notes, not merely on every beat" | melody notes are landing targets; ≥95% of landings within 1 frame | `measureAccuracy` report | |
| C5 | "Avoid generic primitive-object demos … intentionally designed by a professional 3D motion designer" | lit, textured, depth-of-field, bloom; no bare primitives on a void | jury/vision score ≥ 8.5 on 3 stills | |
| C6 | "Do not make the ball bounce down the same staircase for an entire three-minute song" | the world evolves per section | sections show distinct set-pieces | |
| C7 | "nothing like the video i gave it" | the Score world matches the reference on R1–R5 | vision check: "same technique" yes | |
| C8 | "would probably take a while to generate" | something plays in < 2 s of dropping a song; full film builds behind it | timed: drop → first moving frame | |
| C9 | "different with new songs … complete new environments, objects, settings" | each song gets a new CONCEPT (world + cast + surface + physics + camera + palette) | 3 songs → 3 frames sharing no world or cast | |
| C10 | "4 raindrops bouncing on clouds 1 song, 3 balls on fire bouncing in puddles to another song, 5 people who are falling on a super cool colorful endless keyboard on the floor" | these three are real concepts in the grammar, buildable as-is | each renders as described | |
| C11 | "very creative new ideas everytime i do not want ideas repeated u can save them all so its easy to reuse" | concept grammar + idea bank: no repeat until exhausted, every concept saved, favourite + reuse | bank shows every concept; the next song never repeats one | |
| C12 | "the user should be able to … request revisions conversationally … modify the existing project" | chat still edits the film; a patch keeps what it did not touch | existing patch tests stay green | |
| C13 | "The final output must be an actual video file" | MP4 export with the song muxed, up to 4K | an exported file plays in sync | |
| R1 | reference: glowing comets fly in from the dark and land ON the noteheads of real sheet music as each note sounds | the staff is drawn from THIS song's transcribed notes; each landing hits its notehead | frame at a melody note: ball on notehead | |
| R2 | reference: notes stay lit once played; the whole passage glows at the end | landed noteheads keep glowing; outro reveals the lit score | last frame: the played passage lit | |
| R3 | reference: gold for melody, blue for bass; chords hop together as a fan of trails | voices coloured; chord tones land in parallel | a chord frame shows parallel trails | |
| R4 | reference: macro camera skimming the paper, shallow focus, bloom, the balls light the paper | low-angle dolly, depth of field, bloom, local light from each body | still compared to reference | |
| R5 | reference: the paper becomes a 3D Tetris world mid-song — a world that belongs to that song | each concept may transform mid-song at a section change | a section change swaps the world in-shot | |

## The 1000× plan (Felix Step 3)
- **Speed** — run: drop → first moving frame today: _measured below_ → target < 2 s (play the
  film from the beat grid while notes stream in; full analysis behind it). Build: reuse the solver,
  timeline, chat and export; replace the scene layer only.
- **Wow** — ten-second moment: the song's own notes appear as a glowing score (or as clouds, keys,
  puddles) and the first body lands exactly as the first note sounds. Signature mechanic: every song
  is a brand-new world drawn from a concept grammar, announced by name ("Rain on Clouds", "Fire in
  Puddles", "Keyboard Fall").
- **Assets** — procedural Three.js for every world (instant, any song); Blender: a stylised falling
  figure (GLB) for the people cast; Flux 2 on WanGP: backdrop plates per world; sheet music drawn
  from the song's own notes.
- **Novelty engine** — grammar: world × cast × count × surface × physics × camera × palette × voice
  mapping. Divergence: consecutive concepts differ on ≥ 4 axes incl. world and cast. Bank: in the
  project store and the device, with favourites and "use this again".
- **Before/after the owner will be shown** — reference vs Score world; old film vs new film on the
  same song; three songs side by side; drop-to-first-frame timing old vs new.

## Audience and roles
| Role | Who they are | What they come to do |
|---|---|---|
| owner | Joshua | drop a song, get an astonishing film, direct it, export and post it |

## Depth and stack
- Depth: plain — owner-only tool already behind the owner's sign-in; the rebuild is the film itself.
- Stack: Next.js 15 + Three.js inside the plugins app, existing `src/lib/motion-lab` engine.
- Named quality bar: Polyfjord's "Melody Visualization Experiment" (It9DOTaFA7Q), frame for frame.

## Features — the ledger
See the Core Ledger above (all `must`, `confirmed`). Suggested features are proposed to the owner in
the Features panel and added here as rows once accepted.

## Build-checklist rules that apply
R1 R2 R3 R4 R6 D5 U1 U2 S1 O1 O6 · P1 · U4 U6 A1

## Decisions
| Date | Decision | Why |
|---|---|---|
| 2026-12-23 | Keep listening, solver, timeline, chat, export; replace the scene + render layer and the first-frame path | those are measured correct; the owner's complaints are look, sameness and speed |
