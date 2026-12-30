# Video Director Chat

Route: `/apps/video-director` · Category: Video · Live

Record reviewed: 2026-12-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- video-director "what to change"`.

## What it does

Pick a workflow and a director made for that kind of video plans it with you in chat. The home is
modelled on OpenArt Director: "What will you direct today?", a composer that guesses the workflow,
and a Quick Starts grid of picture cards in four groups (Film & story, Music, Styles & nostalgia,
Commercial & social) plus your own. Clicking a card opens that workflow's brief sheet (carousel of
examples on the left; cast, story, vibe and uploads on the right). The production then opens as a
workspace: the director chat on the left, Storyboard / Cast / References / Clips / Notes / Director's
skill on the right. Clips render free on the owner's GPU with H3 through the studio bridge, one
`runRender` per shot so each shot gets only its own cast. Nothing renders until the owner says yes.

It does **not** replace Video Studio: it reuses its render pipeline (`src/lib/studio/render.ts`),
the Characters library, frame reading (`studio/video-swap/frame.ts`) and the one chat harness
(`askBrain`).

## Features

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The home box, the director chat and the Reverse Engineer chat use the shared box, with the router where the chat thinks.
- A storyboard that says it was written really is written: a chat reply has room for the whole board (the cap used to cut it off mid-shot), and a cut-off answer says so with a Try again button.
- Nothing decorative blocks the main button: the workflow saves while its card picture is still drawing.
- Every empty screen has a way out - "The video" with no clips offers Open the storyboard.

- **22 specialist workflows** (`src/lib/video-director/workflows.ts`) — each with its own system
  prompt, method, assets, cinematography and continuity rules, H3 strategy (form, shot length,
  aspect, reference order, prompt template, what to avoid), weighted 8-category scorecard and test
  concept. Music Video has narrative / lyric / visualizer modes, Trailer teaser / full, Artist
  Visuals canvas / promo.
- **Quick Starts grid** with real Flux 2 Klein card pictures (`public/video-director/cards/`,
  reusing `public/studio/cards/` where one existed) and category tabs.
- **Brief sheet per workflow** — cast from the Characters library, an uploaded face, or a written
  description; story; vibe chips; product / style / location / song / footage uploads and links.
  Every upload is filed with a role (character, location, object, style, inspiration, music,
  footage); anything unclear is marked "ask" and the director asks before using it.
- **Director chat** — plan, storyboard (scenes → shots with framing, move, cast, exact H3 prompt),
  change a shot in words, swap a character (cast, shots, prompts and refs all follow; finished
  shots are marked to redo). A render the director proposes is a card with "Yes, render" /
  "Not now" — never automatic. Review sends 8 real frames of a clip to the director.
- **Projects** — every production is saved (server docs, per user) and reopens from Recent
  productions; the stage stepper shows Concept → Cast → Storyboard → Shots → Review → Final.
- **Skill Lab** — per workflow, a Reverse Engineer folder: Original References, Skill Versions,
  Test Attempts (Attempt 001…, never overwritten, compare two), Best Results, Quality Reports,
  Final System Prompt. "Run a test attempt" renders the workflow's test shots on H3, a vision judge
  scores the real frames on the 8 categories, "Test until it passes" loops to ≥ 7/10 inside the
  render budget (default 6, 1–24), and Revise writes the next skill version with a diff.
- **New workflow from one sentence** — searched on the web (jarvis-search), written as a full
  skill, gaps filled from the nearest starter and listed, saved as v1 in its lab folder.
- **Honest results** — the judge needs ≥ 4 real frames and ≥ 6 scored categories or it records
  "unseen" with no score; a failed render still counts against the budget.
- **Reverse Engineer tab** (`?v=re`, `ReverseEngineer.tsx`, pure logic + tests
  `src/lib/video-director/reverse.ts`, browser side `watch.ts`, route
  `/api/video-director/reverse`) — paste up to 5 links (YouTube, TikTok, Instagram, Facebook, X —
  fetched by the shared `/api/video-knowledge/fetch` downloader) or drop files (a phone's typeless
  .MOV is taken by its name). **One press, video in, system prompt out — the same on a phone as on
  the laptop:** each original is uploaded to private storage first (`lab/re-inbox/<id>/`), then the
  harness (`askBrain`) hands the route's `watch` action short-lived signed links and a free model
  WATCHES the whole file — Nemotron Nano Omni first, which also HEARS it, then Gemma 4 and any other
  free video model; the list is read live from OpenRouter's catalogue (`rankFreeModels`), so a model
  leaving the free tier is skipped (Muse Ember did on 2026-12-16 and broke the old frame read).
  A busy, failing or thin-answering model gets a second try before the next one, and only all
  of them failing is an error that names what each did. **The slow steps (watch, read, write) stream
  their reply** — the route answers at once and sends a space every 5 s until the result — because a
  free model took 111 s to watch the owner's 4 MB phone video, and a request that sends nothing for
  ~100 s is cut off on the live site (the phone got an error page while the model was still
  working). The browser tries the whole read once more by itself before it says no, and labels the
  model that actually answered (the provider can hand a request to a sibling). **Model menu**: the
  one pick every Jarvis chat shares (`useChatModel` + `new-jarvis/ModelPicker`) sits under Watch and
  in the chat; empty = free models; a cloud pick that can do the job goes first (watch, read and
  write), a Claude-plan pick reads the frames on the PC first. When the upload or every video model fails, the
  browser's own read is the fallback: every real cut (frame-difference, adaptive threshold), a
  frame per shot, blank phone frames dropped, ONE labelled contact sheet of ≤ 12 frames to the
  Claude plan on the PC or the route's `read` action (live free vision list). Measuring in the
  browser is a bonus, never the gate; a video it couldn't cut gets its shots from the watcher's own
  times. The workflow is then written at once with a default brief ("recreate videos like this"),
  by the first free writer that answers (GLM 5.3, Nemotron Ultra, Gemma 4…), and the page scrolls to
  **the system prompt, first in the draft with a Copy button**. It shows "What it saw" (sound marked
  heard only when the watcher could hear), a shot-by-shot strip you tap to focus on, and a seen-line
  saying exactly what was watched (the whole video, or N frames) and by which model. The
  reverse-engineer agent then talks it through in the Jarvis chat (≤ 3 questions, quick-prompt
  pills) and "Write it again" rewrites from the conversation: system prompt, method, H3
  strategy, scorecard, an editable requirements screen with live preview, name/tagline/button/
  group, a card picture drawn free on the GPU (Flux 2 Klein, falls back to the best frame and says
  so) and a hover loop cut from the original. Save files the originals, card, loop and stills in the
  lab folder, adds the workflow to Quick Starts (cards play the loop on hover) and Skill Lab v1, and
  "Run a test attempt" opens Skill Lab and starts an H3 render. Several links teach one shared
  pattern. Loader: Aceternity Multi Step Loader (vendored `src/components/aceternity`); the flow
  diagram is Magic UI Animated Beam; the card while building has a Border Beam.
- **Free by default** — chat thinks on the owner's Claude plan (PC), else a free model
  (`FREE_BRAIN_MODEL`); the lab's writer and judge use free models unless
  `VIDEO_DIRECTOR_MODEL` / `VIDEO_DIRECTOR_JUDGE_MODEL` name a paid one on purpose.

- **Reads the formula, then double-checks it** (2026-12-17) — the reader is told to find what
  repeats, what changes and every obstacle in order FIRST (`Teardown.formula`, `onScreenText`);
  a second free vision model checks that reading against the frames (action `check`) and fixes
  it. "What it saw" leads with The formula. The writer turns it into a channel: `skill.series`
  (premise, constants, variables, title formula, 12 episode ideas), shown as "A channel's worth of
  episodes", and the director fits the owner's idea into the format instead of refusing it.
- **Clips check themselves** — every clip that comes back is scored by a vision model against its
  prompt and the scorecard (lab action `check-shot`); under 7 the fixes are added to the prompt
  and the shot re-renders once by itself (`autoFixed`). A renderer that is off is caught before
  anything starts (one sentence, not five failures), and a renderer that falls over mid-batch is
  waited for (4 min) and the shot retried once.
- **The whole video** — "The video" tab plays every finished shot back to back.
- **One path** — production tabs are Storyboard and The video; Cast, References, Notes and the
  skill sit behind "More options". Reverse Engineer keeps the model picker, the shot strip, the
  card and requirements editor behind "More options"; after Save the big button is "Make a video
  with it".
- **Every failure is logged** — caught failures go to Site errors (`reportCaught`, kind
  `caught`; routes `reportServer`, kind `server`), readable by Claude Code with the connector's
  `site_errors` tool. A failed director reply has a Try again button.
- **Not plain black** — a slow aurora (pink, violet, blue) drifts behind every screen; still under
  reduced motion.

## Must keep working
- A chat reply must keep its own token room (maxTokens through askBrain -> /api/jarvis-brain). Dropping it back to the route default silently empties every storyboard again.
- A reading that echoes the request's own JSON hint is not a reading: keep the guard in cleanTeardown.

- Clicking a Quick Starts card opens that workflow's brief sheet; "Direct my …" creates the
  production and opens the workspace with the director's first turn.
- A director reply in any JSON shape reads as words (one object, or one object per key).
- The storyboard keeps a rendered clip only while its label and prompt are unchanged.
- Per-shot Render renders that shot alone with only its own cast; Render all asks the GPU once per
  shot; the GPU card says plainly when the studio bridge is offline.
- Lab attempts are numbered and never overwritten; the budget stops runs at the limit.
- Reverse Engineer never claims frames it didn't read: a failed read says why, shows 0 frames and
  writes nothing. It never claims sound was heard unless an audio-capable model watched the file.
- A video added on a phone (including an HEVC .MOV with no file type) is uploaded, watched whole
  and gets a system prompt without the laptop; a model leaving the free tier never stops the read.
- Watch, read and write stream their reply (route.ts `slow()`): never turn them back into one
  plain JSON response — a slow free model then hits the ~100 s cut-off on the live site.
- The chat right after a write knows the workflow it wrote (never asks the owner to paste it).
- A chat reply with a slip in its JSON (a stray quote, a cut-off ending) still shows as words, never braces (`parseReReply`).
- **Slow steps only work because the Worker is under its memory limit.** Until 2026-12-17 the whole site was over it and Cloudflare killed every request still running after ~30 s (`exceededMemory`; no request in 9 days ran past 26.5 s). Fixed by `scripts/cf-strip-manifests.mjs` in the build. If watch/write fail again at ~31–35 s, check `exceededMemory` in the Worker analytics first. A reply split into side-by-side JSON objects still reads as words.
- A director reply in broken JSON shows its words and is logged as a caught failure (`parseReply` `malformed`).
- The automatic clip check re-renders a shot at most once (`autoFixed`), so it can never loop.
- Every catch in the app that shows the owner a failure also logs it; never remove a `reportCaught` / `reportServer` call.
- Reverse Engineer saves only media under the owner's own `lab/<new id>/` or `lab/re-inbox/` folders, and a written
  skill that fails `lintSkill` is refused (422), not saved.

## Requested, not built yet

_Nothing waiting._

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/video-director` — owner's sign-in
- `src/app/api/video-director/`
- `src/components/video-director/`
- `src/lib/video-director/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/video-director/lab` | owner's sign-in |
| GET POST | `/api/video-director/media` | owner's sign-in |
| GET POST DELETE | `/api/video-director/projects` | owner's sign-in |
| POST | `/api/video-director/reverse` | owner's sign-in |
| GET POST | `/api/video-director/workflows` | owner's sign-in |

### Data & database rules

- Saved data `video-director:reverse:v1` — `src/components/video-director/ReverseEngineer.tsx`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/video-director/server/store.ts`

### Keys & outside services

- `VIDEO_DIRECTOR_DATA_DIR` — `src/lib/video-director/server/store.ts`
- `VIDEO_DIRECTOR_JUDGE_MODEL` — `src/lib/video-director/server/brain.ts`
- `VIDEO_DIRECTOR_MEDIA_DIR` — `src/app/api/video-director/media/route.ts`
- `VIDEO_DIRECTOR_MODEL` — `src/lib/video-director/server/brain.ts`
- `VIDEO_DIRECTOR_READ_MODELS` — `src/lib/video-director/server/brain.ts`
- `VIDEO_DIRECTOR_WATCH_MODELS` — `src/lib/video-director/server/brain.ts`
- `VIDEO_HUB_DATA_DIR` — `src/lib/video-director/server/store.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/lib/video-director/server/brain.ts`

### Tests

- `src/lib/video-director/director.test.ts`
- `src/lib/video-director/protocol.test.ts`
- `src/lib/video-director/reverse.test.ts`
<!-- code:end -->
