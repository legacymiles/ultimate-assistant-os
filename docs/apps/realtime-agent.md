# Realtime Agent

Route: `/apps/realtime-agent` · Category: AI · Live

Record reviewed: 2026-12-30 — speaks with Phonon first (see Features).
Before that, 2026-12-15 — the **3D agent is gone** (owner: "can u remove the 3d agent. its
slowing my website down and it doesnt work correct"), so this app offers four agents and loads no
Three.js at all; `AvatarScene` and the whole Jarvis world it drew were deleted with it. Before
that (Dec 14): the "Your own face" agent spoke every face in a man's voice ("I put
a woman on and it was a man voice speaking") and called itself Alex; it now has a voice picker
with samples, a voice picked from the photo, accent changes on request, and a photo check before
the face is built (a smiling photo is what made the mouth wrong). The ready screen was rebuilt
from the owner's pick of three mockups (#3, "Bold"). The Local agent can wear the owner's own
face from a 15–30 s video, made on their PC.

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- realtime-agent "what to change"`.

## What it does

One switchboard for the owner's five talking agents, so they are picked from a single screen
instead of five different places. **Two of them cannot cost money. Two can, and say so on their
faces.** The free part is from Dec 6 2026: until then
the third was a RunPod GPU rented by the hour, and the whole screen was arranged around that one
paid agent — a confirm gate quoting a rate, a running meter, a red Stop. The owner had it removed
("remove the runpod agent on my wesite… i dont want my credits running out because i dont use
them") and replaced by Anam, an API.

| Agent | What it is | Cost |
|---|---|---|
| Local agent | Alex, live: LiveTalking on the owner's PC, `127.0.0.1:8010`, wav2lip256 at ~25 fps on the 3050. **Opens with the page and wakes up by itself** | free |
| API agent | Alex over Anam's API (`@anam-ai/js-sdk`), up in seconds. Can wear a photo you upload | free plan, **no overage** |
| Gemini Live Avatar | Google's own Live Avatar on Vertex AI, model `gemini-3.8-live`. **Thinks for itself**, hears the microphone directly, and can watch the camera or the screen | **billed by Google per minute**, meter on screen |
| Your own face | The same Gemini brain and eyes, but asked for **audio only** — and the audio drives an Anam avatar built from the owner's photo. **No allowlist needed** | Google's half **billed per minute**; the face is free |

The point of the swap is the shape of the bill, not the speed. A pod charged for every minute it
was switched on — and for its 30–60 GB drive even while it was off — so forgetting about it cost
money. Anam's free plan is 30 minutes a month, 3 minutes a conversation, and has no overage at
all: run the minutes out and it refuses to start rather than reaching for a card.

**Anam does not think.** The first two agents are given their words by the same hub brain
(`askAgent` → `/api/realtime-agent/talk`); Anam is handed the finished sentence and supplies a
face and a voice. That is what `llmId: "CUSTOMER_CLIENT_V1"` means in `anam.ts`. **Gemini is the
exception**: it is a speech-to-speech model with its own ears and its own brain, so the hub's Talk
button and type box do not apply to it and are replaced by its own row.

The local face is still reached over WebRTC through the existing `LiveTalking` client in
`src/lib/ai-live-studio/livetalking.ts` — the one AI Live Studio already uses. Nothing about an
agent is re-implemented here; this app is the switch.

## Features

- **The voice-only agent speaks with Phonon first** (owner, 2026-12-30). `useVoiceOnly` imported
  Phonon and never called it, so it spoke through `/api/tts` (fish.audio or the robot voice on the live
  site). It now goes through `speakFirst()`; the order is `docs/pick-order.md`.
- **The picker** — every agent always visible, each with its real state as a dot **and** a
  word (`ready` · `not running` · `starting` · `running — billing` · `not set up`), never a colour
  alone. Each card also says what it needs before it can answer, so none is ever silently broken.
  The billed card shows its hourly rate on its face, before it is ever selected.
- **Talking to it (Nov 30 2026)** — press **Talk to him** and just speak: he listens, thinks, answers
  out loud with his lips, and listens again, until it is pressed off or two minutes pass with nobody
  speaking (`src/lib/live-face/useTalk.ts`). The mic is shut while he thinks and talks, so he can't
  hear himself. The conversation is written under him, typing is the same turn, and **Cut him off**
  stops him mid-sentence.
- **He wakes up by himself (Nov 30 2026)** — nothing used to start LiveTalking, so every restart of
  the PC broke this. The page asks Jarvis's PC helper (`POST /face/start`,
  `tools/jarvis-bridge/face.mjs`), which runs `tools/live-face/serve.py`: about 30 s warm, under a
  minute after a restart. It says so while he loads, and when he can't start it says why (card busy,
  helper not connected) with the one button that fixes it. He leaves by himself after 20 minutes with
  no face on screen, so WanGP can have the card.
- **His brain** — `POST /api/realtime-agent/talk`: small free models on the Vercel AI Gateway's free
  tier (`src/lib/ai/liveBrain.ts`, ~1 s), then the owner's own Claude plan through the PC helper.
- **He lives while he waits** — blinks and glances in his quiet loop, and a sip, a thought or a lean
  every 18–40 s; he reacts after a line (`avatar/moves.ts`).
- **One WebRTC handshake, shared with AI Live Studio** (`src/lib/realtime-agent/useFace.ts`) —
  deliberately the same as `useStudio.ts`, the one known to work against LiveTalking:
  `iceServers: []` (a STUN round trip buys nothing for 127.0.0.1 and delays the answer), the
  stream taken from `e.streams[0]` rather than tracks assembled by hand, and the whole SDP sent in
  one offer after ICE gathering completes. It keeps the `sessionid` from the answer — without it
  you can see the face but cannot say anything to it.
- **Starting him** — one press. `POST /api/realtime-agent/anam/session` mints a short-lived
  session token (`ANAM_API_KEY` never leaves the server), the SDK opens a WebRTC session against
  the `<video>`, and he is on screen in seconds. There is no gate and no quote, because there is
  nothing to warn about.
- **The key alone is enough** — `ANAM_AVATAR_ID` and `ANAM_VOICE_ID` are optional. With neither
  set the route reads the account's avatar and voice galleries and takes the first of each
  (`firstChoice`, which copes with a bare array or a `{ data: [...] }` wrapper), so there is
  nothing to fill in beyond the key itself.
- **It ends by itself, three ways** (the owner's old rule, kept for a new reason) — leaving the
  page, switching agent, and a minute with nobody talking all call `stopStreaming()`. It is no
  longer about a bill: Anam counts a session's seconds whether or not anyone speaks, so an
  abandoned session is the only way left to waste the month's free minutes.
- **And a fourth, on Anam's side** — `maxSessionLengthSeconds` is sent with the token, so the
  session cannot outlive it even if every stop in this app failed at once: a crashed page, a
  killed tab, a dead network. That is the belt the rented pod never had, and the reason there is
  no longer a minute-by-minute server check (`vercel.json` crons) at all.
- **One microphone, not two** — the client is created with `disableInputAudio: true`. The page
  already runs its own mic and speech recognition; letting Anam open a second would be echo, and
  its own voice detection would fight the page's.
- **A sound when he is ready** (`src/lib/realtime-agent/chime.ts`, owner's ask Dec 6 2026) — two
  rising notes, synthesised rather than loaded, so there is no asset to 404. It was written when
  a start took six to ten minutes; a session now opens in seconds, so it is a short confirmation
  rather than a summons. Browsers only allow sound after a gesture, so `armChime()` runs on the
  Start click and `playChime()` once when he goes live. Both calls swallow their own errors: a
  device with no audio must never stop him starting.
- **Nothing destructive is reachable** — the app has no delete of any kind. The only thing it can
  end is a session it opened.
- **Owner-only, fail-closed** — the app and its route are not in any PUBLIC list, so `routeAccess`
  defaults them to `"owner"` and the middleware answers 401/403 before the handler runs. This
  matters more than usual: the endpoint can spend the owner's money.
- **Minutes left this month (Dec 6 2026)** — the API agent shows what is left of Anam's 30 free
  minutes before you press Talk, not after: a **Number Ticker** (Magic UI, `data-component`) counting
  to the figure, the month's plain-English line beside it, and the figure going amber when they are
  used up. The hub keeps its own count (`src/lib/realtime-agent/minutes.ts`, one server document per
  account) and is deliberately **pessimistic**: it counts from the moment he appears, rounds a
  session's seconds **up** and the minutes left **down**, so the page never promises a minute it
  hasn't got. Anam is still the one that actually bills — which is nothing, on this plan.
- **Running out is not a fault (Dec 6 2026)** — the last minute is spent and he simply stops: the
  Talk press is refused here rather than at Anam (`blocker: "no-minutes"`, HTTP 429), and the page
  says they come back next month and nothing was charged. A session is also never minted for longer
  than the minutes left, so Anam's own cap and the hub's count cannot drift apart.
- **The quiet countdown (Dec 6 2026)** — while he is live the strip shows **Ends if quiet in Ns**,
  ticking down from a minute and reset by every word either of you says. The rule existed already;
  what is new is that you can see it coming instead of being surprised by it. The timer that enforces
  it now runs once a second too, so the number on screen is the number it acts on.
- **The beam (Dec 6 2026)** — a **Border Beam** (Magic UI, `data-component`) travels the edge of the
  video, and **only** while a session is actually open. It is the one moving thing on the page, and
  it means exactly one thing: he is on, and the month's minutes are running.
- **Full-bleed face on a phone (Dec 6 2026)** — a talking head is the whole point of this agent, and
  on a 390px screen a letterboxed one inside a padded panel is a postage stamp. While he is live the
  stage breaks out of the page padding, fills the width at 3:4 and crops the frame's empty edges
  (`object-fit: cover`). Only while live — an empty black full-bleed box would be a hole in the page.
- **He can wear your own face (Dec 7 2026)** — on the API agent's start screen, before you press
  anything: upload a photo and Anam builds an avatar from it, which is then the face that answers.
  Every Anam plan includes this, the free one too (ten builds a day). The photo passes straight
  through to Anam and is never written here — Anam returns an id and its own hosted still, and the
  id is what the session uses, so there is no second copy of anybody's face to leak. Building takes
  about a minute, so it polls and says how it's going rather than freezing; `videoUrl` turning from
  null into a URL is the only "finished" signal Anam gives. A refused photo says *which* thing to
  change — too wide a crop, a moderation block, an unreadable image each get their own line,
  because collapsing them into "upload failed" throws away the useful half of the answer. The
  gallery of faces already in the account is one press away, and the chosen face outranks the
  gallery's first for every session after.
- **Redesigned to the house standard (Dec 7 2026)** — the owner's words were "this website looks
  scary and boring", and both halves were fair. The page now opens with a real title, a **Feature
  Rail** naming the five things it does in words, and glass panels over a slow-moving light with
  grain. Nothing on the page is under 15px any more (those 10px uppercase labels were the single
  biggest reason it read as unfriendly), every button is 56px, every tap target 44px, and there is
  exactly one filled accent action per screen. The agent cards are Magic UI's Magic Card, so the
  pointer lights the one it's over.
- **A missing voice is its own answer** — Anam refuses a session that has a face and no voice
  (400 `avatar_only_requires_integration`). That is now checked before the call and said as
  "he has a face but no voice yet", instead of arriving as "couldn't start a session".
- **One paste and he talks (Dec 7 2026)** — the key goes into a box on the page itself, not into a
  hosting dashboard. Paste it, press Save and start, and the next press opens a session: no
  environment variable, no redeploy, no second place to remember. It is kept server-side
  (`server_docs`, service role only) and read only by the route that calls Anam; the page is told
  nothing but its last four characters, so which key is in use is visible and the key itself is
  not. `ANAM_API_KEY` still wins when the host sets one, and then the box is replaced by one line
  saying there is nothing to paste. "Use a different one" forgets the saved key. The paste is
  forgiving on purpose: a whole `ANAM_API_KEY="…"` line, smart quotes or a trailing newline all
  read as the key, and the three common wrong pastes — the URL of the keys page, something with a
  space in it, something far too short — each say which mistake it was.
- **Demo mode** — with no key at all the API card reads "not set up", says in plain words what to do
  and why it is free, and shows the paste box. With a key but an empty gallery it says that instead,
  and offers the Connections page, because that is an Anam Lab problem and not a missing key. The
  other two agents are unaffected either way.

### Gemini Live Avatar (Dec 7 2026)

Asked for as "also make a another agent using gemini live", with a written brief. The three
existing agents were left exactly as they were.

- **Google's own Live Avatar, through Vertex AI** — not the Developer API, which does not serve
  it. One WebSocket to
  `wss://{region}-aiplatform.googleapis.com/ws/google.cloud.aiplatform.v1.LlmBidiService/BidiGenerateContent`,
  model `gemini-3.8-live`, named once in `gemini.ts` (`LIVE_MODEL`) so a later model is one edit.
- **The browser never holds a private key.** A browser cannot set a WebSocket `Authorization`
  header, so `/api/realtime-agent/gemini/session` signs an RS256 JWT with `node:crypto`, swaps it
  at `oauth2.googleapis.com` for a one-hour access token (cached server-side), and hands the page
  only that token and the setup frame. No Google SDK is installed for this.
- **Paste the service-account JSON into the page** — same one-way door as the Anam key:
  `/api/realtime-agent/gemini/key` stores it in `server_docs` and answers with the service
  account's **email, project and region only**, never the key. `GOOGLE_SERVICE_ACCOUNT_JSON` in the
  environment still wins.
- **Speech to speech, with interruption** — PCM16 at 16 kHz goes up from an AudioWorklet;
  Google's reply comes back as fragmented MP4 with the audio muxed in, fed to the `<video>` through
  MediaSource. Talking over him interrupts him, because Google's own VAD does that, not a button.
- **Upload a photo and he wears it** — PNG or JPEG, portrait, at least 704 × 1280, under 5 MB,
  checked in the browser against its real pixel dimensions before anything is sent, because a
  photo refused here beats a socket that closes on its size. Sent as
  `avatar_config.customized_avatar.image_data`.
- **When Google refuses the face, the page says so.** Custom avatars are allowlisted ("only
  available to select customers"), and confirmed so on the owner's own project. Google says which
  it is in the close REASON — "Current project is not allowlisted for customized avatar feature."
  — not in the code, which is 1007 either way; `blockerFromClose(code, reason)` reads the reason
  first and turns it into a sentence on the page. **It never quietly swaps in a stock face** — the owner's brief said so, and that is the
  one behaviour here worth protecting.
- **The camera and the screen, toggled mid-session** — one JPEG a second at 768 × 768, started and
  stopped from two labelled buttons on the video without restarting the session.
- **Transcripts** — both sides' text, fragments joined (`mergeLine`), under the video in the same
  place the other agents' conversation appears.
- **The meter, on screen, while it spends** — this session's estimate, what an hour at this rate
  would be, today's total, every session's total, and the seconds until Google's own cap ends it.
  Per-session history is kept in `.realtime-agent-gemini-usage.<uid>.json`, **per account**, apart
  from the other agents, which have no usage file because they have no usage to record.
- **A spending limit, enforced here** — "Stop at $" ends the session when the estimate reaches it,
  warning at 80 %. It is remembered in `localStorage`, so it outlives the tab.
- **Estimates are labelled estimates, in a sentence on the page.** The rates are Google's
  published per-minute prices ($0.005 audio in, $0.018 audio out, $0.002 video in) multiplied by
  seconds counted in the browser. Nothing here reads a billed figure back from Google, and the
  note says the Cloud bill is the real one.
- **The confirm gate is back, for this agent only** — `needsConfirm` is `billed === true`, and
  `gemini-live` is the only agent it is true for. Switching to it asks first, quoting the rate; the
  the others switch on a click. While the gate is up it is the only thing on screen, so the page
  still has exactly one `data-primary`.
- **Google's own session caps are shown before they bite** — 15 minutes audio-only, **2 minutes
  with video**, ~10 minutes a connection (`LIMITS` in `gemini.ts`), counted down in the meter.

### Five from the Features panel (Dec 7 2026)

- **Drop a photo anywhere on the page and he wears it** — not a drop target you have to find: the
  whole page takes it, and the dashed panel only appears while a file is actually over it. The
  file is **kept, never swallowed**: drop one on the Local agent, which cannot wear a
  photograph, and the page says so and offers to carry it to the API agent — free, not the billed
  one, because nudging someone towards spending is exactly what the gate exists to stop. Drop one
  on an agent that is not set up yet and it says "it's kept until then" rather than claiming it
  was sent. Pure rules + 12 tests in `src/lib/realtime-agent/drop.ts`.
- **Shine Border on the agent you picked** (`@magicui/shine-border`) — which card is selected is
  said by its own moving edge, not by a tint you have to compare against its neighbours. Still
  under `prefers-reduced-motion`: the edge stays lit, it just stops travelling.
- **Animated Circular Progress on the cost meter**
  (`@magicui/animated-circular-progress-bar`) — the ring measures whichever of the two actually
  matters: **your own spending limit** if you set one, otherwise **the session Google is about to
  end**. The middle of the ring prints the money or the seconds, not a bare percentage, because
  "41" in the middle of a cost meter means nothing.
- **The transcript follows the talking** — the line being said out loud is lit while it is said
  (`data-live`), and the box scrolls to it **only when you are already at the bottom**. Scroll up
  to re-read something and it leaves you there instead of yanking you back mid-sentence.
- **One glance at what each agent costs** — every card carries a cost chip in the same place:
  "Free, always" · "Free — your own GPU" · "Free — 30 min a month" · "About $1.38 an hour", each
  with an icon as well as a colour. Every agent has one, including the free ones: a cost line
  that appears only on the agents that charge teaches nothing, because the silence on the others
  reads as "unknown", not as "free". `agents.test.ts` holds that rule.

- **Your own face, with Google's eyes (Dec 8 2026)** — the fifth agent, and the answer to the one
  thing the Gemini agent cannot do. Google will not put the owner's own face on a Live Avatar
  without the custom-avatar allowlist, so this agent **does not ask Google for a face at all**:

  ```
  microphone ──> Gemini Live ──> PCM audio ──> Anam ──> the owner's face
  camera/screen ──┘                              lip-synced to that audio
  ```

  `response_modalities: ["AUDIO"]` and **no `avatar_config` key whatsoever** — that absence is the
  feature, and `combo.test.ts` asserts it. The allowlist only ever gated Google *rendering* a
  face; nothing gates the audio, and nothing gates Anam. Measured against Google on 2026-12-08, on
  the very project that refuses the custom photo: `setupComplete`, 13 audio chunks,
  `audio/pcm;rate=24000`, transcript "Hello, how are you today?".

  The join is luckier than it deserved: Google emits 24 kHz mono signed-16 PCM, which is Anam's
  own native rate, so **nothing is resampled**. Anam takes it through
  `createAgentAudioInputStream` under `enableAudioPassthrough: true` — their words, "Anam renders
  an avatar that lip-syncs to audio you provide, without using Anam's own AI or microphone input".
  The rate is read from the mime Google actually sends rather than assumed (`rateFromMime`),
  because the whole failure mode is silent: a wrong rate errors nowhere and lip-syncs a chipmunk.

  Files: `combo.ts` (pure, 27 tests), `useCombo.ts` (the only place the two halves meet),
  `/api/realtime-agent/combo/session` (mints both tokens in one call and names which half is
  missing when one is). It wears the **same stored face** as the API agent, so a photo dropped on
  either one is worn by both, and its Vertex spend lands in the same ledger and the same meter.

- **The photo box on the fifth agent's ready screen (Dec 8 2026)** — the agent is called *your
  own face*, and on the day it shipped there was no way to give it one from its own screen. The
  picker only appeared when Anam listed **no** face at all; with a stock face on file the screen
  said "Ready — he'll wear Mia" and stopped there, so the one thing the agent is for was two
  agents away. Now the same `AnamFacePicker` the API agent uses sits on the ready screen, above
  Start, and the heading says which it is: **"Ready — but that's a stock face"** against
  **"Ready — he'll wear your face"**, with `comboFaceLine()` naming the face and what to do
  about it (pure, 4 tests). It writes the same stored face, so a photo added here is worn by the
  API agent too, and `recheck()` flips the heading the moment Anam finishes building it.

- **How he sounds, before Start (Dec 14 2026)** — the owner put a woman's photo on and heard a man.
  The cause was two lines: the page never sent a voice, so Google used `"Puck"`, and the shared
  prompt said "You are Alex". Now the ready screen (the owner's pick of three coded mockups, #3)
  shows eight of Google's 30 prebuilt voices as tiles — four that sound female, four male, the
  rest behind **More voices** — each with its own ▶ that plays a few seconds of it
  (`/api/realtime-agent/voice/sample`, Google's speech model with the same voice names, a fraction
  of a cent, cached by the browser for a month), so a voice is heard before a billed session is
  opened on it. The chosen tile carries Aceternity's Glowing Effect (`data-component`). The choice
  is kept on the server (`.realtime-agent-voice.json`, `/api/realtime-agent/voice`) so the phone
  and the laptop agree, and the session route only ever puts a listed name into Google's setup
  frame (`cleanVoice`). Pure rules + tests in `src/lib/realtime-agent/voices.ts`.
- **The photo picks the first voice** — when a face is built or a ready-made one is picked, the
  photo check (below) says whether it reads as a woman or a man and the voice follows (`Kore` or
  `Puck`; "unsure" keeps the old default and says so). A voice tapped by hand is kept for that face
  — a re-check never undoes it — and a new face gets a new pick (`mayAutoPick`). The line under
  the tiles says which it was: "picked from your photo" or "your pick".
- **Accents on request** — the own-face agent has its own prompt now (`OWN_FACE_SYSTEM` in
  `combo.ts`), not Alex's: no fixed name, and "talk in a southern accent" (British, Australian,
  slower, softer, a character…) is done at once and kept until asked otherwise, as a believable
  accent rather than a caricature. A different *voice* (a man's for a woman's) can't change inside
  a session — the prompt says so and points at the start screen, rather than pretending.
- **A photo check before the face is built** — Anam's own guidance is a neutral face with the
  mouth closed, at least 1152 × 1152, head-shoulders-chest, plain background, no hands; the
  owner's first photo was a smile, and the mouth came out wrong. `AnamFacePicker` now measures the
  size in the browser and sends a 512 px copy to a picture model
  (`/api/realtime-agent/photo/check`) that reads the smile, open mouth, crop, background, hands and
  face count. A clean photo goes straight on; one worth fixing waits with each reason as a badge
  and its button: **Fix it** squares it from the top and scales it to 1152 in the browser, **New
  photo** asks for another, and **Build it as it is** still works. With no picture model it says
  the smile and crop weren't checked rather than showing a pass. On the own-face ready screen the
  face is shown large (3:4) with the badges pinned over it; the checks are remembered per face on
  that device (words only). Pure rules + tests in `src/lib/realtime-agent/photoCheck.ts`.

- **The Local agent can wear your own face (Dec 14 2026)** — Anam only builds from one photo, so a
  real likeness went where real footage already works: LiveTalking plays the source video and
  redraws only the mouth. Under the Local agent's stage, **Use my own video** takes a 15–30 s clip
  (5–60 s accepted, 200 MB max) straight from the browser to the PC helper on `127.0.0.1` — never
  to this site's server — which normalises it (540×960, 25 fps, ≤ 30 s), runs LiveTalking's
  `genavatar.py` into a side folder (`own_face_new`, so a failed build never breaks a working face),
  refuses a clip where fewer than 60 % of frames had a real face, then swaps it in as `own_face` and
  wears it. LiveTalking is stopped while it builds (the GPU) and started again after. A
  **Wear: Alex | My face** switch flips between them. Helper routes `POST /face/own/status|wear`
  and the raw-body `POST /face/own/upload` (token-checked like every route; `own-face.mjs` + tests);
  page side `ownVideo.ts` (pure + tests), `useOwnVideo.ts`, `OwnVideoBox.tsx`. The own face has no
  move clips, and LiveTalking stamps its small grey name in the corner of every frame, as on Alex.
  A build measured 393 s for an 8 s clip (the face detector loading is ~200 s of it); the panel
  says 5–10 minutes. An older helper answers 404, and the panel says to restart it once.

## Must keep working

- **The fifth agent's ready screen always offers the photo box**, whatever face is on file. A
  stock face must never read as the owner's: the heading says "that's a stock face" until a photo
  of theirs has been through Anam.
- Opening the app with no keys set shows every agent card and never a blank panel or a crash.
- **The uploaded photo is never stored here.** It goes to Anam, and a 512 px copy goes to the
  picture model in the one photo-check request (Dec 14 2026, for the voice pick and the smile
  check). A route that writes it to disk, to Storage or to a database is the bug — and so is a
  full-size copy sent to the model.
- **The own-face agent never speaks a voice that isn't in `VOICES`**, and never says it is Alex.
  `voices.test.ts` pins both.
- **A voice tapped by hand survives a re-check of the same face**; only a new face gets a new
  automatic pick.
- **A photo with nothing read is never shown as passed** — the "weren't checked" line stays.
- **The owner's video never leaves the PC.** The upload goes from the browser to the helper on
  `127.0.0.1`; a route on this site that accepts it is the bug. A failed build must leave the
  working `own_face` (and `alex_live`, always) untouched.
- **Nothing on the page is under 15px, and nothing tappable is under 44px.** Those two counts are
  what the owner feels as "scary"; they were zero on Dec 7 2026 and must stay zero.
- **Exactly one `data-primary` per screen.** Two filled accent buttons means neither is the action.
  The Gemini gate is why the stage is hidden while it is up: both would otherwise offer a Start.
- **A refused custom avatar is never replaced by a stock one.** If Google blocks the photo (close
  or the project has no Live Avatar access at all, the page says which — from the close reason,
  because the code is 1007 for both — and offers no face.
  Substituting Google's built-in avatar silently is the bug, and it is the owner's own rule.
- **The fifth agent never sends `avatar_config`.** That absence is the only reason it opens on a
  project with no custom-avatar allowlist. Adding one back — even "just to try the built-in
  face" — turns the one agent that can wear the owner's face into a fourth copy of the one that
  cannot. `combo.test.ts` fails if `customized_avatar` appears anywhere in its setup frame.
- **The Anam stream's sample rate is read, never assumed.** It comes from the mime on Google's own
  audio chunk. Hard-coding it is how the face ends up lip-syncing a chipmunk, and nothing in the
  stack reports an error when it happens.
- **Anam gets no brain on that agent.** No `llmId`, no `systemPrompt` in its token request: Google
  holds the system prompt and Anam is handed finished audio. A prompt there is a second
  personality, and an `llmId` is a second brain answering over the first.
- **The Google service-account JSON goes one way.** `/api/realtime-agent/gemini/key` answers with
  the account email, project and region. A GET that returns the key, or an error that passes
  Google's own message through (it names the project, the key and the caller), is the bug.
- **`agents.test.ts` names the one billed agent.** The list used to assert nothing was billed, so
  that re-marking one would have to be a decision. It now asserts the billed list is exactly
  `["gemini-live"]` — a second one is still a decision, not a slip.
- **Every agent card has a cost chip.** Three say free, one says the rate. A card with no cost
  line is the bug — the silence is read as "unknown", which is the thing this was built to fix.
- **A dropped photo is never silently discarded.** Wrong file type, wrong agent, agent not set up:
  each says which, and a photo that cannot be used yet is kept until it can be.
- **Gemini's usage is its own file.** `.realtime-agent-gemini-usage.<uid>.json`, per account, and
  never mixed with the other agents' state.
- **The Anam key goes one way.** `/api/realtime-agent/anam/key` answers with `set`, `source` and the
  last four characters, and never the key. A GET that returns the key is the bug: this page is the
  one place it could leak from.
- **`ANAM_API_KEY` in the environment keeps winning** over a pasted one (`anamKey()` reads env
  first). A host that already sets it must behave exactly as it did before the box existed.
- **A host that cannot save a key says so.** With no service-role key there is nowhere to keep it,
  and the save answers with what to do instead — never a silent success that loses the paste.
- **Nothing in `AGENTS` is marked `billed`** (`agents.test.ts` asserts the list is empty). The flag
  is kept rather than deleted because it is what the confirm gate would read the day something
  does cost; marking one again must be a decision, not a slip.
- **No cron, and nothing that can start a pod.** `vercel.json` has no `crons` block, the middleware
  exempts no realtime-agent path from login, and `src/lib/realtime-agent/pod.ts` and its routes are
  gone. Anything that reintroduces a per-minute server job here should be questioned: the session
  cap on Anam's side is what replaced it.
- Leaving the page, switching agent, or a minute with nobody talking ends the Anam session.
- **The minutes count may never block a free session.** Every read and write in
  `server/minutesStore.ts` swallows its own errors: a host with no service-role key cannot count,
  and being unable to count is not a reason to refuse someone a conversation that costs nothing.
  An unreadable document counts as unused.
- **A session's seconds are reported even when the page is closed mid-call** — `keepalive` on the
  fetch, `navigator.sendBeacon` behind it, and the POST route parses a beacon's plain-text body. A
  beacon that never arrives costs the estimate one session, not the page.
- The minutes figure and the quiet countdown are both `tabular-nums`: a number that reflows as it
  counts is a number nobody can read.
- `ANAM_API_KEY` is read only on the server. The browser gets the minted token and never the key,
  and a failed Anam call never echoes Anam's own message back (it can carry account detail, and it
  would not tell the owner what to do anyway).
- A session token is minted per Start press, lives 5 minutes, and may start at most 3 sessions —
  the SDK retries a failed start up to three times, and each retry spends one.
- The Local agent card shows the avatar LiveTalking is **actually** serving, read from
  `/api/admin/config` — never a guess. This app is a window onto agents that already exist, so it
  does not get to assume which face is running; if it is LiveTalking's bundled
  `wav2lip256_avatar1`, the card says so in amber, because serving the project's demo face instead
  of the owner's is a mistake worth seeing.
- With LiveTalking running on this PC, picking the Local agent streams its face and a typed line
  is spoken with lip sync. Verified 2026-11-25 against `C:\dev\livetalking` started the way Jarvis
  starts it — `--model wav2lip --avatar_id alex_live --modelres 256 --customvideo_config
  data/alex_moves.json` — so it is Alex with his six moves, not the demo avatar:
  `edge tts time:1.3212s`, `tts audio stream 24000: (99072,)`, `infer fps:43.32`,
  `final fps:25.06` — above the 25 fps real-time floor the project sets.
- With the face stopped and the PC just restarted: opening the app wakes Alex, speaking to him gets a
  spoken, lip-synced answer, and a second sentence works without pressing anything. Verified
  2026-11-30 in Chrome by recording his voice and transcribing it back: it matched the reply word for
  word. First sound 3.8–5.7 s after the person stops speaking.
- He is never cut off by his own reaction, and the mic never opens on his last word
  (`src/lib/live-face/quiet.ts`).
- A sentence never goes missing: his voice is Phonon on this PC, with the online voice (which
  sometimes returns nothing) only as the net, asked twice.
- Switching away from the local face hangs up: `faceBase` goes null and `useFace` closes the
  peer. Switching away from the API agent ends its session the same way, through `useAnam`'s own
  effect, so nothing hangs up by hand.

## Requested

- Asked for on 2026-11-29: "i should be able to talk and it responds back", for this, the Chat face
  and the TikTok Live agent. Done 2026-11-30.
- Asked for on 2026-12-07 through the Features panel, and built the same day: drop a photo
  anywhere · Shine Border on the picked agent · Animated Circular Progress on the cost meter ·
  a transcript that follows the talking · one glance at what each agent costs.
- Asked for on 2026-12-07: "make the api agent so users can upload a image of the avatar that they
  want to use on startup" — done the same day. And "also make a another agent using gemini live" —
  built the same day, **unverified**: see Known limits.
- Asked for on 2026-12-08: "yes u can try to build that combo as a 5th agent so u dont break or
  mess up any of the others u have built" — built the same day as `own-face`. The other four were
  left alone apart from one shared extraction (`pcm.ts`, below).
- Asked for on 2026-12-12/14: "Can I change the voice? … automatically know if it's a male or female
  by the image … or pick from a dropdown … hear the voice before starting", "can u talk in a
  southern accent", and the face "looks a little different … the smiles and mouth is wrong" —
  built 2026-12-14 from mockup #3 (voice tiles with samples, voice from the photo, accents on
  request, the photo check). Anam has no video-built avatar, so the 15-second-video likeness went
  to the Local agent instead — built the same day (Use my own video).
- Asked for on 2026-11-25 as "all my agents in 1 place … it has to confirm to
  start the runpod agent because it charges me".

## Known limits, honestly

- **The whole Gemini agent is unverified against Google.** It was built from Google's Live API and
  Live Avatar documentation, and every piece of it typechecks and is unit-tested
  (`gemini.test.ts`, over the socket URL, the setup frame, the photo rules, the cost maths and the
  close mapping). **A session has now opened.** Measured against Google on Dec 8 2026, on project
  `n8n-telegram-agent-467301` with billing attached: the socket opens, the setup frame is accepted
  and Google replies `{"setupComplete":{"sessionId":"…"}}` with the built-in face "Ben". So the
  URL, the setup frame's shape, `avatar_config` sitting beside `generation_config`, the model path
  and `response_modalities:["VIDEO"]` are all confirmed correct. Microphone audio and the
  transcripts were confirmed on Dec 8 2026 too (see the next bullet). What is still unproven is
  the **fragmented-MP4 playback** — the half that puts Google's own avatar on screen — and the
  meter's seconds. Treat those as written-and-plausible, not working.
- **The camera and the screen were BROKEN, by a one-word mistake, and it blamed the allowlist.**
  Found on Dec 8 2026 while proving the fifth agent could see. Frames were going up as
  `realtime_input.media_chunks`, which is how the microphone sends audio — and Vertex reads
  media_chunks as audio, so a JPEG in there closes the socket:

  ```
  1007 "Unsupported realtime_input.audio mime_type 'image/jpeg'; use audio/pcm;rate=<hz>."
  ```

  So pressing **Show him the camera** ended the session. Worse, 1007 with no allowlist words in
  the reason fell through to the close-code fallback and reported *"this project isn't allowed to
  use Live Avatars yet"* — the second time in one day that a malformed request was dressed up as a
  permission problem. Both are fixed: frames go in `realtime_input.video` as a single object (a
  list is refused outright — "Proto field is not repeating"), through the tested `videoFrame()`
  helper, and `blockerFromClose` now returns null for a reason that names a mime type or invalid
  JSON rather than guessing at the allowlist.

  **With that shape it genuinely sees.** Measured: three JPEG frames streamed on
  `realtime_input.video` and the question asked on `realtime_input.text`, answer — *"I see a
  close-up portrait of a young man with a facial scar above his right eye."* That was
  `public/ai-live-studio/alex.jpg`. Asking via a `client_content` turn instead gets *"I cannot see
  the picture you shared"*, so the question has to go on the same realtime channel as the frames.
  Microphone audio was proven in the same pass and is accepted both ways — `media_chunks` and
  `realtime_input.audio` each answered — so the hooks now use the canonical `audio` field.
- **Billing is what Live Avatar was waiting for, and the error never says so.** Before a billing
  account was attached, every generative publisher model answered 404 "not found or your project
  does not have access to it", while plain Vertex (`datasets`, `endpoints`) answered 200 and the
  service account's token minted fine. That split — ordinary Vertex working, generative models
  404ing — is the signature, and nothing in the message names billing. This is step 2 of the
  walk-through in `keySetup.ts`. It also means the project really can be charged: this is the only
  agent on the page that costs money.
- **The custom-avatar allowlist is real, and it is separate.** Confirmed in Google's own words the
  same day, with billing live and a correctly sized 704x1280 PNG: the socket closes with
  `"Current project is not allowlisted for customized avatar feature."` So the built-in faces work
  on an ordinary paid project today and the owner's own photo does not. There is no public request
  form; it goes through Cloud sales or support.
- **That refusal arrives as close code 1007, NOT 1008.** This was written the other way round from
  Google's docs, and it was wrong in the way that matters: reading 1007 alone said "this project
  isn't allowed to use Live Avatars yet" at the exact moment Live Avatars were working and only
  the photo was refused — sending the owner to ask Google for access they already had. The code
  cannot tell the two apart. `blockerFromClose(code, reason)` now reads the REASON first and falls
  back to the code only for a close that carried none.
- **The meter's figures are estimates, always.** Seconds are counted in the browser and multiplied
  by published rates. A dropped frame, a reconnect or a Google-side rounding difference will make
  the Cloud bill differ. The page says this; nothing here should ever be presented as billed.

- **The Anam side is not yet verified against a real session.** Everything here was built from Anam's
  own docs and the SDK's type definitions (`@anam-ai/js-sdk@4.30.1`, read in `node_modules`, not
  guessed): `createClient`, `streamToVideoElement`, `talk`, `interruptPersona`, `stopStreaming`
  and the event names all exist as used. What has **not** happened is a session actually opening,
  because no key had been added when it was built. Until one has, treat the free-plan figures,
  the gallery shapes and the first real conversation as unconfirmed.
- **What the rented pod cost to learn: about $1.59**, over Dec 4–6 2026. It did work in the end —
  a 4090 in US-IL-1 answered out loud on Dec 6 — but a pod that takes 17 minutes to say its first
  word, and charges for a drive in between, is the wrong shape for an agent you talk to for a
  minute. The code is in the history if it is ever wanted.
- **The RunPod side is gone, and that was the point.** With the owner's say-so on Dec 6 2026 the
  pod and both network volumes (30 GB EU-RO-1 and 60 GB US-IL-1, together about $6 a month whether
  or not anything ran) were deleted, leaving $8.40 of credit sitting in the account. Their own
  `LiveAvatar-Agent-Pro` pod was left alone. Nothing in this app can create a pod or a drive now.
- **The registry components are no longer all behind a click.** As of Dec 7 2026 the page carries
  five on a cold load — four `magicui/magic-card` and one `magicui/shine-border` on the picked one
  — and up to seven once the Gemini agent is open (`magicui/number-ticker` and
  `magicui/animated-circular-progress-bar` on the meter). `magicui/border-beam` still only appears
  while a session is live, which is the point of it.
- **He hears through this PC or the browser**, not through Anam: speech recognition stays with
  LiveTalking on this PC when it runs, else the browser's own. Anam's own input audio is switched
  off on purpose.
- **The free plan is one conversation at a time** and caps a single conversation at 3 minutes.
  On the fifth agent that cap is the binding one: it is shorter than Google's ten-minute
  connection limit, so `comboCapSec` takes the smaller of the two rather than promising Google's.
- **The fifth agent ran end to end on 2026-12-08 — here is exactly what was measured, and what
  was not.** A real browser session opened both halves together: Anam's face live at 1152x768
  with both tracks playing, Google's socket up, the cap counting down from 180 s (Anam's free
  conversation limit, correctly the smaller of the two). Spoken input produced
  `You: Hello. Can you hear me? Please introduce yourself in one short sentence.` and
  `Your face: Yes, I can hear you perfectly; I am Alex, your AI assistant.`, with the face
  visibly mid-word in a screenshot — so Google's PCM really does drive Anam's lips, the
  passthrough stream accepted `pcm_s16le` at the rate read off Google's mime, and
  `enableAudioPassthrough` coexists with `CUSTOMER_CLIENT_V1` (this agent sends no `llmId`,
  which is what both of Anam's passthrough examples do). The camera was proven on the same
  session: shown a canvas, the agent answered *"I see the word 'BANANA' written in white letters
  below a solid red circle"* — which is the `realtime_input.video` fix working on the real path.
  **Caveat on how it was driven:** the Browser pane blocks device capture, so the microphone and
  camera were synthetic — a `MediaStreamDestination` fed WAV from this repo's own `/api/tts`, and
  a `captureStream()` canvas. The pipeline above the devices is therefore fully exercised, but
  **a real microphone and a real webcam have not been through it**, and neither has barge-in
  (`interruptPersona`), which needs someone talking over the answer. Those are a ten-second check
  for the owner, not a rebuild.
- **`pcm.ts` is shared by the Gemini and combo agents.** The three audio conversions
  (`toPcm16`, `toBase64`, `fromBase64`) were lifted verbatim out of `useGeminiLive.ts` on
  2026-12-08 rather than copied, because every one of them fails silently when wrong — a missed
  clamp is a click, a wrong rate is a chipmunk, an unchunked base64 throws only once somebody
  talks for more than a second. One copy, nine tests.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/realtime-agent` — owner's sign-in
- `src/app/api/realtime-agent/`
- `src/components/realtime-agent/`
- `src/lib/realtime-agent/`

### Sign-in & who can use it

- _No sign-in code of its own; the hub middleware decides access (see routes below)._

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST PUT DELETE | `/api/realtime-agent/anam/avatar` | owner's sign-in |
| GET POST DELETE | `/api/realtime-agent/anam/key` | owner's sign-in |
| GET POST | `/api/realtime-agent/anam/minutes` | owner's sign-in |
| GET POST | `/api/realtime-agent/anam/session` | owner's sign-in |
| GET POST | `/api/realtime-agent/combo/session` | owner's sign-in |
| GET POST DELETE | `/api/realtime-agent/gemini/key` | owner's sign-in |
| GET POST | `/api/realtime-agent/gemini/session` | owner's sign-in |
| GET POST | `/api/realtime-agent/gemini/usage` | owner's sign-in |
| POST | `/api/realtime-agent/photo/check` | owner's sign-in |
| POST | `/api/realtime-agent/talk` | owner's sign-in |
| GET POST | `/api/realtime-agent/voice` | owner's sign-in |
| GET | `/api/realtime-agent/voice/sample` | owner's sign-in |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/realtime-agent/server/faceStore.ts`, `src/lib/realtime-agent/server/geminiStore.ts`, `src/lib/realtime-agent/server/geminiUsage.ts` +3 more

### Keys & outside services

- `AI_VISION_MODEL` — `src/app/api/realtime-agent/photo/check/route.ts`
- `ANAM_API_KEY` — `src/lib/realtime-agent/server/keyStore.ts`
- `ANAM_AVATAR_ID` — `src/app/api/realtime-agent/anam/session/route.ts`, `src/app/api/realtime-agent/combo/session/route.ts`
- `ANAM_VOICE_ID` — `src/app/api/realtime-agent/anam/session/route.ts`, `src/app/api/realtime-agent/combo/session/route.ts`
- `GOOGLE_CLOUD_LOCATION` — `src/lib/realtime-agent/server/geminiStore.ts`
- `GOOGLE_CLOUD_PROJECT` — `src/lib/realtime-agent/server/geminiStore.ts`
- `GOOGLE_SERVICE_ACCOUNT_JSON` — `src/lib/realtime-agent/server/geminiStore.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/realtime-agent/photo/check/route.ts`

### Tests

- `src/lib/realtime-agent/agents.test.ts`
- `src/lib/realtime-agent/anam.test.ts`
- `src/lib/realtime-agent/avatar.test.ts`
- `src/lib/realtime-agent/chime.test.ts`
- `src/lib/realtime-agent/combo.test.ts`
- `src/lib/realtime-agent/drop.test.ts`
- `src/lib/realtime-agent/gemini.test.ts`
- `src/lib/realtime-agent/key.test.ts`
- `src/lib/realtime-agent/liveConfig.test.ts`
- `src/lib/realtime-agent/minutes.test.ts`
- `src/lib/realtime-agent/ownVideo.test.ts`
- `src/lib/realtime-agent/pcm.test.ts`
- `src/lib/realtime-agent/photoCheck.test.ts`
- `src/lib/realtime-agent/talk.test.ts`
- `src/lib/realtime-agent/voices.test.ts`
<!-- code:end -->
