# Video download workflows

Any post link → the actual video file. Used by Dance Studio's "Video URL" import
(and the Dance Vault wall's "Cache clip locally"). Code: `src/lib/social-import/videoDownload.ts`
(workflows) and `src/lib/social-import/ytdlp.ts` (the yt-dlp runner).

Each site tries its strategies in order and stops at the first real video. The
import response carries a `trail` of every attempt, shown in the UI under
"What was tried".

## yt-dlp cannot run on the deployed site

The hub runs on Cloudflare Workers, and a Worker runs no programs:
`child_process.execFile` is not implemented there. Measured in a real `wrangler dev`
runtime on 2026-12-09, every yt-dlp attempt on the deployed site returns

> yt-dlp: The child_process.execFile method is not implemented

and always has. yt-dlp still works on the laptop and under `next dev`, so it stays in
every workflow — but it is a local convenience, never the thing that makes a link work
for a visitor. **A platform whose only strategy is yt-dlp does not work in production.**
That is why TikTok (tikwm), X (FxTwitter), Facebook, YouTube and Pinterest each have a
plain-`fetch` strategy ahead of it.

| Site | Workflow | Works on the deployed Worker |
| --- | --- | --- |
| TikTok | tikwm mirror → yt-dlp → cobalt | ✅ tikwm |
| YouTube (watch, Shorts, youtu.be) | YouTube's own player → yt-dlp → cobalt | ⚠️ some videos — see below |
| Instagram (reels, posts) | yt-dlp → cobalt → page og:video | ❌ no keyless route exists |
| Facebook (reels, videos, fb.watch) | embed/desktop/mobile/crawler pages → yt-dlp → cobalt → page og:video | ✅ its own pages |
| X / Twitter | FxTwitter API → yt-dlp → cobalt | ✅ FxTwitter |
| Pinterest | the pin's own video data → yt-dlp → page og:video → cobalt | ✅ the pin page |
| Any other page | page og:video → yt-dlp (~1,800 sites) | ✅ direct .mp4 only |

Measured 2026-12-09 from inside `wrangler dev --local`, signed out, no keys, no cookies.
What each of the three new routes gives up is tabulated in its own module header:

- **Pinterest** (`src/lib/social-import/pinterest.ts`) — the pin page carries its own mp4,
  its text and the creator's name. Three pins downloaded (3.7 MB / 8.8 MB / 5.0 MB), 8 of 8
  repeat runs. The trap: Pinterest serves the same pin in **two unrelated page shapes** at
  random (`video_list`/`V_720P` versus `videoList`/`v720P`), so a parser that reads one of
  them fails about one request in three while looking perfect in tests. The route reads the
  schema.org `VideoObject` both shapes carry, with the rendition list as a fallback.
- **YouTube** (`src/lib/social-import/youtubePlayer.ts`) — `youtubei/v1/player` with the
  ANDROID_VR client is plain `fetch`, needs no key, and returns unsigned URLs: itag 18
  downloaded 11,829,048 bytes of `video/mp4` in ~1.2 s with title, author and description.
  **The limit is the headline: of 13 video ids tried, one was served** and the rest answered
  "Sign in to confirm you're not a bot". It is a cheap first try, not a replacement. Getting
  past that refusal is a bot check — not attempted, and not to be added.
- **Instagram** — there is no keyless route. Signed out, the post page,
  `/p/<code>/embed/captioned/` and `/reel/<code>/embed/` all return the same ~618 KB app
  shell with nothing about the post: no caption, no `video_url`, no `og:video`. The
  user-facing message says exactly that and does **not** offer a sign-in, because the saved
  Instagram session only reaches Instagram through yt-dlp, which cannot run here.

Understanding a YouTube video needs no download — `understand.ts` hands Gemini the URL —
so Cook Connect's recipe reading never comes through here. Only the callers that need the
file do: Viral Studio's clip tiles and the queue's h3-recreate.

Earlier figures, verified 2026-09-13 from a home connection with yt-dlp available: tikwm
~6 s, yt-dlp YouTube ~5 s, Instagram ~9 s, Facebook ~7 s, FxTwitter ~3 s. Sites rate-limit
datacenter IPs harder than a home connection, YouTube especially — that is what the cookie
settings below are for, and they only help where yt-dlp can run.

## The tools

- **yt-dlp** — [github.com/yt-dlp/yt-dlp](https://github.com/yt-dlp/yt-dlp). Nothing to
  install: if `YTDLP_PATH` isn't set and `yt-dlp` isn't on PATH, the server downloads the
  official standalone binary for its OS from the pinned GitHub release, checks it against
  that release's `SHA2-256SUMS`, caches it in the temp dir, and runs it. On Vercel that is
  a ~40 MB download on a cold instance.
- **FxTwitter** — [github.com/FixTweet/FxTwitter](https://github.com/FixTweet/FxTwitter). Free, no key.
- **tikwm** — free TikTok mirror, no key.
- **cobalt** — [github.com/imputnet/cobalt](https://github.com/imputnet/cobalt). Optional
  fallback, only if you run your own instance (the public one forbids other projects).

## Settings (all optional)

| Variable | What it does |
| --- | --- |
| `YTDLP_COOKIES_INSTAGRAM` | Cookies from a logged-in browser, for private / login-only posts. Netscape cookies.txt text, or the same text base64-encoded (easier to paste into Vercel). |
| `YTDLP_COOKIES_FACEBOOK` / `_YOUTUBE` / `_TIKTOK` / `_X` / `_PINTEREST` | Same, per site. `…_FILE` variants take a file path instead. |
| `YTDLP_PATH` | Use your own yt-dlp install. |
| `YTDLP_VERSION` | Pin a different yt-dlp release tag (default `2026.08.19`). |
| `YTDLP_AUTO_DOWNLOAD=0` | Never download the binary. |
| `COBALT_API_URL`, `COBALT_API_KEY` | Your cobalt instance. |

Export cookies with a browser extension such as "Get cookies.txt LOCALLY", using a
throwaway account where possible — a cookie file is a logged-in session.

Downloading from these sites can breach their terms of service; use it for videos you
have the right to use.
