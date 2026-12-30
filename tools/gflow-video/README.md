# gflow video

Free short videos from Google Flow (Veo 3.1 - Lite, Omni 1.2 Flash), made by a
real browser on **separate** Google accounts, one after another as each runs
out of its daily credits. The video twin of gflow image (`tools/jarvis-flow`),
and it reuses that tool's measured helpers for the prompt box, the generate
button, uploads and the walkthrough shield.

**How to use it: [API.md](API.md)** (plain-words quick start at the top).

Skill: `~/.claude/skills/gflow-video/SKILL.md` (also saved to the jarvis-memory
skill store). State lives in `~/.gflow-video/` (`GFLOW_VIDEO_HOME` overrides).

## Limits (Google help, read 2026-12-30)

- **50 free credits a day per account**, refilled 24 h after the window's first
  clip. Veo 3.1 - Lite = 10 credits (4/6/8 s, 720p) → 5 clips a day per account.
  Omni 1.2 Flash = 1 credit/s at 360p, 3 credits/s at 720p, 3-10 s free.
- Peak hours (~2-5 PM UTC) free accounts may be refused video.
- Pictures cost no credits → gflow image and gflow video never block each other.

## Commands

```
node video.mjs status | accounts | quota
node video.mjs add-account [--label NAME]       visible Google sign-in window
node video.mjs signin <n|email|id>              sign one back in
node video.mjs remove-account <n|email|id>      keeps its Chrome profile on disk
node video.mjs make "<prompt>" [--count N] [--model lite|omni] [--seconds N] [--res 360|720]
                  [--portrait] [--start PIC] [--end PIC] [--ref PIC] [--out DIR] [--no-wait]
node video.mjs popup                            the account popup
node video.mjs allow-uploads <n|email|id>       agree once to upload terms, if Flow asks
node video.mjs recon [account] [--visible]      dump Flow's screen
node video-serve.mjs                            endpoint + popup on 127.0.0.1:3394
```

`make` exits 3 when every account is out and nothing was made, 4 when peak
hours refused it.

## Files

| File | Job |
|---|---|
| `video-quota.mjs` | pure: models, clip cost, 24 h windows, credits left, which account goes next, batch plan, peak hours |
| `video-store.mjs` | the roster on disk (`accounts.json`), profiles, "need an account" flag |
| `video-profile.mjs` | one Chrome profile open at a time, sign-in window, signed-in checks, reading the account email |
| `video-draw.mjs` | the ONLY file that knows Flow's video screen: project, settings, prompt, tiles, viewer, download |
| `video-run.mjs` | the make loop: pick account → make → on "out of credits" mark it and try the next → popup and wait when none left |
| `video-notify.mjs` | the popup window (Chrome `--app`), the Windows toast, the In Queue row (`skill:gflow-video`) |
| `video-popup.mjs` | the popup page: accounts with credit bars, refill times, Add another Google account, live view of the sign-in |
| `video-serve.mjs` | 127.0.0.1-only endpoint: `/health`, `/accounts`, `/popup`, `/accounts/add`, `/accounts/:id/signin|remove`, `/make`, `/clip/<file>` |
| `video.mjs` | the CLI |
| `*.test.mjs` | quota, store and screen-message tests (run by the repo's vitest) |

## Pictures and outputs

Pictures are uploaded and attached to the prompt box; the run checks for the
thumbnail chip and sends nothing if one is missing. Video outputs are set to
x1 and read back ("1 output") before every clip, so a prompt is never charged
twice.

## How a clip is found (measured 2026-12-30)

A finished clip is a `flow-video-tile` whose `img.thumbnail` points at
`flow.google.com/asb/…`; there is no `<video>` on the page until the tile is
opened. Clicking it opens the viewer, whose `<video>` src is the MP4 on
`flow-content.google/video/…` (signed link). It is fetched through the page,
checked to be real video bytes, and only then charged on the ledger.

Always use a **separate Gmail**, never the owner's main account, and sign in
by hand in the window the popup opens.
