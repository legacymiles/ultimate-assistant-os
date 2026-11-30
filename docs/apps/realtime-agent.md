# Realtime Agent

Route: `/apps/realtime-agent` · Category: AI · Live

Record reviewed: 2026-11-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- realtime-agent "what to change"`.

## What it does

One switchboard for the owner's three talking agents, so they are picked from a single screen
instead of three different places. Two are free and one is a rented GPU that bills by the hour,
and the whole screen is arranged around that asymmetry: the paid one is the only thing behind a
gate, and once it is running the money is the loudest thing on the page.

| Agent | What it is | Cost |
|---|---|---|
| 3D agent | new-jarvis's Three.js face (`AvatarScene`, `variant="hero"`) | free, always there |
| Local agent | Alex, live: LiveTalking on the owner's PC, `127.0.0.1:8010`, wav2lip256 at ~25 fps on the 3050. **Opens with the page and wakes up by itself** | free |
| RunPod agent | the same LiveTalking with the MuseTalk backend on a rented RunPod GPU | **billed hourly** |

Both photoreal faces are reached over WebRTC through the existing `LiveTalking` client in
`src/lib/ai-live-studio/livetalking.ts` — the one AI Live Studio already uses — pointed at either
localhost or the pod's reported address. Nothing about an agent is re-implemented here; this app
is the switch, the gate and the meter.

The pod image this app starts is built in the LiveTalking checkout, at
`C:\dev\livetalking\deploy\runpod` (Dockerfile, entrypoint, model fetcher and deploy notes).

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
- **The confirm gate** (the point of the app) — choosing the RunPod agent opens a modal that
  quotes RunPod's own reported rate, what an hour would cost, and what the idle auto-stop caps the
  damage at. It says out loud that billing starts when the pod starts, not when you talk to it.
  Nothing is called until "Start it and bill me". If RunPod has not reported a rate, the dialog
  says so rather than showing a confident `$0.00`.
- **The meter** (`data-standout`) — exists only while the pod is actually billing, and while it
  exists it owns the page: dollars spent this session at 28px in JetBrains Mono with tabular
  figures, elapsed time, the rate, and a countdown to the idle stop. It **stays visible after
  switching back to a free agent**, because a pod you forgot about is exactly how this gets
  expensive.
- **Stop** — red, in the meter, never behind a menu, one press. On success it also drops the
  selection back to the 3D agent so the stage is not left pointing at a dead pod.
- **Idle auto-stop** — 5 / 15 / 30 / 60 minutes quiet, default 15, chosen in the gate. The browser
  sends a keepalive every 60s while the tab is visible; the **server** re-checks the idle window on
  every status poll and stops the pod itself, so a closed tab cannot leave a GPU running. "Never"
  is deliberately not an option.
- **Nothing destructive is reachable** — RunPod's stop (`POST /pods/{id}/action {"action":"stop"}`)
  frees the GPU and keeps the `/workspace` volume; terminate (`DELETE /pods/{id}`) destroys the
  volume and with it the MuseTalk weights and the avatar. They are one word apart in the API, so
  `src/lib/realtime-agent/pod.ts` exports no terminate, delete or destroy at all, and a test
  asserts the module surface never grows one.
- **Owner-only, fail-closed** — the app and its route are not in any PUBLIC list, so `routeAccess`
  defaults them to `"owner"` and the middleware answers 401/403 before the handler runs. This
  matters more than usual: the endpoint can spend the owner's money.
- **The 3D stage survives a resize** — React Three Fiber measures its container once, at mount, and
  never re-measures; a resize after load (rotating a phone, or any width change) otherwise leaves a
  blank canvas until an unrelated reflow. So the canvas mounts two frames late, its box is a fixed
  300px at **every** breakpoint rather than a percentage, and a `ResizeObserver` remounts it on a
  real size change. Do not "simplify" any of those three back: each one on its own reproduces a
  blank stage. Verified at 1440px and 390px, and across a live resize between them.
- **Demo mode** — with no `RUNPOD_API_KEY` / `RUNPOD_POD_ID` the RunPod card reads "not set up" and
  the stage names the exact variables to set and where the deploy files are (R4). The other two
  agents are unaffected.

## Must keep working

- Opening the app with no keys set shows three cards and never a blank panel or a crash.
- Selecting the RunPod agent **always** opens the confirm gate first, and dismissing it starts
  nothing and bills nothing.
- While the pod bills, the meter is visible on every agent — not just the RunPod one.
- Stop is reachable in one press whenever the pod is billing.
- `pod.ts` exports no terminate/delete/destroy (`pod.test.ts` asserts this).
- A failed RunPod call explains itself in plain English — rejected key, unknown pod id, no free
  GPU on the host, unreachable — and never echoes the API key.
- The money figures never render `NaN` or a bare `$0.00` for real spend (`cost.test.ts`).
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
- Switching away from a photoreal agent hangs up: `faceBase` goes null and `useFace` closes the
  peer. Stopping the pod does the same by clearing `pod.billing`, so nothing hangs up by hand.

## Requested

- Asked for on 2026-11-29: "i should be able to talk and it responds back", for this, the Chat face
  and the TikTok Live agent. Done 2026-11-30.
- Asked for on 2026-11-25 as "all my agents in 1 place … it has to confirm to
  start the runpod agent because it charges me".

## Known limits, honestly

- **The idle auto-stop needs something to ask it.** The server checks on each status poll, so it
  fires from any later visit or any open tab — but if the laptop is shut with no tab anywhere, the
  pod keeps running until something polls again. The gate says this in plain words, and RunPod's
  own console remains the backstop.
- **`lastActivityAt` is module scope**, so it does not survive a serverless cold start. A cold
  start loses the clock, not the pod: the next poll re-arms it. The guarantee is the visible meter
  and the one-press Stop, not the timer.
- **No proxy-URL guessing.** RunPod does not document a format for its HTTP proxy hostname, so
  `podEndpoint` uses only the `runtime.ports` ip:port RunPod actually reports and answers null
  otherwise. A guessed hostname would fail mid-conversation with the pod already costing money.
- **Not yet verified against a live pod.** Every RunPod path, field and action here is from the
  REST API v2 spec and `docs.runpod.io/pods/manage-pods`, and the error paths are unit-tested
  against a fake fetch, but no real pod has been started from this app.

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
| GET POST | `/api/realtime-agent/pod` | owner's sign-in |
| POST | `/api/realtime-agent/talk` | owner's sign-in |

### Data & database rules

- _No database, storage or saved data of its own._

### Keys & outside services

- `RUNPOD_API_KEY` — `src/lib/realtime-agent/pod.ts`
- `RUNPOD_POD_ID` — `src/lib/realtime-agent/pod.ts`

### Tests

- `src/lib/realtime-agent/agents.test.ts`
- `src/lib/realtime-agent/cost.test.ts`
- `src/lib/realtime-agent/liveConfig.test.ts`
- `src/lib/realtime-agent/pod.test.ts`
- `src/lib/realtime-agent/talk.test.ts`
<!-- code:end -->
