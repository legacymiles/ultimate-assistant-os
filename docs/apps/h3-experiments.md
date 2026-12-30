# H3 Prompt Lab

Route: `/apps/h3-experiments` · Category: Video · Live

Record reviewed: 2026-12-29

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- h3-experiments "what to change"`.

## What it does

The self-improving MiniMax H3 prompting lab (grown from H3 Experiments on 2026-11-24 â€” same slug, so old links work). There is ONE Master Prompt Guide and it publishes as ONE skill, `h3-prompt`. Experiments are not rival guides: each one changes a few of the compiler's techniques (knob = value: lead block, camera wording, identity handling, length, shot structure, set description, action writing, dialogue format, closing clause) on top of the guide's settings for a genre. Every test is paired â€” the same scenario rendered by the master and by the experiment with the same seed on the owner's own H3 in WanGP â€” and every clip is measured by ffmpeg on the PC (cuts, frame-to-frame SSIM, freezes, exposure, camera motion) before a vision judge scores what it sees with frame-numbered evidence. Credit goes to individual techniques (additive back-fitting, so techniques that travelled together split it), ranked by the lower bound of a 90% interval with shrinkage, so one lucky render cannot win. Techniques that clear the bar are combined per genre into a proposed guide change with its evidence; nothing changes the guide without approval (unless promotion is set to automatic), every version is kept, and rollback makes a new version.

Design spec: `docs/superpowers/specs/2026-11-24-h3-prompt-lab-design.md`. PC worker: `tools/h3-lab-worker/` (README there).

The open request "Smart Shot's own compiler reading the approved guide's settings" was dropped on 2026-12-29: Smart Shot Videos was removed from the hub, so there is no second compiler left to feed.

## Features

- **Claude thinks on the owner's own PC (Dec 11 2026)** â€” a recreation's two thinking steps, writing the next prompt and judging the render against the original, go to Claude Code on the PC through the Lab's existing think queue (their Claude plan, no API bill) whenever the PC worker is up with `claude` signed in AND the chosen brain is Claude Code or the chosen model is an `anthropic/â€¦` one. Picking another house's model on purpose (a Gemini for its eyes) is left alone. If the PC refuses â€” not signed in, usage limit â€” the reason is kept on the recreation (`pcNote`) and the rest of that recreation runs on the hub's AI, so a PC that cannot answer is never asked in a loop and never stalls the work. The attempt records which brain wrote it. Nothing renders without the PC either, so when the brain is set to Claude Code and the PC is off, the loop waits and says so instead of moving the work onto a paid API.
- **Two models watch a video, not one (Dec 11 2026)** â€” the Study's watching pass now runs on NVIDIA's Nemotron 3 Nano Omni (`AI_PERCEPTION_MODEL`, free on OpenRouter, the only model here that takes audio as well as video), which writes plain notes under fixed headings â€” shots, people, place, spoken words, sound, on-screen text, look â€” and the hub's normal model turns those notes plus the caption and pictures into the Study. Observations and thinking are split because the model that can watch and the model that can think are not the same model, and the watcher is built for it ("a perception and context sub-agent"). The one-call route behind it (`AI_VIDEO_MODEL`) is free too since Dec 12: `nvidia/nemotron-3.5-super-vl:free`, the one free model in OpenRouter's catalogue that reads video AND has a JSON mode. Then cover + caption, then caption. **Proven end to end on Dec 12** with "me at the zoo": `watchedVideo: true`, the pair reported as `nemotron-3-nano-omni:free -> nemotron-3.5-super-vl:free`, and the spend ledger recording every call at a cost of 0. It hears the clip ("Ambient outdoor zoo sounds and wind at the start, then clear close-mic speech beginning around 00:05; no music") but does NOT transcribe words, and says so rather than inventing them (`dialogue`: "exact words are not transcribed in the source"). A Study's `model` field names the model that actually replied, not the one the code asked for: the ask is a sentinel the router replaces, and printing it claimed Claude Opus 5 had written a Study that two free Nemotrons wrote for nothing (`answeredBy`, tested). **OpenRouter refuses any video request, free model included, until the account holds $1** â€” until then both video passes 402 and the Study says in plain words that it read the caption and cover instead.
- **Reverse Engineer's brain (Dec 10 2026)** â€” Video Reverse Engineering opens with "Show it a video. It learns how it was made.": paste a Facebook, Instagram, TikTok or YouTube link (`/api/video-knowledge/fetch`, the shared social-link downloader) or drop a file, and a **Study** watches the whole clip with its audio (Gemini on OpenRouter via `understandPost`) â€” why it works, pacing, audio, dialogue, shots, a rebuild plan per engine, missing capabilities and 3â€“8 lessons. The original video is kept (bucket `h3-lab`, `reference/<uid>/<study>.mp4`, played by `/api/video-knowledge/original`). A Study the model could not watch says so and files nothing. Beside it, a live pipeline (`@magicui/animated-beam`) shows references â†’ knowledge â†’ Studio cards and video chat.
- **Knowledge (Dec 10 2026)** â€” one knowledge base (`src/lib/video-knowledge/`, doc `video-knowledge.<uid>`) of techniques, failure patterns, examples, prompt templates, workflows and missing capabilities, tagged by 13 production types and trusted hypothesis â†’ tested â†’ proven (or retired, kept so it is never re-learned). "What it knows" on Reverse and a full **Knowledge** section: trust bar, type filters, Mark tested / proven, Retire. Studio runs and the video chat are handed the entries for the cards in play.
- **Recreate it until it matches (Dec 10 2026)** â€” press Recreate on a studied shot: pick the Studio card whose skill writes the prompts (or the Master Guide only), a match target and a number of tries. Each attempt is written by the hub's AI following that card's live text + the knowledge + every earlier attempt and its judge notes, queued as one H3 render on the PC worker (same queue and daily budget as the Lab's tests), then a vision judge compares its frames with the original's on 7 aspects (subject, setting, camera, motion, light, look, timing) and lists the fixes for the next prompt. It stops at the target or after the last try; a match is filed as a tested example, a give-up as a failure pattern. The panel plays the **original beside each attempt** (Play both together), with the attempt's exact **prompt**, the **skill** that wrote it (card, version, where its text came from, the writer model, Master Guide version, the full text it followed) and the judge's scores. It keeps going with the page closed (the worker's tick advances it). Logic `recreate.ts` (+ tests), server `server/recreation.ts`, route `/api/video-knowledge/recreation`.
- **Card versions (Dec 10 2026)** â€” Reverse Engineer writes what it learned into a Video Studio card as a new experimental version (`/api/studio/card-versions`, `src/lib/studio/cardVersions.ts`); the owner validates it (it must pass the same 4 checks as the shipped cards), puts it live, and can roll back to any earlier live version or the card file. Studio runs read owner edit â†’ live version â†’ card file. Never a new card.
- **Run in 24/7 Queue (Nov 25 2026)** â€” Video Reverse Engineering has a "Run in 24/7 Queue" panel
  (`research/QueueRunPanel.tsx`): upload a video (mp4/mov/webm/m4v/mkv) or paste a social link,
  say what to change (characters, outfits, locations, style) and how many variations, and it files
  an `h3-recreate` task. The VPS worker downloads it, finds shots with ffmpeg scene detection,
  extracts keyframes, runs this lab's own analysis (`server/brain.ts`) and recreate/compile/lint,
  and leaves a storyboard plus one H3 prompt per shot with variations in the task's Results â€” the
  page can be closed meanwhile. A link that cannot be imported asks for an upload instead.
- **Master Prompt Guide** â€” v1 consolidates `h3-prompt` (everything in it survives), MiniMax's official base/Ref2VA formats, the measured long-video rules from the seesee75 Director paper (rules only; its GPL code is not used) and this PC's WanGP facts: 14 core sections + 43 genre modules across narrative, cinematic, action, gaming and commercial. Read it all, copy as SKILL.md, view any version, roll back.
- **Genre modules inside the one guide** â€” each genre has its own compiler settings, scoring weights, rules, pacing, camera language and continuity list; the agent researches per genre.
- **Deterministic compiler + linter** (`compile.ts`, `lint.ts`) â€” official base or six-section Ref2VA prompt from a shot spec and the bibles; the linter checks length per shot, two-positions, dialogue that cannot fit at 2.5 words/s, beats, duration, bracket camera tags, phantom references, missing sound, body contact and off-frame entrances.
- **Experiment Lab** â€” experiments Aâ€“E seeded as drafts (character-first, environment-first, cinematography-first, structured scene-by-scene, hybrid) with hypotheses; the live compiler (the standout) rewrites the prompt instantly as technique switches are flipped and highlights what changed; queue paired renders, render once, save as an experiment.
- **Experiment Comparisons** â€” technique leaderboard ranked by lower bound, per genre; side-by-side master vs experiment with videos, aligned judging frames, per-dimension deltas, prompt diff and owner ratings; the old skill-films ledger lives inside it.
- **Scoring** â€” 11 dimensions, genre-weighted: measured (continuity by SSIM spikes against the clip's own baseline, so a steady fast push is not a morph; camera match; freezes; static-camera set stability; exposure) + judged (vision model, frame-cited) + owner overrides.
- **Continuity Inspector** â€” measured and judged issues with severity, confidence, timestamp, evidence and a recommended prompt fix; changes the spec marks intentional (position, lighting, wardrobe, environment, props) are never flagged; across production scenes it compares the previous scene's end with this one's start.
- **Video Reverse Engineering** â€” the browser finds the shots (colour-histogram cuts) and grabs keyframes; a vision model writes a blueprint (people, positions, actions, dialogue, emotion, camera, light, set, props, transitions); recreate it as a production with your own cast and sets â€” never a face swap. Without an AI key it stores the measured structure only and says so.
- **Character / Environment / Production bibles** â€” explicit identity and layout fields, continuity rules, reference photos (sent to H3 as Ref2VA references, identity first); productions compile prompts frozen with the guide version, render per scene, and show the continuity strip between scenes.
- **Autonomous agent** â€” `agent.ts` decides the next step (evaluate â†’ conclude â†’ combine â†’ queue â†’ design â†’ research); it runs from the PC worker's idle tick, the open page, and a GitHub Actions schedule (`h3-lab-tick.yml`, only once `H3LAB_TICK_TOKEN` is set on GitHub and Vercel). Start / pause / resume / stop, run one step, daily render and AI budgets (owner renders are never budget-blocked), max concurrent experiments, manual or automatic promotion, hub AI or Claude Code (via the worker) as the brain. Offline experiment design picks the weakest genre-weighted dimension and tests ONE untested technique at a time.
- **H3 Connection** â€” the PC worker (`tools/h3-lab-worker`) polls the hub with its own token (the site never calls the laptop), renders through the existing WanGP MCP on :42004 (never starts a second wgp.py), measures, uploads to Storage bucket `h3-lab` via a signed PUT, and re-queues renders it lost on restart. Diagnostics page with pass/fail rows.
- **Repository Research** â€” the five researched repos plus the evaluation tools, with licence, compatibility, recommendation and integration status; the agent adds GitHub finds for review; nothing is installed automatically.
- **Jarvis Skill Integration** â€” Publish writes the approved guide to the `h3-prompt` skill through the hub's skill store (the same store as the jarvis-memory connector), with up to three top-scoring prompts as examples.
- **Activity feed** â€” every entry is written by the step that did the work; nothing is synthesised.

## Must keep working

- A Study that could not watch the video files no lessons; a recreation never shows a score its judge did not give, and stops with a plain reason (no AI, judge unreachable, budget spent, worker offline) instead of guessing.
- Every recreation attempt keeps the exact prompt it rendered and the exact card text that wrote it; nothing goes live on a Studio card without the owner's Put live.
- The old skill-films ledger (`H3Lab.tsx`, `h3lab:v1`, `/api/h3-lab/films`, `/api/h3-lab/skills`) still opens inside Experiment Comparisons.
- Approving a change never edits an existing version; rollback adds a version; rejected changes stay in history.
- A paired test renders master and experiment with the same seed; experiment renders only run while the agent is running and within the daily budget; the owner's own renders are never budget-blocked.
- The worker routes accept only the worker token (`h3l_â€¦`, stored hashed) or, for `/worker/tick`, `H3LAB_TICK_TOKEN`; the clip route streams local files only from WanGP's outputs folder and never on Vercel.
- No score, issue or activity entry is ever shown that a real render, measurement, judge or owner action did not produce.

## Requested, not built yet

- Face-embedding identity scoring (insightface / facenet-pytorch) to make character consistency a measured dimension â€” needs a Python install the owner approves.
- PySceneDetect / TransNetV2 shot detection on the PC for reference videos (browser histogram cuts and ffmpeg `scdet` are used now).
- SyncNet / mediapipe lip-sync scoring for dialogue shots.
- Retiring `h3-cinematic-prompt`, `h3-stitched-film` and `h3-long-story` (folded into the guide) so only `h3-prompt` remains â€” the owner's call.
- Importing the ~200 past renders in WanGP's outputs folder (their settings are embedded in the mp4) as historical evidence.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/h3-experiments` — owner's sign-in
- `src/app/api/h3-lab/`
- `src/components/h3-lab/`
- `src/lib/h3-lab/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| POST | `/api/h3-lab/agent/tick` | owner's sign-in |
| POST | `/api/h3-lab/analyze` | owner's sign-in |
| GET | `/api/h3-lab/blueprint` | owner's sign-in |
| GET | `/api/h3-lab/clip` | owner's sign-in |
| GET | `/api/h3-lab/films` | owner's sign-in |
| GET | `/api/h3-lab/frames` | owner's sign-in |
| GET POST | `/api/h3-lab/lab` | owner's sign-in |
| GET | `/api/h3-lab/skills` | owner's sign-in |
| POST | `/api/h3-lab/worker/claim` | per-account key (no session) |
| POST | `/api/h3-lab/worker/progress` | per-account key (no session) |
| POST | `/api/h3-lab/worker/result` | per-account key (no session) |
| POST | `/api/h3-lab/worker/think` | per-account key (no session) |
| POST | `/api/h3-lab/worker/tick` | per-account key (no session) |
| POST | `/api/h3-lab/worker/upload` | per-account key (no session) |

### Data & database rules

- Saved data `h3lab:v1` — `src/lib/h3-lab/types.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/components/h3-lab/lab/sections/Connection.tsx`, `src/components/h3-lab/lab/useLab.ts`, `src/lib/h3-lab/api.ts` +1 more

### Keys & outside services

- `H3LAB_DATA_DIR` — `src/lib/h3-lab/server/store.ts`
- `H3LAB_TICK_TOKEN` — `src/app/api/h3-lab/lab/route.ts`, `src/lib/h3-lab/server/http.ts`
- `VERCEL` — `src/app/api/h3-lab/clip/route.ts`
- `WANGP_DIR` — `src/app/api/h3-lab/clip/route.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/h3-lab/analyze/route.ts`, `src/app/api/h3-lab/lab/route.ts`, `src/lib/h3-lab/server/brain.ts`

### Called on a schedule

- .github/workflows/h3-lab-tick.yml calls /api/h3-lab/worker/tick

### Tests

- `src/components/h3-lab/lab/research/shotDetect.test.ts`
- `src/lib/h3-lab/lab.test.ts`
<!-- code:end -->
