# Music Video Studio — professional production pipeline

Spec for upgrading `seedance-studio` (route `/apps/seedance-studio`, record
`docs/apps/seedance-studio.md`) from "a shot plan cut to a song" into a director +
editor + VFX + post system. Written 2026-12-02 after an audit of the code on `main`.

## 1. Audit — what exists today

| Layer | Where | What it really does |
|---|---|---|
| UI | `src/components/seedance/SeedanceStudio.tsx` (+ Spine, Blocks, PromptSheet, ScoreSheet, SeedanceChat) | Three-lane timeline (video prompts · song waveform · lip-sync ranges), a chat that plans a SCORE, a score sheet with drawn storyboard panels, "Make the film". `ScoreBoard.tsx` (1,193 lines) is not imported anywhere — dead. |
| Music analysis | `src/lib/seedance/audio/{grid,timeline,analyze.client}.ts`, `src/lib/soundprint/audio-analysis.ts` | In-browser, free: BPM + confidence, key, brightness/percussion/dynamics/density, a phase-locked beat grid with downbeats (4/4 assumed), energy-based sections (quiet→peak), loud "hits" with a `drop` flag. Section names are a provisional guess (intro/verse/build/chorus/bridge/outro/instrumental). |
| Lyrics | `src/lib/seedance/audio/transcribe.ts`, `/api/seedance/transcribe` | Gemini (OpenRouter) hears 40 s chunks, returns timed lines (+ words). Pasted lyrics can be aligned. No interpretation of meaning. |
| Direction | `studio_score` tool in `src/lib/jarvis/tools.ts`, `scoreRules`/`timelineBrief`, `/api/jarvis/chat` | The Jarvis agent writes a Score: bibles (world, look, mood, lens, lighting, grade, palette, wardrobe, cast, places) + shots pinned to bar lines, lip-sync ranges. One "style" free-text field mixes look/edit/grade. |
| QC | `scoreNotes()` in `score.ts` | Render-feasibility (4–15 s), bar-sync misses, singing shots with no cast, gaps, missing beats/endsOn. Nothing about effects, pacing, repetition, flicker, clichés. |
| Generation | `tools/studio-bridge/server.mjs` on `127.0.0.1:42010` → WanGP MCP (Pinokio) → MiniMax H3 (FL2VA / Ref2VA, int8, RTX 3050 6 GB) | `/film` renders shots in order, chains continuous shots with real handover frames, per-shot audio guide for lip-sync. ~6 min per 5 s. |
| Post | same bridge, ffmpeg 9.0.1 full build | Trim each clip to its slot, luma-gain matching, blended seams on continuous joins, concat, song laid as master. **No transitions, grade, overlays, speed, VFX or typography.** `src/lib/studio/effects.ts` "Transition/Finish" entries are prompt words only (its own header says so). |
| Storage | `seedance-studio:v3` (reel) + `seedance-chat:v1` via `src/lib/sync/appState` (localStorage + Supabase `app_state`) | Clips are session blob URLs; bridge keeps files in `tools/studio-bridge/out/`. |
| Alternative engine | `/api/seedance` → Seedance 2 via AI Gateway | Per-block renders in the old three-lane mode; placeholder hues offline. |

**Missing entirely:** separate rendering-style / technique / composition taxonomies; director
presets; band-level analysis (kick/snare/hats/bass), vocal entrances, silences, phrases,
build/drop/breakdown/pre-chorus, tempo changes, time signature; a sync hierarchy; lyric
interpretation; an edit layer distinct from generation; any real post-production; quality
scoring; preset research/approval.

## 2. The key architectural decision — generation slots ≠ edit cuts

H3 makes 4–15 s clips. A professional edit cuts far faster than that in a drop and holds far
longer in a bridge. So the system has two timelines:

1. **Coverage plan** (existing `Score` → `Storyboard` → bridge `/film`). What the GPU shoots:
   one generation per slot, 4–15 s, chained for continuity. Unchanged, still the expensive part.
2. **Edit decision list (EDL)** — new. A structured, saved, editable timeline of *edit events*
   that reference slices of the coverage (`slot`, `inSec`, `outSec`) with per-event speed,
   freeze, reverse, stutter, camera treatment, VFX accents, a transition into the next event,
   overlay layers, a grade, and typography layers. Rendered by a new bridge endpoint with
   ffmpeg, non-destructively: source clips are never altered, the EDL JSON is saved next to the
   film, and changing one transition re-cuts in a minute without re-generating.

The same EDL renders an **animatic** with stand-in cards instead of clips — free, seconds, on
the real song — so the whole edit, its sync and its flash-safety can be judged before GPU time.

## 3. Modules

```
src/lib/seedance/
  audio/bands.ts          kick / snare / hats / bass onset lanes (biquad filters, pure)
  audio/music-map.ts      the MusicMap: events, phrases, energy curve, structure labels,
                          silences, vocal entrances, tempo drift, time signature
  taxonomy.ts             RenderingStyle · Technique categories · Composition types (kept apart)
  fx/catalog.ts           every production technique: category, realisation (post | shoot |
                          plan), intensity, flicker cost, artist-obscuring risk, params
  presets/                DirectorPreset type, 8 approved built-ins, registry + lifecycle
                          (researching → … → approved/rejected/disabled, versions, history)
  direction/sync.ts       the sync hierarchy: phrase > section > drop > accent > beat
  direction/lyrics.ts     lyric interpretation contract + offline fallback (repetition, motifs)
  direction/director.ts   MusicMap + preset + composition mix + interpretation → coverage
                          plan + EDL (seeded by the song, so one preset ≠ one edit)
  direction/edl.ts        the EDL types + validation
  direction/qc.ts         quality scoring + hard blocks (flash rate, effect density, repetition,
                          literal lyrics, clichés, obscured performer)
tools/studio-bridge/edit.mjs   EDL → ffmpeg filtergraph (pure builder) + runner
tools/studio-bridge/server.mjs POST /edit, GET /edit/:id, /edit/:id/file; animatic mode
```

## 4. Honesty rules

- Every technique declares how it is realised: **post** (ffmpeg, applied for real), **shoot**
  (written into the generation prompt — the model may or may not deliver), or **plan** (an
  editing decision such as a match cut, realised by planning both shots + a cut). The UI labels
  them. Nothing is shown as applied that isn't.
- Analysis that is a guess says so (`confidence`, `provisional`).
- Presets researched by the weekly job land as `awaiting-approval` and cannot publish
  themselves; a test enforces that no candidate file ships with status `approved`.

## 5. Phasing

- **Phase 1 (this change):** analysis v2, taxonomy, FX catalog, 8 presets + registry, director
  engine, EDL, QC, bridge `/edit` + animatic, verified on a real song. UI goes through the
  three-mockup rule before it is built.
- **Phase 2:** the new studio UI from the picked mockup (pipeline stages, preset library, music
  map lanes, Director-mode storyboard review, QC panel, approval dashboard); lyric
  interpretation route; `studio_score` given the preset brief.
- **Phase 3:** weekly research job (scheduled agent → candidate preset PRs), preset preview
  loops rendered locally, displacement/pixel-sort/parallax via depth maps.
