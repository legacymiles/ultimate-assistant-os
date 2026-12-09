# Platform facts — what an anonymous server can get

Verified 2026-09-13 from a residential Windows machine with curl, and end-to-end through the
Cookbook Genie import route. Re-run the probes before relying on anything older than a few
months.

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

## YouTube — works (no download needed)

- oEmbed: `https://www.youtube.com/oembed?url=<watch url>&format=json` gives title, author
  and thumbnail
- Description: the watch page HTML has `"shortDescription":"…"` (a JSON-escaped string)
- Duration: `"lengthSeconds":"…"`
- Thumbnail: `https://i.ytimg.com/vi/<id>/hqdefault.jpg` exists for every video, Shorts
  included (maxresdefault does not)
- Video: pass `https://www.youtube.com/watch?v=<id>` straight to Gemini as `video_url`

## Instagram — blocked anonymously

All returned a login wall with no caption and no `og:*` tags:
- `https://www.instagram.com/reel/<code>/` (browser UA, Googlebot UA, facebookexternalhit UA)
- `/embed/` and `/embed/captioned/`

The official oEmbed needs a Meta app token. The practical fallbacks are the user pasting the
caption, or uploading the saved video. `yt-dlp` can sometimes do it with browser cookies,
but only locally: see the Cloudflare note in SKILL.md.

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
