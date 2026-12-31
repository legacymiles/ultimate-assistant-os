# gflow video — how to use it

## Quick start (no code)

Ask Claude in plain words, for example:

> "gflow video: the camera pushes in on these burgers, steam rising" — and give the picture's file path.

Or run it yourself from `tools/gflow-video`:

1. **Add a Google account once.** Use a separate Gmail, never your main one.
   ```
   node video.mjs add-account
   ```
   A Google window opens. Sign in yourself; it closes by itself.
2. **Make a clip from words.**
   ```
   node video.mjs make "a red kite over a windy hill at golden hour" --out clips
   ```
3. **Make a clip from a picture.**
   ```
   node video.mjs make "slow push in, steam rising" --start burger.jpg --out clips
   ```
4. **See what is left today.**
   ```
   node video.mjs quota
   ```

A clip takes about 3 to 6 minutes. Each free account makes 5 Veo clips a day.
When every account is out, a popup asks you to add another one; press the
button, sign in, and the waiting clips carry on.

## Pictures

| You want | Flag | What happens |
|---|---|---|
| The clip to **start** on your picture | `--start pic.jpg` | attached, and the prompt says it is the first frame |
| The clip to **end** on your picture | `--end pic.jpg` | attached, and the prompt says it is the last frame |
| A person or product to **look the same** | `--ref pic.jpg` (repeatable) | attached as a reference |

JPG, PNG or WebP. Flow's agent box has no separate frame slots: every picture
goes in as an attachment and the sentence says what it is for, so the model
follows it closely but not always pixel for pixel.

Every picture you ask for must show up in Flow's prompt box before anything is
sent. If one does not attach, nothing is sent and no credits are used.

If Flow says the account must agree to upload terms:
```
node video.mjs allow-uploads 1
```
Read them in the window that opens and agree yourself.

## Options

| Flag | Values | Default |
|---|---|---|
| `--model` | `lite` (Veo 3.1 - Lite), `omni` (Omni 1.2 Flash) | `lite` |
| `--seconds` | lite 4, 6, 8 · omni 3-10 | 8 |
| `--res` | 360 or 720 (360 is omni only) | 720 |
| `--portrait` | 9:16 instead of 16:9 | 16:9 |
| `--count N` | that many clips, one after another | 1 |
| `--out DIR` | where the MP4s are saved | current folder |
| `--no-wait` | stop instead of waiting for a new account | waits 15 min |

**One output per prompt, always.** Flow can make two or more videos from one
prompt and charges for each. The engine sets "x1" before every clip, reads the
setting back, and sends nothing unless Flow shows "1 output".

## Cost

| Model | Credits |
|---|---|
| Veo 3.1 - Lite | 10 a clip |
| Omni 1.2 Flash, 360p | 1 a second |
| Omni 1.2 Flash, 720p | 3 a second |

50 free credits per account per day, refilled 24 hours after the first clip.
Between about 2 and 5 PM UTC, free accounts may be refused video. Pictures
(gflow image) have their own limit and are not affected.

## From another program on this PC

Start the helper: `node video-serve.mjs` (127.0.0.1:3394, this PC only).

| Request | Does |
|---|---|
| `GET /health` | is it up, is it busy |
| `GET /accounts` | accounts, credits and clips left |
| `GET /popup` | the account popup |
| `POST /accounts/add` | open a sign-in window for a new account |
| `POST /make` | `{prompt, count, model, seconds, res, aspect, startFrame, endFrame, refs[], wait}` → clip addresses under `/clip/<file>` |

`startFrame`, `endFrame` and `refs` take a file path or a data URL.

## Exit codes of `make`

| Code | Meaning |
|---|---|
| 0 | at least one clip made |
| 1 | nothing made (the lines above say why) |
| 3 | every account is out of credits |
| 4 | refused for peak hours |
