# Realtime Agent

Route: `/apps/realtime-agent` · Category: AI · Live

Record reviewed: 2026-12-07

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- realtime-agent "what to change"`.

## What it does

One switchboard for the owner's three talking agents, so they are picked from a single screen
instead of three different places. **None of them can cost money.** That is new: until Dec 6 2026
the third was a RunPod GPU rented by the hour, and the whole screen was arranged around that one
paid agent — a confirm gate quoting a rate, a running meter, a red Stop. The owner had it removed
("remove the runpod agent on my wesite… i dont want my credits running out because i dont use
them") and replaced by Anam, an API.

| Agent | What it is | Cost |
|---|---|---|
| 3D agent | new-jarvis's Three.js face (`AvatarScene`, `variant="hero"`) | free, always there |
| Local agent | Alex, live: LiveTalking on the owner's PC, `127.0.0.1:8010`, wav2lip256 at ~25 fps on the 3050. **Opens with the page and wakes up by itself** | free |
| API agent | Alex over Anam's API (`@anam-ai/js-sdk`), up in seconds | free plan, **no overage** |

The point of the swap is the shape of the bill, not the speed. A pod charged for every minute it
was switched on — and for its 30–60 GB drive even while it was off — so forgetting about it cost
money. Anam's free plan is 30 minutes a month, 3 minutes a conversation, and has no overage at
all: run the minutes out and it refuses to start rather than reaching for a card.

**Anam does not think.** All three agents are given their words by the same hub brain
(`askAgent` → `/api/realtime-agent/talk`); Anam is handed the finished sentence and supplies a
face and a voice. That is what `llmId: "CUSTOMER_CLIENT_V1"` means in `anam.ts`.

The local face is still reached over WebRTC through the existing `LiveTalking` client in
`src/lib/ai-live-studio/livetalking.ts` — the one AI Live Studio already uses. Nothing about an
agent is re-implemented here; this app is the switch.

## Features

- **The picker** — all three agents always visible, each with its real state as a dot **and** a
  word (`ready` · `not running` · `starting` · `running — billing` · `not set up`), never a colour
  alone. Each card also says what it needs before it can answer, so none is ever silently broken.
  The billed card shows its hourly rate on its face, before it is ever selected.
- **Talking to it (Nov 30 2026)** — press **Talk to him** and just speak: he listens, thinks, answers
  out loud with his lips, and listens again, until it is pressed off or two minutes pass with nobody
  speaking (`src/lib/live-face/useTalk.ts`). The mic is shut while he thinks and talks, so he can't
  hear himself. The conversation is written under him, typing is the same turn, and **Cut him off**
  stops him mid-sentence. All three agents talk: the 3D one through the hub's or browser's voice.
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
- **The 3D stage survives a resize** — React Three Fiber measures its container once, at mount, and
  never re-measures; a resize after load (rotating a phone, or any width change) otherwise leaves a
  blank canvas until an unrelated reflow. So the canvas mounts two frames late, its box is a fixed
  300px at **every** breakpoint rather than a percentage, and a `ResizeObserver` remounts it on a
  real size change. Do not "simplify" any of those three back: each one on its own reproduces a
  blank stage. Verified at 1440px and 390px, and across a live resize between them.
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

## Must keep working

- Opening the app with no keys set shows three cards and never a blank panel or a crash.
- **The uploaded photo is never stored here.** It goes to Anam and nowhere else. A route that
  writes it to disk, to Storage or to a database is the bug.
- **Nothing on the page is under 15px, and nothing tappable is under 44px.** Those two counts are
  what the owner feels as "scary"; they were zero on Dec 7 2026 and must stay zero.
- **Exactly one `data-primary` per screen.** Two filled accent buttons means neither is the action.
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
- Asked for on 2026-11-25 as "all my agents in 1 place … it has to confirm to
  start the runpod agent because it charges me".

## Known limits, honestly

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
- **The page's two real registry components only show with the API agent picked.** Both are
  marked `data-component` (`magicui/number-ticker` on the minutes figure, `magicui/border-beam` on
  the live video), but the page opens on the Local agent (`DEFAULT_AGENT`), so a design check that
  loads the page cold and looks for one will find none until the API card is clicked, and the beam
  only while a session is open. The default was left alone on purpose: the Local agent is the one
  that works on this PC today. Changing which agent opens the page is a decision, not a tidy-up.
- **He hears through this PC or the browser**, not through Anam: speech recognition stays with
  LiveTalking on this PC when it runs, else the browser's own. Anam's own input audio is switched
  off on purpose.
- **The free plan is one conversation at a time** and caps a single conversation at 3 minutes.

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
| POST | `/api/realtime-agent/talk` | owner's sign-in |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/realtime-agent/server/faceStore.ts`, `src/lib/realtime-agent/server/keyStore.ts`, `src/lib/realtime-agent/server/minutesStore.ts`

### Keys & outside services

- `ANAM_API_KEY` — `src/lib/realtime-agent/server/keyStore.ts`
- `ANAM_AVATAR_ID` — `src/app/api/realtime-agent/anam/session/route.ts`
- `ANAM_VOICE_ID` — `src/app/api/realtime-agent/anam/session/route.ts`

### Tests

- `src/lib/realtime-agent/agents.test.ts`
- `src/lib/realtime-agent/anam.test.ts`
- `src/lib/realtime-agent/avatar.test.ts`
- `src/lib/realtime-agent/chime.test.ts`
- `src/lib/realtime-agent/key.test.ts`
- `src/lib/realtime-agent/liveConfig.test.ts`
- `src/lib/realtime-agent/minutes.test.ts`
- `src/lib/realtime-agent/talk.test.ts`
<!-- code:end -->
