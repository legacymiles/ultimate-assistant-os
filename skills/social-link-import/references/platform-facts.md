# Platform facts — what an anonymous server can get

Each section carries its own date. TikTok and the video-model notes were verified
2026-09-13 from a residential Windows machine with curl, end to end through the Cookbook
Genie import route. Facebook, YouTube, Instagram and Pinterest were re-measured 2026-12-09
**inside the real `workerd` runtime the deployed site uses** (`wrangler dev --local`), signed
out, no keys, no cookies — because what works on the laptop and what works in production are
different questions, and only the second one matters to a visitor. Re-run the probes before
relying on anything older than a few months.

## TikTok — works (caption + video)

```bash
curl -s "https://www.tiktok.com/oembed?url=https://www.tiktok.com/@butterworthdasyrup/video/7484033605795204394"
```
`title` is the full caption (flattened, no line breaks), plus `author_name` and
`thumbnail_url`.

```bash
curl -s "https://www.tikwm.com/api/?url=https://www.tiktok.com/@butterworthdasyrup/video/7484033605795204394"
```
`code: 0`, `data.content_desc` is the caption as an array of lines (best for
one-ingredient-per-line recipes), `data.play` is a direct mp4 (5.9 MB for 54 s,
`video/mp4`, no headers needed), plus `data.duration`, `data.cover` and
`data.author.nickname`. Free third-party mirror, roughly 1 req/s. Treat it as best effort.

TikTok's own page embeds `__UNIVERSAL_DATA_FOR_REHYDRATION__` with `playAddr`/`downloadAddr`,
but the CDN needs the page's session cookies. Not worth it while the mirror works.

## YouTube — understanding works; downloading is bot-checked. Measured 2026-12-09

**Understanding needs no download.** Pass `https://www.youtube.com/watch?v=<id>` straight to
Gemini as `video_url` and stop there. Metadata without the file:

- oEmbed: `https://www.youtube.com/oembed?url=<watch url>&format=json` gives title, author
  and thumbnail
- Description: the watch page HTML has `"shortDescription":"…"` (a JSON-escaped string)
- Duration: `"lengthSeconds":"…"`
- Thumbnail: `https://i.ytimg.com/vi/<id>/hqdefault.jpg` exists for every video, Shorts
  included (maxresdefault does not)

**Downloading the file**, for the callers that genuinely need it (clip tiles, h3-recreate):
`POST https://www.youtube.com/youtubei/v1/player?key=<the public InnerTube web key>` with a
non-web client identity. Plain `fetch`, no key of the owner's, no PO token — so it runs in a
Worker. Measured from a residential address inside `wrangler dev --local`:

| client | `playabilityStatus` | formats | ciphered URLs |
|---|---|---|---|
| ANDROID_VR 1.60.19 | OK (1 of 13 ids) | 27 | **0** |
| IOS | bot check | — | — |
| WEB_EMBEDDED_PLAYER | bot check | — | — |
| TVHTML5_SIMPLY_EMBEDDED_PLAYER | bot check | — | — |
| MWEB | bot check | — | — |

On the one video that was served, itag 18 (progressive 360p mp4) downloaded **11,829,048
bytes** of `video/mp4` (`ftypmp42`) in ~1.2 s, with title, author and a 2,376-char
description in the same answer.

**The limit is the headline: 1 of 13 video ids was served.** The other twelve answered
`playabilityStatus.reason = "Sign in to confirm you're not a bot"`. So this is a cheap first
try worth having, never a replacement for yt-dlp — and when it refuses, put YouTube's own
words in the trail rather than a vague failure.

Getting past that refusal is a bot check. Do not attempt it, and do not add a
`visitorData`/PO-token dance: it is off-limits, and it breaks every few weeks anyway.

Prefer **progressive** formats (`streamingData.formats`, audio+video in one file). Ignore any
format with `signatureCipher` and no `url` — descrambling it needs the player JS.

## Instagram — no keyless route exists. Re-measured 2026-12-09

Signed out, every one of Instagram's own routes returns the same ~618 KB app shell with
**nothing about the post**: no caption, no `video_url` in inline JSON, no `og:video`, no
`og:title`, not even a login wall to read.

| route | bytes | video? | caption? |
|---|---|---|---|
| `instagram.com/reel/<code>/` | ~618 KB app shell | no | no |
| `instagram.com/p/<code>/embed/captioned/` | app shell | no | no |
| `instagram.com/reel/<code>/embed/` | app shell | no | no |

The official oEmbed needs a Meta app token. `yt-dlp` with browser cookies can sometimes do
it, but only where yt-dlp can run — not on the deployed Worker. So the practical fallbacks
are the user pasting the caption, or uploading the saved video.

**Say "no keyless route", not "sign in".** Offering a sign-in here would be worse than
useless: the Instagram session the owner can connect in-app is only ever handed to yt-dlp,
which cannot run in production. A login wall was not even seen — claiming one is a lie the
owner will act on.

(UA impersonation — `facebookexternalhit`, Googlebot — was not measured: it is bot-check
evasion, and off-limits.)

## Pinterest — works (video + caption + creator). Measured 2026-12-09

A video pin's own page carries its mp4. Plain `fetch` of
`https://www.pinterest.com/pin/<id>/` with a browser UA, nothing else.

| pin | bytes | size | caption | creator |
|---|---|---|---|---|
| recipe reel | **3,665,290** | 720×1280, 20 s | 456 chars, line breaks intact | yes |
| craft reel | **8,758,287** | 1080×1920 | yes | yes |
| short clip | **5,010,754** | 576×1024 | yes | yes |

8 of 8 consecutive runs succeeded. Regional hosts (`se.pinterest.com`) work the same.

**The trap, and it cost half a day: Pinterest serves the same pin in two unrelated page
shapes, at random.** Roughly 4 requests in 6 get the Redux shape, the rest get the Relay
shape, and the field names differ:

| | Redux shape | Relay shape |
|---|---|---|
| rendition map | `"video_list": { "V_720P": {…} }` | `"videoList": { "v720P": {…} }` |
| caption | `closeup_unified_description` | `closeupUnifiedDescription` |
| creator | `full_name` | `fullName` |

A parser written against a saved copy of one shape passes every test and then fails about
one live request in three — which looks like rate limiting and is not.

**What both shapes carry is the schema.org `VideoObject`** in a JSON-LD block:
`contentUrl` (the mp4), `description`, `duration` (ISO 8601), `thumbnailUrl`, `width`,
`height`, `creator.name`. Read that first; fall back to the tallest rendition, matching
rendition keys case-insensitively. Prefer a progressive `.mp4` `contentUrl` — the rendition
list also contains HLS/DASH manifests, which are not a file.

Three more things:

- **A video pin has no `og:video`.** Only `og:image`. So an og-tag-only route reports "no
  video" on a pin that plainly has one.
- **A pin with no video of its own is not a failure.** Image pins, and pins that merely link
  out to a YouTube short, must fall through quietly to the next strategy.
- The JSON-LD `description` is sometimes prefixed `"3 Nov 2025 — "`. Strip a leading date
  before using it as a title.

## Facebook — NOT blocked. Measured 2026-12-09

Facebook is the one that *looks* walled and is not. Six share links that every route had
been failing all download, with their captions, once you ask the right pages. Measured on
the laptop AND inside the real `workerd` runtime the deployed site uses:

| page | user-agent | video? | caption? |
|---|---|---|---|
| `plugins/video.php?href=<post>` | desktop | **yes** (`hd_src`, `sd_src`) | no |
| `plugins/video.php?href=<post>` | `facebookexternalhit` | **yes** | no |
| `plugins/video.php?href=<post>` | mobile | no (redirects to m.) | no |
| `www.facebook.com/reel/<id>/` | `facebookexternalhit` | **yes** (`browser_native_hd_url`) | **yes** |
| `www.facebook.com/watch/?v=<id>` | `facebookexternalhit` | **yes** | **yes** |
| `www.facebook.com/reel/<id>` | desktop | **HTTP 400** | — |
| `m.facebook.com/reel/<id>` | mobile | no | **yes**, in 12 KB |
| `mbasic.facebook.com/…` | any | login wall | login wall |
| `plugins/video/oembed.json` | any | HTTP 400 | — |

Two traps, and they are what broke every link:

1. **The desktop user-agent now gets HTTP 400** from `facebook.com/reel/<id>`. Code that
   asks desktop first and reads a 400 as "no video here" gives up on a public reel.
2. **A share link's redirect chain does not go straight to the post.** It is
   `share/r/<code>` → `story.php?story_fbid=<id>` → `/<page>/videos/<slug>` → `/reel/<id>`,
   and which hop a visitor is left on depends on where they are asking from. So read every
   hop, and take the **deepest** one that states an id: `story_fbid` is sometimes the video
   and sometimes the post around it — `share/r/1A46dND9Wt` carries
   `story_fbid=122217480206784159` for reel `28585602464437525`. Trusting the first hop
   downloads nothing.

Also: the embed player carries the video but **no `og:*` tags at all**, so a caption needs
a second, cheap request to `m.facebook.com/reel/<id>`. Without it a recipe arrives with an
empty title, which looks like a model failure and is not one.

Strip `mibextid`, `rdid`, `share_url`, `fs` and `sfnsn` before fetching; with them the
desktop page 400s even more readily.

Say "sign in to Facebook" **only** when a page actually answered with the login wall
(`og:title` matching /log ?in(?: ?to)? facebook/). Anything else — no video in the page, the
server unable to run yt-dlp — is a different problem and a different next step.

## Video understanding — OpenRouter

List models that accept video or audio input:
```bash
curl -s https://openrouter.ai/api/v1/models | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const x of JSON.parse(s).data){const i=x.architecture?.input_modalities||[];if(i.includes('video'))console.log(x.id,i.join(','))}})"
```

Request shape that worked:
```json
{ "model": "google/gemini-3.8-flash",
  "response_format": { "type": "json_object" },
  "messages": [{ "role": "user", "content": [
    { "type": "text", "text": "…caption + task + JSON shape…" },
    { "type": "video_url", "video_url": { "url": "https://www.youtube.com/watch?v=itDfMqkxNI0" } }
  ]}]}
```
The `url` can also be `data:video/mp4;base64,<…>`. Measured cost: YouTube Short about
$0.003, 54 s TikTok about $0.005. Gemini picked up spoken amounts and on-screen actions,
and noticed the creator saying "lime" while holding a lemon.

Vercel AI Gateway: video input not verified. Its language models declared no audio input
as of 2026-07.
