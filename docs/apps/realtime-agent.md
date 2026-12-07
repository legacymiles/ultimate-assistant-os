# Realtime Agent

Route: `/apps/realtime-agent` · Category: AI · Live

Record reviewed: 2026-12-06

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
| RunPod agent | Alex in LiveTalking + MuseTalk on a rented GPU (RTX 4090 first, about $0.89/h), started from a button, stopped when you leave or go quiet for a minute | **billed by the second** |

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
- **The confirm gate** (the point of the app) — starting the RunPod agent opens a modal that quotes
  RunPod's rate (or about $0.89/h for an RTX 4090 before a pod exists), what ten minutes of talking
  cost, and the
  stop rules; it says billing starts when the pod starts, and that the first start also makes his
  saved drive (30 GB, about $2 a month). Nothing is called until "Start it and bill me".
- **The meter** (`data-standout`) — exists only while the pod is actually billing, and while it
  exists it owns the page: dollars spent this session at 28px in JetBrains Mono with tabular
  figures, elapsed time, the rate, and a countdown to the idle stop. It **stays visible after
  switching back to a free agent**, because a pod you forgot about is exactly how this gets
  expensive.
- **Stop** — red, in the meter, never behind a menu, one press. On success it also drops the
  selection back to the 3D agent so the stage is not left pointing at a dead pod.
- **It stops by itself, three ways (Dec 2 2026, the owner's rule: "when user leaves the page it should
  stop asap, or after 1 min of not talking")** —
  1. *The page:* leaving it (closing, reloading, going to another page) sends a stop with
     `navigator.sendBeacon`; and a minute with nobody talking (no speech heard, nothing typed, nothing
     said) stops it. The meter counts the seconds down.
  2. *The pod:* `tools/live-face/serve.py` in pod mode stops its own pod after `POD_IDLE_SECONDS`
     (60) with nothing said to it, through `runpodctl` or RunPod's API. Proven on this PC with a fake
     pod: a line resets the clock; silence fires the stop.
  3. *The hub:* the page says "still here" every 15 s; a once-a-minute check
     (`/api/realtime-agent/pod/tick`, `vercel.json` crons) stops a pod whose page has gone quiet for
     90 s — a closed laptop or a crashed tab. While he is still setting up the page is only
     waiting, so it gets six minutes instead (`SETUP_GONE_MS`): a browser slows a background tab's
     timers to one a minute and can freeze them, which killed a real 42-minute setup on Dec 4 2026.
     Coming back to the tab says "still here" at once as well.
- **How the pod is made** (`src/lib/realtime-agent/pod.ts`, the Music Creator pattern) — his code,
  packages, MuseTalk weights and face live on a RunPod network volume (`realtime-agent-alex`, 30 GB,
  made on the first start where a card is in stock, EU-RO-1 first: it is the data centre that had a card free in every sample). The pod is found by name
  (`realtime-agent`); a stopped one is resumed, and one whose machine has no free card is replaced
  by a new pod on the same volume. Its boot command fetches one script from
  `/api/realtime-agent/pod/boot` with a key that is new on every start (`tools/runpod-agent/boot.sh`
  + `tools/live-face/serve.py`, packed by `tools/runpod-agent/pack.mjs`): first start 30-40 minutes
  (measured Dec 4 2026 — 22 of them are pip writing the packages onto the network drive, then the
  weights, then Alex's MuseTalk face built from his talking clip), later ~2. Weights come down with
  `aria2` over sixteen connections onto the pod's own disk and are copied across when whole: one
  connection from Hugging Face measured 1.4 MB/s and stalled, sixteen measured 29 MB/s. It reports its
  setup progress on port 8011, and the stage shows it.
- **Must keep working: the face builder's own packages.** MuseTalk's `genavatar` imports
  `face_recognition`, which LiveTalking's `requirements.txt` never lists — Dec 6 2026 it is what
  stopped Alex's face being built on two separate pods, both of them reaching the last step before
  failing. `boot.sh` installs `dlib-bin` (the prebuilt wheel; plain `dlib` compiles itself and needs
  a C++ toolchain) plus `face-recognition-models`, then `face_recognition` with `--no-deps`, and
  imports it once to prove it. That step has its own marker (`.face-deps`, not `.deps-<commit>`) so
  a drive provisioned before the fix picks it up without reinstalling the other 22 minutes' worth.
- **Must keep working: the quiet clock does not run before anyone has connected.** Dec 6 2026 two
  pods reached `ready` and stopped themselves ~60 s later, before the page had finished fetching
  the relay and opening WebRTC - the owner saw "not running" and a charge, which is the worst of
  both. `tools/live-face/serve.py` now holds a `_talked` flag: until a real request lands, the
  watchdog uses `POD_FIRST_CONNECT_SECONDS` (5 minutes); after it, `POD_IDLE_SECONDS` (1 minute) as
  before. Nothing else was loosened - leaving the page still stops him in 90 seconds, the hub's
  minute check still enforces it, and the boot watchdog still caps a hung setup at an hour.
- **Must keep working: the page's quiet clock starts at first contact too.** There are two quiet
  timers, and both had the same fault. The page's own (`POD_QUIET_MS`, 1 minute) also started at
  `ready`, so it stopped the pod about a minute later while the stage was still opening WebRTC -
  the owner watched "Running - billing" turn into "not running" without ever reaching him.
  `RealtimeAgent.tsx` now keeps a `reached` ref set when `face.state` first goes `live`: until
  then the countdown uses `POD_FIRST_CONNECT_MS` (5 minutes) and says so if it fires; after it,
  the one-minute rule as before, counted from the moment he was reached.
- **Must keep working: `health()` depends on `boot`.** It was memoised on `[localUp, pod]` while
  reading `boot?.step`, so at the moment the pod turned ready it went stale - the card said
  "Running - billing" while the stage underneath still offered "Start the RunPod agent". `boot?.step`
  is in its dependency list now.
- **The pod is rented in North America, and that beats the price.** `DATA_CENTERS` had EU-RO-1
  first, because Romania always had a card free. This is live video relayed through the pod, so
  every frame went Ohio to Romania and back - about a quarter of a second of round trip, which is
  what "super laggy, the lips don't match" actually was (owner, Dec 6 2026). US-IL-1, US-KS-2,
  US-TX-3 and CA-MTL-1 come first now; Europe stays on the list only as somewhere to land when no
  American card is free.
- **His voice is a clip, and it is optional.** Haru takes the voice it speaks in from a reference
  recording rather than a setting, so there is a second clip beside his face:
  `realtime-agent/alex-voice.wav` in `queue-videos`, sent by
  `node tools/runpod-agent/upload-face.mjs --voice <clip.wav>`. It is 12.6 s of Phonon's Easton -
  already the voice he has - rendered at 24 kHz mono, which is Haru's own rate, so nothing has to
  resample it; Haru wants one speaker, 3 seconds to 3 minutes, clean. The whole chain is optional
  at every link: `voiceClipUrl()` returns null rather than throwing, the route starts him anyway
  (his face is the only required clip), `podEnv` carries `HARU_VOICE_URL` only when there is one,
  and `boot.sh` downloads it only when the Haru marker is also present - a failed download clears
  the half file, says so and carries on. **Still to come: the pod has no endpoint that speaks
  through Haru yet.** The shape it has to take is now known rather than guessed: the pod's ASR
  websocket only sends recognised text back to the browser, and the language model runs on the
  page, so Haru belongs in a new endpoint that takes the user's audio and writes its reply into
  the session's `input_stream` - additive, leaving the recognise/think/speak chain that answered on
  Dec 6 untouched.
- **Haru is downloaded, and may never stop the pod.** The chain behind the voice today is
  recognise, think, speak, then paint a mouth on top - five stages, and the mouth is drawn after
  the voice already exists, which is why the lips trail the words. Haru-4B
  (`higurashi-ai/Haru-4B`, Apache 2.0, ~12 GB on the card) is full duplex: audio in, audio and
  text out in 133 ms frames, so it replaces three of those five stages at once. `boot.sh` fetches
  its weights (10.5 GB) and installs the repo pinned to `HARU_REV` / `HARU_SRC` - both checked
  against the real remotes before they were written down. **Every step is non-fatal**: it uses
  `fetch` directly rather than `hf`, because `hf` calls `fail`, and `fail` stops the pod. Alex
  answered on Dec 6 with no Haru at all, so a dead mirror or a wheel that will not build must cost
  him a better voice and nothing else. The marker is written only after `import haru` succeeded,
  so a half install is retried next start instead of remembered as done. A test slices the block
  out of the packed script and fails if a `fail` call ever appears in it. Haru-122B was the model
  the owner linked; it needs all 122B parameters resident (~61 GB at 4 bit) and does not fit the
  rented card or the drive, so 4B is what runs.
- **Must keep working: the drive decides where he runs, so a near drive beats a set-up one.**
  Putting North America at the top of `DATA_CENTERS` changed nothing on the owner's first try, and
  this is why: a network volume is pinned to its data centre for good, `ensureVolume` returned the
  existing drive by name wherever it was, and `startPod` resumed the pod that was already beside
  it. His only drive was `realtime-agent-alex` in EU-RO-1, so the pod went on being made in
  Romania and he tested the same quarter-second round trip twice. `pickVolume` now takes a near
  drive over a far one even though the far one is fully set up, new near drives are named
  `realtime-agent-alex-<dc>` so his old one is left alone rather than clashing, and `startPod`
  deletes a pod whose `dataCenterId` no longer matches the chosen drive. A far drive is still used
  when nowhere near has a card free - talking slowly beats not talking. **Drives are never deleted
  from here**; `realtime-agent-alex` in EU-RO-1 stays until the owner removes it (about $2 a month),
  and the first start on a new drive rebuilds packages, weights and his face.
- **His face is built from a 15.5 s loop, not a 5 s one.** Every clip in `tools/alex-moves/out` is
  5.17 s, and LiveTalking plays the avatar's frames forward and back forever - so he repeated the
  same twitchy motion every few seconds ("moving in the same motion like a crackhead"). The clip at
  `queue-videos/realtime-agent/alex-talk.mp4` is now talk + idle + lean concatenated (372 frames).
  Those three are the only moves that keep his mouth visible and his head to camera: `think` puts a
  hand on his chin, `sip` puts a mug over his mouth and `laugh` throws his head back, and any of
  them would fight the lip sync. Each clip is written to start and end in the same pose, so they
  join without a visible cut. **Changing that clip means bumping `AVATAR_ID` in `boot.sh`** (now
  `alex_muse2`), or the saved drive serves the old face forever.
- **A sound when he is ready** (`src/lib/realtime-agent/chime.ts`, owner's ask Dec 6 2026) - six to
  ten minutes is too long to watch a page. Two rising notes, synthesised rather than loaded, so
  there is no asset to 404. Browsers only allow sound after a gesture, so `armChime()` runs on the
  Start click and `playChime()` on the step turning ready - once, not on every poll that still
  reads ready. Both calls swallow their own errors: a device with no audio must never stop him
  starting.
- **The video relay** (Dec 4 2026: on the pod itself, no VPS needed) — RunPod pods take no UDP, so
  a WebRTC picture from a pod needs a TURN relay reached over TCP. The pod runs its own: `boot.sh`
  starts coturn on `3478/tcp`, which RunPod maps to a public IP:port; the hub reads that from the
  pod's live ports (`getPodLive` → `podRelay`) and gives the page a relay-only login. The browser
  relays everything through it, and coturn hands the packets to the face over the pod's own network
  (it may only send to the pod's own address). Logins are short-lived TURN REST credentials from a
  secret that is new on every start (`turnCredentials`, kept in the pod session doc). A relay
  elsewhere (`TURN_URLS` + `TURN_SECRET`, or `tools/runpod-agent/turn/setup.mjs` on a VPS) wins
  when set.
- **Nothing destructive is reachable** — stopping is RunPod's `stop` (frees the GPU, keeps the
  drive). The only DELETE in `pod.ts` is the one stuck pod a start replaces, which holds nothing of its
  own; no call can delete the network volume, and the module exports no terminate/delete
  (`pod.test.ts` asserts both).
- **Owner-only, fail-closed** — the app and its route are not in any PUBLIC list, so `routeAccess`
  defaults them to `"owner"` and the middleware answers 401/403 before the handler runs. This
  matters more than usual: the endpoint can spend the owner's money.
- **The 3D stage survives a resize** — React Three Fiber measures its container once, at mount, and
  never re-measures; a resize after load (rotating a phone, or any width change) otherwise leaves a
  blank canvas until an unrelated reflow. So the canvas mounts two frames late, its box is a fixed
  300px at **every** breakpoint rather than a percentage, and a `ResizeObserver` remounts it on a
  real size change. Do not "simplify" any of those three back: each one on its own reproduces a
  blank stage. Verified at 1440px and 390px, and across a live resize between them.
- **Demo mode** — with no `RUNPOD_API_KEY` the RunPod card reads "not set up" and names the key; with
  no uploaded clip, Start says exactly which script to run. The other two agents are
  unaffected.

## Must keep working

- Opening the app with no keys set shows three cards and never a blank panel or a crash.
- Selecting the RunPod agent **always** opens the confirm gate first, and dismissing it starts
  nothing and bills nothing.
- While the pod bills, the meter is visible on every agent — not just the RunPod one.
- Stop is reachable in one press whenever the pod is billing.
- Leaving the page while the pod bills stops it; a minute with nobody talking stops it; a page that
  goes quiet (closed laptop) is stopped by the minute check within about 90 s.
- Start is refused, in plain words, without Alex's uploaded clip; a low RunPod balance
  says so instead of a raw error.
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

- **First run on a real pod: Dec 4 2026.** An RTX 4090 in EU-RO-1 at $0.89/h. What it proved: the
  pod's own relay gets a public address, the drive is made and kept, setup reports its steps, and
  the minute check really does stop a pod whose page went quiet. What it cost to learn: $0.62.
- **The saved drive is pinned to one data centre** (the first where a card was free, EU-RO-1
  first). A start fails in plain words when none of the chosen cards is free there.
- **The pod hears through this PC or the browser**, not on the pod: speech recognition stays with
  LiveTalking on this PC when it runs, else the browser's own.
- **MuseTalk has no idle moves yet** — he loops his talking clip; the sip/laugh/wave clips are
  LiveTalking-wav2lip only.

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
| GET | `/api/realtime-agent/pod/boot` | per-account key (no session) |
| GET | `/api/realtime-agent/pod/tick` | per-account key (no session) |
| POST | `/api/realtime-agent/talk` | owner's sign-in |

### Data & database rules

- Server docs (server_docs via readDoc/writeDoc) — `src/lib/realtime-agent/podState.ts`

### Keys & outside services

- `RUNPOD_API_KEY` — `src/lib/realtime-agent/pod.ts`
- `TURN_SECRET` — `src/lib/realtime-agent/pod.ts`
- `TURN_URLS` — `src/lib/realtime-agent/pod.ts`

### Called on a schedule

- vercel.json calls /api/realtime-agent/pod, /api/realtime-agent/pod/tick

### Tests

- `src/lib/realtime-agent/agents.test.ts`
- `src/lib/realtime-agent/chime.test.ts`
- `src/lib/realtime-agent/cost.test.ts`
- `src/lib/realtime-agent/liveConfig.test.ts`
- `src/lib/realtime-agent/pod.test.ts`
- `src/lib/realtime-agent/talk.test.ts`
<!-- code:end -->
