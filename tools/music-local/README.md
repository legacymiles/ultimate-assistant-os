# music-local — the free music studio on your PC

Mashup, Remix, Sample and Song in Jarvis Audio Studio make their records here,
on the owner's own graphics card, with **WanGP** (already installed under
Pinokio). No key, no account, no spend.

**Why it exists.** Those tools used to render on a rented RunPod pod
(`MUSIC_POD_ID`). That pod was deleted — RunPod answers `pod: null` for it
(checked 2026-12-27) — so every Mashup and Remix render failed. Same jobs, now
free and local.

## Run it

```powershell
node tools/music-local/server.mjs
```

### Starts by itself at sign-in

```powershell
powershell -ExecutionPolicy Bypass -File tools\music-local\install-autostart.ps1 -Start
```

Run it once from the **main checkout** (it refuses a worktree). It puts
`Jarvis music studio.lnk` in the Startup folder → `start-hidden.vbs` (no window)
→ `run.cmd`, which keeps `server.mjs` up: a crash is logged and restarted after
15 s, a second start exits quietly because the port is already answering.
Log: `tools/music-local/out/music-local.log`. `-Remove` takes the shortcut away;
to stop it now, end the `cmd` running `run.cmd`, then the `node` running `server.mjs`.

Listens on **127.0.0.1:3393 only** (it runs GPU jobs on an unauthenticated
request, so it must never be reachable from another machine). The hub page
calls it straight from the browser, like the picture drawer on 3391.

| Flag | Default | |
|---|---|---|
| `--port` | `3393` | `MUSIC_LOCAL_PORT` |
| `--root` | `C:/pinokio/api/wan/app` | `WANGP_ROOT` |
| `--work` | `~/.jarvis/music-local` | `MUSIC_LOCAL_DIR` — sources, stems, takes |

## What it uses (all already on the PC)

| Job | Engine |
|---|---|
| The song itself | **ACE-Step 1.5 Turbo** (WanGP model `ace_step_v1_5`, DiT-only — the LM variants need vLLM, which has no Windows build). Text → song, **cover** of a source (`audio_guide`, mode A, `audio_scale` = how close to the original), **timbre** from a reference (mode B) |
| Singer / band split | WanGP's Roformer separator (`preprocessing/extract_vocals.py`) |
| The words that are sung | openai-whisper `small`, CPU |
| Tempo, key, beat alignment | librosa (Krumhansl key profiles, onset cross-correlation) |
| Beat- and key-matching | ffmpeg `rubberband` (tempo + pitch), `amix`, `alimiter`, `loudnorm` |
| YouTube and other links | yt-dlp |

First run downloads ACE-Step's weights (~3 GB) into WanGP's `ckpts`.

## The recipes

- **remix** — `voice: "same"`: split the song, re-record only the **band** in the
  new genre (cover of the backing stem, at a tempo the vocal still fits —
  half/double time allowed), then lay the **real vocal** back on, beat-aligned.
  `voice: "new"`: a full cover in the genre with a new singer singing the
  song's own words (Whisper transcribes them; or pass `lyrics`).
- **mashup** — split both, take the vocal from one and the backing (or the
  full mix) from the other, rubberband the vocal to the beat's tempo and key,
  align it, mix by the crossfader (`dominance`). `produce: true` re-records the
  layered mashup as one record in a genre.
- **sample** — chop `sampleSeconds` from `sampleStart` (full mix or just the
  vocal), pitch it, loop it, record a new beat around it in the genre at the
  sample's tempo and key, align and mix.
- **song** — words in, song out (style + lyrics).

Every take keeps its `recipe`, and splits / transcriptions are cached by
content, so "make the drums harder" in the producer chat re-renders only the
song.

## Endpoints

```
GET  /health          -> { ok, busy, queue, loaded, hasWanGP, ffmpeg, ytdlp, modes }
POST /source {url}    -> { source: { id, title, artist, thumb, seconds, bpm, key, audio } }
POST /source {name, data: dataURL}
POST /make {mode, …}  -> { job, ahead }
GET  /job/<id>        -> { state: queued|running|done|failed, stage, take?, error? }
GET  /audio/<id>.mp3  -> a source or a take (Range supported)
```

One GPU job at a time: before a split or a render it waits while the picture
drawer (3391) is busy, and it unloads its models after 12 idle minutes so the
RAM is free for H3 and Flux.

`plan.mjs` holds the tempo/key/level maths; `node --test tools/music-local/plan.test.mjs`.

Use of the WanGP API is subject to the WanGP Terms and Conditions.
