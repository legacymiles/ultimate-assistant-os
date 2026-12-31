# Jarvis Audio Studio

Route: `/apps/jarvis-audio-studio` · Category: Music · Live

Record reviewed: 2026-12-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- jarvis-audio-studio "what to change"`.

## What it does

Three music studios behind one switcher, because they were always three halves of the same job: get the recording, understand it, make the next one. FIND searches a song, names the exact recording first — album, year, length and thirty seconds of the real audio — and only then hunts a file for it, scoring every candidate against what you confirmed rather than the words you typed, so you stop ending up with a cover, a sped-up edit or a lyric video with a nine-second intro. Files come from the Internet Archive, the Creative Commons catalogues Openverse indexes, and roughly twenty sites through yt-dlp, grouped by what the licence actually lets you do with them. CLASSIFY is the private catalogue: paste a name or a link and it measures tempo and key off the preview in your own browser, files the song on a 1–10 energy ladder into a genre and a sub-genre, and describes it in whichever voice you asked for — plain English, producer, music theory, DJ, dancer — including a style prompt of that exact recording an AI song generator can follow. Upload your own audio and a listening model hears it rather than guessing from the filename. CREATE is the production side: write the brief, watch it become a style line and a lyric sheet, and render a real 48 kHz song on YuE2 — which plans before it plays, so the melody and chords come back as a score you can edit and re-render instead of rerolling the dice. A voice you save once is cloned, isolated from the music it arrived in, and kept in a library that never has to process that artist again. Switching studio never leaves the app or drops what you were holding, and every one of them works with no keys set: the catalogue, the measuring, the writing and the score editing all run locally, and only rendering asks for a GPU — which it says plainly when it is not there.

**Since 2026-12-27 every song is made on the owner's own PC, free.** The cloud music pod Create was built on (RunPod, `MUSIC_POD_ID`) was deleted, so every Mashup, Remix and Song Creator render failed. The engine now is `tools/music-local` on `127.0.0.1:3393` — ACE-Step 1.5 on WanGP in Pinokio — called straight from the owner's tab, like the picture drawer on 3391. With it off, each screen says so and can file the job in In Queue › `app:jarvis-audio-studio`.

## Features

- **One chat look, First Light (Dec 30 2026)** — the owner: *"lock in First Light and build it in every app"*. The producer's chat and Soundprint's chat use the shared box.
- **Soundprint (Classify › ✦ Soundprint)** — drop up to six songs (MP3, WAV, M4A, AAC, FLAC, OGG, Opus, AIFF, WebM; 60 MB each). Each is measured in the browser (tempo, key, sections, drops, silences, the loudest bar), saved privately in Storage under the account, and heard by the listening model (`LISTEN_MODEL`). The waveform shows measured moments in cyan and heard ones in magenta "≈"; a heard time outside the stretch the listener was sent is dropped, never shown. Every chip plays from that moment.
- **Jarvis as the producer** — a chat over what was measured and heard. Jarvis writes the first read (name, tags, a 2–3 paragraph overview with no artist names, and the full backend prompt in sections A–L), answers questions about any moment, asks the listener to re-hear up to 30 s when the notes don't cover it, and writes every change into the prompt. A reply that says it changed something but sent no change is asked once more for the change; if that still fails, the reply says so. Runs through `askBrain` (plan → cloud `/api/soundprint/think` → free).
- **Two outputs, never merged** — the overview is for the person; the full prompt (sections A–L, Copy all, per-section Edit, the sections the last turn changed highlighted) is what Create Music receives.
- **Versions, never overwritten** — Create Soundprint saves v1; every later save is a new version. Restore puts an old version back as the working copy and keeps every version. The working copy is saved as you go, and a refresh reopens the Soundprint you had open.
- **Library** — search (names, tags, sounds), tag filter, sort, Open, Use in Create Music, Rename (renames every saved version too), Duplicate (the copy's v1 is the original's latest saved version, ready to use), Delete with a confirm, and Combine two or more into a new draft that keeps a snapshot of each parent.
- **Soundprints in Create Music** — Song Creator has a Soundprint picker (up to 4). The server loads each picked version for the signed-in owner and gives the AI Producer the full saved prompt; the person's own words win where they disagree, and conflicts between picked Soundprints are shown before producing. The production names the Soundprint and version it was built from, and QC checks each one's signature terms made it into the ≤1,000-character style.
- Find, Classify (Library, My Music) and Create keep everything they did before.
- **The music studio starts by itself** — `tools/music-local/install-autostart.ps1` puts `Jarvis music studio.lnk` in the Startup folder, so 127.0.0.1:3393 is answering when the PC signs in; `run.cmd` restarts it 15 s after a crash and a second start exits quietly. Log: `tools/music-local/out/music-local.log`.
- **Remix (Golden Room)** — paste a YouTube link or drop an audio file, pick one of 38 genres from a searchable dropdown, choose **Same voice** (the real singer lifted out and laid over a new band in that genre) or **New voice** (8 voices; the song re-sung), slide Faithful ↔ Reimagined, press the gold button. `src/components/music-local/RemixPc.tsx`.
- **Mashup (Golden Room)** — two decks, each a YouTube link or a file; A sings or B sings; crossfader for who wins; tempo matched (half/double time only) and key matched; Real stems, or Re-produce as one record in a genre with the same or a new voice. `MashupPc.tsx`.
- **Sample** — upload a song or paste a link, drag across its waveform to pick 1–30 s, pick a genre, pitch ±12, tone (clean / dusty / bright), optional verse on top; a beat is built around the loop. `SamplePc.tsx`.
- **The Producer chat on every music tool** — Remix, Mashup, Sample, Song Creator, Hook Creator and the Artist Persona studio. After a take, say what to change ("harder 808s", "make it gospel", "a woman sings it"); the Jarvis harness (lane `music`, "Producer") turns it into a change and the next take is made. Falls back to reading the words directly when no brain answers. `parts.tsx` `Producer`, `SongProducer.tsx`, `src/lib/music-local/{change,producer}.ts`.
- **Every version kept** — each take joins the session with its note and what made it ("Pressed it" or the words said to the Producer), plays straight from the PC, downloads as MP3, and A/B flips back to the take before. A project names itself after its songs once it has a take, and the Projects list counts PC takes.
- **Mashup tempo meets in the middle** — a gap over 15% is shared between the vocal and the beat (`splitStretch` in `tools/music-local/plan.mjs`), so neither side is dragged a third faster. The quick steps (split, lyrics, align) run without loading the song model: a mashup went from 386 s to 72 s.
- **Plain-word link errors** — a bad, private or unreadable link says what to do (`plainLinkError`), with Try again and Dismiss; the old pod's health check no longer answers 503 on every load when no pod is set up.
- **Song Creator / Hook Creator / Persona render on the PC first** — `studio.tsx` `render` tries the PC studio, then the old cloud pod. The studio header shows "your PC · free" when it is up.
- Earlier work, from the edit log:

- **Stop the PC panel polling in background tabs** — YourPc polled /api/mp3-download/bridge every 5 seconds with no visibility check, so a forgotten background tab was about 17,000 billed function calls a day that nobody was looking at. It now polls on…
- **Preview icons for Mashup and Remix, and a tile that earns them** — Made with the preview-icon skill, whose one rule is to depict the verb rather than the screen: a generated interface is garbled mush at tile size and dates the moment the real UI moves. So Mashup is …
- **Mashup hears the parts; Remix is one record and a sentence** — Design driven by interactive-web-studio, with webgl-trail-reveal owning the mechanic. Each tab opens on a sealed plate; sweeping it drags a trail with memory across the surface and reveals the measur…
- **Send every bridged file through Storage, not just the big ones** — Every real download was failing with a 413 and I had proved the feature worked, because the file I tested with was the one size that happened to succeed.
- **A bridged file must download, not play** — Caught testing the bridge for real on the live site. The grab worked end to end — runner claimed the job, hit YouTube's 403, re-extracted itself, sent back 10.5 MB through the signed Storage link — a…
- **YouTube rows on the live site, with no yt-dlp and no key** — The bridge I just built fetches files the deployed site cannot — but the rows you press Download on were still coming from yt-dlp, so on the live site there was nothing to press. The feature was half…
- **Let the PC fetch what the live site cannot** — yt-dlp is a program on the owner's machine and Vercel has no such binary, so on the deployed site the YouTube source was simply dark. Honest, and useless when you are on your phone and want the song.
- **Find yt-dlp when PATH does not mention it, and say where it cannot run** — Two different "yt-dlp is not on this machine", told apart at last.
- **Sign in with Google, and fix the YouTube rows that never appeared** — The login page is one button now. The email-and-password form with its Sign in / Sign up toggle asked a visitor to invent a credential before they had seen anything, and left this site holding a pass…
- **Find the song, prove it, then take it** — A new hub app at /apps/mp3-download, and the first entry in Jarvis Studio's App plugins.
- **Two songs, a blend you control, and one session of versions** — The tool took one recording plus a line of prose about a second. It now takes two records and asks what each one contributes.
- **Every song saved to the account as MP3, Finished songs folders** — Takes only lived on the GPU pod, so they stopped playing whenever it idle-stopped. Each finished take is now copied into the private `music-creator` Storage bucket under the account id (re-encoded to…
- **Fix every render failing on first poll; SheetSage honest when skipped** — studio.watch read `jobId` inside the progress callback of the very call that declares it, so the first poll threw "Cannot access 'jobId' before initialization" and every render was filed as failed (t…
- **Pick GPU+site from live stock, Blackwell torch, self-healing wake** — setup.mjs chooses GPU and data centre together from RunPod's availability catalog (volume-capable sites only, best stock then price); volume API uses `dataCenter`. - bootstrap swaps any venv's torch …
- **AI Producer + prompt engineer, style+lyrics only, GPU wakes on render** — Song Creator now takes only a style and lyrics. Per prompt, choose AI Producer (producer plan -> prompt engineer -> code QC -> one targeted revision) or send it exactly as typed. Shows original vs op…

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- Classify › Library and My Music work exactly as before; the search box hides only on the Soundprint tab.
- Soundprint: a song dropped → measured → saved → heard → Jarvis's first read, without a click in between.
- A file that is not audio, or audio the browser cannot decode, is refused in plain words; nothing is invented about it.
- Saving never overwrites a version; Restore keeps every version.
- Use in Create Music opens Song Creator with that Soundprint version picked and the AI Producer on; Produce receives the full saved prompt, not the overview.
- One owner can never open, list, play or produce from another owner's Soundprint or audio.
- A YouTube link or an audio file dropped on a deck loads, with its tempo, key and length, and survives a page reload.
- Remix with Same voice keeps the original singer's words (checked with Whisper on 2026-12-27: "Paper City Burning Gold").
- With the PC studio off, no button is dead: each screen says so, with **Check again** and **Send it to my PC queue**.
- The Producer chat makes a NEW take and never throws the old ones away.
- `npm run check:chats` passes: the Producer goes through `askJarvisText` with the `music` lane.
- A mashup made from the page lands as a take in about a minute on a warm PC (measured 72 s), and a Producer change ("More of the beat") makes the next take with the crossfader moved.

## Requested, not built yet

_Nothing waiting._

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/jarvis-audio-studio` — owner's sign-in
- Page `/apps/mp3-download` — owner's sign-in
- Page `/apps/music-classified` — owner's sign-in
- Page `/apps/music-creator` — owner's sign-in
- `src/app/api/mp3-download/`
- `src/app/api/music-classified/`
- `src/app/api/music-creator/`
- `src/components/jarvis-audio-studio/`
- `src/components/mp3-download/`
- `src/components/music-classified/`
- `src/components/music-creator/`
- `src/lib/jarvis-audio-studio/`
- `src/lib/mp3-download/`
- `src/lib/music-classified/`
- `src/lib/music-creator/`

### Sign-in & who can use it

- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/music-creator/library.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/mp3-download/bridge` | owner's sign-in |
| GET | `/api/mp3-download/bridge/file` | owner's sign-in |
| GET | `/api/mp3-download/file` | owner's sign-in |
| GET POST | `/api/mp3-download/link` | owner's sign-in |
| POST | `/api/mp3-download/runner/claim` | per-account key (no session) |
| POST | `/api/mp3-download/runner/fail` | per-account key (no session) |
| POST | `/api/mp3-download/runner/result` | per-account key (no session) |
| GET | `/api/mp3-download/search` | owner's sign-in |
| POST | `/api/mp3-download/sources` | owner's sign-in |
| GET POST | `/api/mp3-download/ytdlp` | owner's sign-in |
| POST | `/api/music-classified/blueprint` | owner's sign-in |
| POST | `/api/music-classified/classify` | owner's sign-in |
| POST | `/api/music-classified/describe` | owner's sign-in |
| POST | `/api/music-classified/identify` | owner's sign-in |
| POST | `/api/music-classified/listen` | owner's sign-in |
| POST | `/api/music-classified/style` | owner's sign-in |
| GET POST PATCH DELETE | `/api/music-creator/[...path]` | owner's sign-in |
| GET | `/api/music-creator/artist` | owner's sign-in |
| POST | `/api/music-creator/library` | owner's sign-in |
| GET | `/api/music-creator/library/[file]` | owner's sign-in |
| POST | `/api/music-creator/master` | owner's sign-in |
| GET | `/api/music-creator/models` | owner's sign-in |
| POST | `/api/music-creator/persona` | owner's sign-in |
| GET | `/api/music-creator/persona-asset` | owner's sign-in |
| POST | `/api/music-creator/produce` | owner's sign-in |
| POST | `/api/music-creator/research` | owner's sign-in |
| POST | `/api/music-creator/song` | owner's sign-in |
| POST | `/api/music-creator/voice/adlibs` | owner's sign-in |
| GET | `/api/music-creator/voice/model` | owner's sign-in |
| POST | `/api/music-creator/voice/train` | owner's sign-in |
| POST | `/api/music-creator/write` | owner's sign-in |

### Data & database rules

- Saved data `music-classified:v1` — `src/lib/music-classified/store.ts`
- Server docs (server_docs via readDoc/writeDoc) — `src/lib/mp3-download/server/bridge.ts`

### Keys & outside services

- `AI_MODEL` — `src/app/api/music-creator/persona/route.ts`, `src/app/api/music-creator/produce/route.ts` +4 more
- `APPDATA` — `src/lib/mp3-download/ytdlp.ts`
- `AWS_LAMBDA_FUNCTION_NAME` — `src/lib/mp3-download/ytdlp.ts`
- `FFMPEG_PATH` — `src/lib/mp3-download/ytdlp.ts`
- `FISH_API_KEY` — `src/lib/music-creator/fish.ts`
- `FISH_ASR_ENABLED` — `src/lib/music-creator/fish.ts`, `src/lib/music-creator/voiceTraining.ts`
- `FISH_MODEL` — `src/lib/music-creator/fish.ts`
- `JARVIS_SEARCH_KEY` — `src/lib/music-creator/researchWeb.ts`
- `JARVIS_SEARCH_URL` — `src/lib/music-creator/researchWeb.ts`
- `LOCALAPPDATA` — `src/lib/mp3-download/ytdlp.ts`
- `MP3_DOWNLOAD_DATA_DIR` — `src/lib/mp3-download/server/bridge.ts`
- `MUSIC_LIBRARY_DIR` — `src/lib/music-creator/library.ts`
- `MUSIC_LISTEN_MODEL` — `src/lib/music-classified/ai.ts`
- `MUSIC_MODEL` — `src/app/api/music-creator/persona/route.ts`, `src/app/api/music-creator/produce/route.ts` +3 more
- `MUSIC_SERVER_URL` — `src/app/api/music-creator/[...path]/route.ts`, `src/lib/music-creator/library.ts`
- `MUSIC_TOKEN` — `src/app/api/music-creator/[...path]/route.ts`, `src/lib/music-creator/library.ts` +2 more
- `VERCEL` — `src/lib/mp3-download/ytdlp.ts`
- `YTDLP_PATH` — `src/lib/mp3-download/ytdlp.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/music-classified/listen/route.ts`, `src/app/api/music-creator/persona/route.ts`, `src/app/api/music-creator/produce/route.ts` +5 more

### Tests

- `src/lib/mp3-download/match.test.ts`
- `src/lib/music-classified/music-classified.test.ts`
- `src/lib/music-classified/own-music.test.ts`
- `src/lib/music-classified/style.test.ts`
- `src/lib/music-creator/mashup.test.ts`
- `src/lib/music-creator/persona.test.ts`
- `src/lib/music-creator/producer.test.ts`
- `src/lib/music-creator/remix.test.ts`
- `src/lib/music-creator/stems.test.ts`
- `src/lib/music-creator/studio-intelligence.test.ts`
- `src/lib/music-creator/tempo.test.ts`
- `src/lib/music-creator/write.test.ts`
<!-- code:end -->
