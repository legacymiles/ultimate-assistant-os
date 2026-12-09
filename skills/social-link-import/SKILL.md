---
name: social-link-import
description: "Add a 'paste a social media link and AI builds the thing' automation to any app - the server fetches the post (caption, author, cover, and the video when reachable), a video-capable model watches it, and the app receives structured data such as a recipe, workout, product, travel spot, DIY project or outfit. Use whenever something should be imported, created or auto-filled from a link, a TikTok, a reel, Instagram, Facebook or YouTube, for a share-sheet or link-drop automation, or when extending an app already using src/lib/social-import."
---

# Social Link Import

Paste a link → the app watches the post → structured data comes out. The reference
implementation is **Cook Connect's recipe importer** and **Viral Studio's clip intake** in
the plugins app (`C:\dev\jarvis-plugins-studios` — never `C:\dev\claude-code-files`, which is
weeks behind). Reuse its library; don't rebuild it.

## The pipeline (and why each stage exists)

```
share text ──► parseLink ──► resolveSocialPost ──► understandPost ──► normalize ──► UI review ──► save
               platform      caption, author,      video + caption     app schema    evidence
               detection     cover, video URL,     → JSON via a        + offline     chips, then
                             linked pages          video model         fallback      user saves
```

1. **Parse** — people paste share-sheet text ("Check this out! https://vm.tiktok.com/… 😋"),
   so extract the first URL, then detect the platform. Runs client-side too, for a live
   platform chip.
2. **Resolve** — gather every public signal: caption, author, cover, a direct video URL,
   schema.org JSON-LD, and pages linked from the caption (creators write "full recipe:
   https://…", and that page usually has exact amounts). Never throws for an unavailable
   source; appends a plain sentence to `trail` instead.
3. **Understand** — send the video itself to a model that accepts video, with the caption
   as text. Fall back to cover image + caption, then caption only.
4. **Normalize** — coerce model output into the app's exact storage shape. Keep a non-AI
   fallback (structured data → caption heuristic) so the feature works with no key.
5. **Review** — show what was actually used ("Watched the video ✓ / Read the caption ✓"),
   a confidence level, and the details the model had to guess. Let the user edit, then
   save. **Never auto-save** — a caption-only guess must not pass for a watched video.
6. **Keep the source** — store the original URL with the record ("Imported from TikTok
   (author): url") so the user can get back to the video.

## Reusable library (copy these into a new Next.js app)

| File | Role | App-specific? |
|---|---|---|
| `src/lib/social-import/platform.ts` | `parseLink`, `firstUrl`, `PLATFORM_LABEL`, `youTubeId`, `isSocialHost` | no — pure, client-safe |
| `src/lib/social-import/safeFetch.ts` | SSRF-guarded fetch (every redirect hop), capped byte reads, `fetchImageDataUrl`, `fetchJsonPost` | no |
| `src/lib/social-import/jsonld.ts` | JSON-LD extraction (`@graph` aware), meta tags, `htmlToText` | no |
| `src/lib/social-import/resolve.ts` | `resolveSocialPost(link)` → `SocialPost` | no |
| `src/lib/social-import/understand.ts` | `understandPost({post, system, task, uploadDataUrl, imageDataUrl})` | no — caller supplies task + JSON shape |
| `src/lib/social-import/videoDownload.ts` | `downloadVideo(url, platform)` → the video FILE; one ordered list of strategies per site, one plain sentence per attempt in `trail` | no |
| `src/lib/social-import/facebook.ts` | Facebook on its own: share link → real post, then the pages that still carry a video. **Its header holds the measured table — read that before changing anything** | no |
| `src/lib/social-import/pinterest.ts` | Pinterest on its own: the pin page's own video data. **Its header holds the measured table, including the two page shapes Pinterest serves at random** | no |
| `src/lib/social-import/youtubePlayer.ts` | YouTube's own `youtubei/v1/player` with the ANDROID_VR client — plain `fetch`, no key, but bot-checked on most videos. **Measured table in its header** | no |
| `src/lib/social-import/ytdlp.ts` | yt-dlp: finding or fetching the binary, cookies, and `canRunPrograms()` | no |
| `src/lib/social-import/cookieStore.ts`, `cookiesTxt.ts` | the Facebook/Instagram session the owner connected inside the app | no |
| `src/lib/cookbook/recipe.ts` | `normalizeRecipe`, `recipeFromStructured`, `recipeFromCaption` | **yes** — the example to imitate |
| `src/app/api/cookbook/import-from-link/route.ts` | orchestration + response contract | **yes** |
| `src/components/cookbook/views/CreateRecipeView.tsx` | link tab, fallbacks, evidence summary | **yes** |

`understand.ts` imports `@/lib/ai/provider` (`aiEndpoint`, `DEFAULT_MODEL`). In another app,
provide an equivalent that returns `{ url, key, provider }` for an OpenAI-compatible
`/chat/completions` endpoint.

## Adding it to a new app — steps

1. **Copy the five `social-import` files.** Add tests next to them (copy
   `social-import.test.ts`).
2. **Define the target shape** as a JSON schema string, like `RECIPE_JSON_SCHEMA`, plus a
   `normalizeX(p: any)` that coerces types and drops empty rows.
3. **Write the task prompt.** Pattern that works:
   - name the thing by its real name, never the caption's hook or joke
   - use amounts/facts stated in speech, on-screen text, caption, or linked page, and treat
     the creator's structured data as authoritative
   - when something is shown but never stated, estimate it **and list it in `assumptions`**
   - include an escape hatch: `"is_<thing>": false` when the post isn't one
   - add `"confidence": "high"|"medium"|"low"` and `"assumptions": string[]`
4. **Write the route** from the cookbook one: resolve → merge pasted caption and uploaded
   video → 422 with `needsHelp: true` when nothing is readable → `understandPost` → normalize
   → non-AI fallback → return
   `{ data, source, coverDataUrl, evidence, confidence, assumptions, trail }`.
   `runtime = "nodejs"`, `maxDuration = 300`. Return `trail` to the UI and keep every
   sentence in it true: it is the only thing that explains a failure afterwards, and a
   message that names the wrong cause ("sign in to Facebook" when the real problem was the
   server) sends the owner down the wrong path for days.
5. **Pick the non-AI fallback** for the domain: schema.org type (`Recipe`, `Product`,
   `HowTo`, `Event`, `Place`, `ExercisePlan`…) via `findByType`, then a caption heuristic.
6. **Build the UI**: a link input with a live platform chip; "Link won't open? Paste the
   caption or upload the video" (auto-opens on `needsHelp`); staged progress text;
   an evidence summary; an edit-before-save step; the source URL saved on the record.
7. **Verify with real links** (see the checklist below). Not with mocks only.

## Hard-won facts

Details and re-check commands are in `references/platform-facts.md`. Re-verify anything older
than a few months: platforms change these routes without notice.

- **TikTok** — public oEmbed returns the full caption. `tikwm.com/api/?url=` (a free
  third-party mirror, ~1 req/s) returns the caption *with line breaks* plus a direct mp4.
  TikTok's own `playAddr` needs session cookies.
- **YouTube** — **understanding needs no download**: Gemini accepts a YouTube URL as a
  `video_url` part, and the description lives in the watch page's `"shortDescription"`. When
  a caller really needs the FILE, `youtubei/v1/player` with the ANDROID_VR client is plain
  `fetch` and returns unsigned URLs — but measured 2026-12-09, only **1 of 13 video ids**
  was served and the rest answered "Sign in to confirm you're not a bot". Keep it as a cheap
  first try, never as the thing the feature depends on, and never try to defeat that check.
- **Pinterest works without a login.** A video pin's page carries its own mp4, its text and
  the creator's name — three pins downloaded (3.7 / 8.8 / 5.0 MB), 8 of 8 repeat runs. The
  trap: Pinterest serves the same pin in **two unrelated page shapes** at random
  (`video_list`/`V_720P` versus `videoList`/`v720P`), so a parser written against a saved
  copy of one passes every test and then fails about one live request in three. Read the
  schema.org `VideoObject` both shapes carry, with the rendition list as a fallback. A video
  pin has **no `og:video`**, so an og-tag-only route reports "no video" on a pin that plainly
  has one.
- **Facebook works without a login.** This skill used to say it didn't, and that was wrong
  by 2026-12-09. Public reels hand over the video *and* the caption — but only to the right
  pages: the embed player (`plugins/video.php?href=<post>`) and `facebookexternalhit`'s view
  of the post. The plain desktop page now answers **HTTP 400**, and a share link's redirect
  chain passes through `story.php` on its way to the reel, so read **every hop and take the
  deepest one that states an id**. Full measured table in
  `references/platform-facts.md` — re-measure before reordering it, because this is the page
  Facebook changes most often.
- **Instagram** — no keyless route exists. Re-measured 2026-12-09 inside the real Worker
  runtime: the post page, `/p/<code>/embed/captioned/` and `/reel/<code>/embed/` each return
  the same ~618 KB app shell with nothing about the post — no caption, no `video_url`, no
  `og:video`. Plan for it: paste caption or upload the video. Don't promise it silently
  works, and don't say "sign in" — a saved Instagram session only reaches Instagram through
  yt-dlp, which cannot run on the deployed site, so offering it would be worse than useless.
- **The deployed site is a Cloudflare Worker, and a Worker has no child processes.**
  `child_process.execFile` is not implemented there, so **yt-dlp can never run in
  production** — it works on the laptop and in `next dev`, and nowhere else. That is why
  every site needs a keyless, fetch-only route of its own: Facebook has one (above), TikTok
  has tikwm, X has fxtwitter, Pinterest has the pin page's own video data, and YouTube has
  its own player endpoint (which serves some videos and bot-checks most). Instagram has
  none and measures as genuinely impossible signed out, so an Instagram link fails on the
  deployed site however healthy the code looks locally. `node:dns`, `node:fs` and
  `/tmp` DO work in a Worker — only spawning does not. Ask once (`canRunPrograms()`) instead
  of downloading yt-dlp's 40 MB release on every request and hitting the wall at the end.
- **Video models** — on OpenRouter, `google/gemini-3.8-flash` takes `video_url` with a
  YouTube URL or a `data:video/mp4;base64,…` URL, and hears the audio. A 54 s TikTok cost
  about $0.005. Video through the Vercel AI Gateway was not verified, so send video only
  when the provider is OpenRouter. No gateway LLM takes raw audio.
- **Upload size** — keep request bodies small whatever the host: base64 adds a third, and
  Vercel rejects function bodies over 4.5 MB. Send small files inline; upload bigger ones to
  Storage first and pass the public https URL. Cap uploads at 20 MB.
- **Signed CDN covers expire** (TikTok's do). Fetch the cover server-side and return it as
  a data URL, so saving it later still works.
- **SSRF** — the server fetches user-supplied URLs *and* links found inside captions.
  Resolve DNS and block private, loopback, link-local and mapped addresses on **every
  redirect hop**. Test `http://169.254.169.254/` and `http://localhost/` and expect a 400.
  A POST helper must **not** follow redirects: re-sending a body to wherever a 302 points is
  how a guarded request stops being guarded.

## Verification checklist

- [ ] Unit tests: link parsing from share text, look-alike hosts, YouTube id shapes,
      private-IP blocking, JSON-LD in `@graph`, the caption heuristic on a real caption
- [ ] A real TikTok link: `evidence.watchedVideo === true`, title is the dish name, amounts
      match the caption
- [ ] A real YouTube Short: video watched, cover returned
- [ ] A real Instagram reel: 422, `needsHelp`, friendly message
- [ ] **Real Facebook share links** — `facebook.com/share/r/<code>` and `/share/v/<code>`,
      with the `?mibextid=` still on them. Each must return a video AND a non-empty caption;
      a download with an empty title means the caption step was skipped
- [ ] **Real Pinterest video pins, several times each.** One run proves nothing: Pinterest
      alternates between two page shapes, so repeat each pin until you have seen both, and
      make one of your test fixtures the shape your parser did NOT grow up on
- [ ] **The same links inside `workerd`, not only Node.** `next dev` is Node and the
      deployed site is not. Bundle the library with esbuild into a one-file Worker and run
      `wrangler dev` on it — that is how the no-child-processes wall shows up before the
      owner does. Pick a port nothing else holds: another session's `wrangler dev` can
      already own 8794-8799, and two listeners on one port look exactly like a worker that
      accepts the connection and never answers
- [ ] Private and localhost links: 400
- [ ] In a browser: paste → import → evidence chips → save → record shows the source link
- [ ] With no AI key: a caption that lists ingredients still imports (low confidence)
