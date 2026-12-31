# Images & Videos: implementation plan

> Data first. Each task owns its files; tasks in one group share none and can run in parallel.
> Paths are relative to the repo. `LIB` = `src/lib/images-videos`, `API` = `src/app/api/images-videos`,
> `UI` = `src/components/images-videos`, `PAGE` = `src/app/apps/images-videos`.

## The six technical decisions

Checked 2026-12-30. "Tested" was run on this machine. **Not verified** items are proved in task 1, before anything depends on them.

### 1. Face model: SFace, with YuNet to find the faces
- **Licence:** OpenCV Zoo publishes SFace under Apache 2.0 and YuNet under MIT, so commercial use is allowed. InsightFace's own models are non-commercial research only, so they are rejected.
- **Size:** SFace 38.7 MB, YuNet 0.23 MB, plus the 14.8 MB onnxruntime-web 1.31.1 engine (MIT). Downloaded once.
- **Tested** in onnxruntime-web on one thread, under Node on this laptop: 176 ms to find faces, 187 ms per signature. The 9.9 MB int8 file also runs but took 705 ms. The `int8bq` file fails to load.
- **Accuracy limit, tested on our invented photos:** most same-person pairs scored 0.36 to 0.80, but the lowest was 0.24. Different people reached 0.48, including Brandy against a child. OpenCV's usual cut of about 0.36 would mix them, so the app starts strict at 0.50, asks about 0.36 to 0.50, and lets **who** settle it. Expect some people to begin as two piles.
- **Hosting:** Cloudflare refuses static files over 25 MiB, so SFace is stored in two parts and joined in the browser. The WebGPU engine files (28 MB and up) are too big, so use the plain one.
- **Not verified:** speed and memory on an iPhone, accuracy on real photos, and the origin of SFace's training photos (its page does not state it). Fallback if that matters: AuraFace, Apache 2.0, stated as trained on commercially usable data, but 261 MB and laptop-only.

### 2. Multi-GB uploads: the server opens the upload, the browser sends the bytes
- The route holds the refresh token, asks Drive for a resumable upload with the browser's `Origin`, and returns only that one-file link. Google documents the link as lasting one week, with pieces in multiples of 256 KB.
- **CORS, tested without signing in:** Google's upload address answers a `PUT` preflight from `https://bighomieai.com` with that origin allowed, including `Content-Range`.
- **Trap found:** its list of readable response headers did not include `Range`, which is how Drive says where to resume. So the **server** asks Drive for the offset and tells the browser. That costs no video bytes.
- The link can write one file and read nothing. It is sealed at rest, never logged, and is how a client uploads to the owner's Drive.
- **Not verified:** a complete signed-in upload from a browser, including a resume.

### 3. Client viewing: a small streaming Worker, no public files
- A separate Worker, `images-videos-media`, checks a short-lived signed ticket and that the member is not revoked, then fetches the file from Drive with the owner's token and passes it through. Drive supports `Range`, so seeking works. Cloudflare sets no limit on response size.
- Rejected: giving the client a Drive token (it opens every file the app made in that Drive), and "anyone with the link" sharing (public). Sharing to a named Google account works with `drive.file`, but exposes the Drive and leaves the room; kept as a manual fallback.
- **Consequence:** viewing passes through Cloudflare but nothing is stored there. The spec's "bytes never pass through the Worker" holds for uploads only.
- Camera formats such as HEVC or ProRes do not play in every browser, so the PC makes a 1080p H.264 review copy.
- **Risk:** Cloudflare's terms want video on non-Enterprise plans served through a paid service and name the Developer Platform as one. I read that as covering a paid Worker; Cloudflare has not confirmed it. Drive's per-file download limits are also unpublished.

### 4. The nightly job: a Cron Trigger on that same small Worker
- The site has no cron today; its scheduled work is GitHub Actions calling routes, and one of those was green for days while doing nothing. The old VPS is gone.
- A cron run gets 15 minutes, and 15 minutes of CPU when hourly or slower. So it wakes hourly, continues from a saved cursor, and finishes one round a day.
- Kept apart from the main site because that Worker has been at 47 to 70 MiB against a 63.9 MiB ceiling, and OpenNext owns its entry file.
- Drive returns checksums as metadata, so checking downloads nothing.

### 5. Searching inside videos: Whisper on the owner's PC
- ffmpeg pulls the sound and Whisper writes timed lines on the RTX 3050: free, and nothing leaves the owner's machines. Whisper's code is MIT. The PC claims `media_jobs`, like the 24/7 agents.
- Clips up to 10 minutes can run in the browser instead with `onnx-community/whisper-base_timestamped` (about 77 MB or more).
- PC off: the job waits and the page says so.
- Optional later: Cloudflare's Whisper, 46.63 neurons a minute against 10,000 free a day, so about 214 minutes. It needs a hard daily cap, and a client's sound would leave the owner's machines. Not in this build.
- **Not verified:** Whisper on this card. Nothing in the repo installs it today. Sung lyrics over loud music will be less accurate than speech.

### 6. Consent before any face signature
This is a design rule, not legal advice. Face-data law varies by place; have a lawyer check before clients outside the family use it.

> **Nobody's face is measured until the account holder switches grouping on, and nobody's signature is kept until that person is named and allowed.**

- **Off by default**, with plain wording and the version agreed to stored. Faces may be *found* with grouping off; signatures are not computed.
- **Unnamed people:** signatures stay on that device and are dropped within 30 days.
- **Named people:** saved, sealed, only with `faceConsent` on in Profiles, as `identity/faces.ts` already requires.
- **Children:** only after the account holder says they are the parent or guardian.
- **Clients:** off in every room until that client turns it on themselves. A room is never compared with the family's faces or another room.
- **Forget** deletes at once, on every device.

### Also settled: "memes" and "cooking" with no AI call per photo
TinyCLIP (MIT, image half 9 MB) labels pictures on the device. **Tested on the 32 sample photos:** cooking 2 of 2, Christmas and Thanksgiving right, all 5 "kid" photos right, 2 of 3 "grandpa". **All 3 memes were wrong.** Memes therefore need their own rule: text found in the picture, no camera data, and size; the rest go to "Not sure" and one contact-sheet call per batch (`photos/batch.ts`), not per photo.

## Tasks

| # | Task (features) | Agent | Owns files | Needs | Done when |
|---|---|---|---|---|---|
| 1 | **Prove the risky parts:** signed-in resumable upload with a forced resume, Drive video seeking through a Worker, faces on a real iPhone, meme rule, Whisper on the 3050 | integration-engineer | `tools/images-videos-spikes/` | O1, O2 | each has a written pass or fail with numbers; a fail changes this plan first |
| 2 | Tables, rules, seed (all) | backend-dev | `supabase/migrations/20261230100*`, `supabase/all-schemas.sql`, `LIB/types.ts`, `LIB/seed.ts`, `LIB/server/store.ts`, `LIB/server/rls.test.ts` | none | two test accounts and one guest: each sees only its own rows; an unapproved original is refused by the database |
| 3 | Who is calling, and which paths open to clients (C2) | backend-dev | `LIB/server/access.ts`, `src/lib/hubAccess.ts` + test | 2 | a second account and a guest reach their pages and nothing else in the hub |
| 4 | Drive chain (F3, C5, C6) | integration-engineer | `LIB/server/drive/*`, `API/drive/*`, `.env.example` | 2, 3 | connects two Drives; token never in a response; a full first Drive sends the next file to the second |
| 5 | Sorting engine: faces, labels, doubles, blur, piles (F1, F12, C7, C10) | backend-dev | `LIB/sort/*`, `public/images-videos/models/*` | 1 | 1,000 photos give piles with **zero** network calls in the sort step; a test proves faces do nothing with consent off |
| 6 | People link and sealed signatures (F9, C11) | backend-dev | `src/lib/identity/signatures.ts` + test, `LIB/server/signatures.ts`, `API/faces/*` | 2, 3 | revoking consent removes every signature; existing identity tests still pass |
| 7 | Resumable uploader (F7, C3) | integration-engineer | `LIB/upload/*`, `API/uploads/*` | 1, 4 | a 2 GB file survives a dropped connection and a closed tab; site storage grows only by the preview |
| 8 | Media Worker: streaming and night shift (F5, F8, C4) | integration-engineer | `tools/images-videos-media/*`, `LIB/caretaker/*` | 1, 4 | seeking works; a revoked ticket stops within a minute; a cron run with all tabs closed repairs a planted fault |
| 9 | Files, words, notes, albums, search (F2, F4, F11, C8, C13 to C15) | backend-dev | `LIB/library/*`, `LIB/search/*`, `API/library/*`, `API/find/*` | 2, 3 | "Brandy at Christmas" returns exactly the seeded set; reuses `photos/ask.ts` and `occasions.ts` |
| 10 | Rooms, invites, versions, comments (F8, C16) | backend-dev | `LIB/rooms/*`, `API/rooms/*` | 2, 3 | a guest cannot read another room by guessing ids; an invite works once |
| 11 | Shell and tokens; **table**, **pile** | frontend-dev | `PAGE/layout.tsx`, `PAGE/page.tsx`, `PAGE/pile/*`, `UI/shell/*`, `UI/table/*`, `UI/tokens.css` | 5, 9, page board | `first-thousand` passes on real rows |
| 12 | **welcome**, **add**, **who** | frontend-dev | those `PAGE` folders, `UI/start/*`, `UI/who/*` | 6, 7, 11 | `name-a-face` passes |
| 13 | **drawer**, **album**, **photo**, **find** (F4, F10, F11) | frontend-dev | those `PAGE` folders, `UI/library/*`, `UI/find/*` | 9, 11 | `find` and `where-is-it` pass |
| 14 | **clients**, **room**, **guest**, **upload** | frontend-dev | those `PAGE` folders, `UI/rooms/*`, `UI/upload/*` | 7, 8, 10, 11 | `client-room` passes with a real second Google account |
| 15 | **storage**, **cleanup**, **phone**, **settings** (F3, F5, F6, F12, C9) | frontend-dev | those `PAGE` folders, `UI/care/*`, `API/account/*`, `API/phone/*` | 4, 6, 8, 9, 11 | `free-phone` and `cleanup` pass; Delete my data leaves no rows |
| 16 | PC helper: Whisper and review copies (F10) | integration-engineer | `tools/images-videos-pc/*`, `API/jobs/*`, `LIB/jobs/*`, new token path in `src/middleware.ts` | 1, 4 | a word spoken at 0:42 is found and opens there |
| 17 | Talk to it (C12) | integration-engineer | `LIB/agent/*`, one lane in `src/lib/jarvis-chat/purposes.ts` | 9 | a spoken request returns the right files; `npm run check:chats` passes |
| 18 | Bring the old photos over (no loss) | backend-dev | `LIB/migrate/*`, `UI/migrate/*` | 4, 7, 9 | counts match on a copy of real data; a second run changes nothing; old keys untouched |
| 19 | Journeys, two-account security pass | test-engineer | `tests/journeys/images-videos/*` | starts with 11 | flowmap 0 problems, click-audit 0 fail, all journeys and C1 to C16 verified |
| 20 | Catalog, record, Jarvis link, repo registration | frontend-dev | `src/lib/catalog.ts`, `docs/apps/images-videos.md`, `docs/apps/README.md`, `src/components/new-jarvis/NewJarvis.tsx` | 11 to 18 | `npm run verify` green; Worker dry run under 60 MiB |

## What can run in parallel

- **A:** 1 and 2 (1 waits only for the owner's Google step).
- **B, after 3:** 4, 6, 9 and 10. Task 5 joins once 1 passes.
- **C, after 4:** 7, 8 and 16.
- **D, after 11:** 12, 13, 14 and 15, each when its own needs are met. 17 and 18 run beside them.
- **Shared files have one owner:** `hubAccess.ts` is task 3, `middleware.ts` is 16, `catalog.ts` is 20, `.env.example` is 4. Another task that needs a line there asks its owner.

## Steps only the owner can do

| # | Step | Why | Before |
|---|---|---|---|
| O1 | In Google Cloud, on the **same** client id the site uses now: turn on the Drive API, add the return address `https://bighomieai.com/api/images-videos/drive/callback`, and create the client secret | the site only has the browser half today, and old backups are only visible to the same app | 1, 4 |
| O2 | Set the Google consent screen to **In production** | in Testing, Google ends Drive sign-ins after 7 days and the night shift would stop weekly. `drive.file` is non-sensitive, so it needs only basic verification | 1 |
| O3 | Enter the secrets as Worker secrets and in `.env.local`: `GOOGLE_OAUTH_CLIENT_SECRET`, `IDENTITY_ENC_KEY` (if not already set), `MEDIA_TOKEN_KEY`, `MEDIA_TICKET_KEY`. We generate the last three; no values go in files or chat | sealing and tickets | 4, 6, 8 |
| O4 | Approve each Drive on Google's screen, once per account | only the account's holder can | 4 |
| O5 | Agree to the face wording, and confirm guardian status for the kids | decision 6 | 5 in real use |
| O6 | Install the Delete Shortcut on the iPhone and allow Photos access | Apple asks on the phone | 15 |
| O7 | Approve the page board | the design gate | 11 |
| O8 | Open the app once on each device holding old photos, then say when the old Photos tab may go | those originals exist only there | after 18 |

## Reuse

`photos/fingerprint.ts`, `sameness.ts`, `occasions.ts`, `ask.ts`, `batch.ts`, `videos.ts` · `driveBackup/plan.ts` folder identity by `appProperties` and "never delete", `offload.ts` verify-before-delete · `identity/*`, `server/seal.ts` (new purpose label per use) · `connectors.ts` offline Google sign-in · `dashboard/inbox.ts` and its Shortcut · Client Review's claim-by-Google link and whitelisted view · `baby-no-scroll/faceEngine.ts` for its load-once and CPU-fallback pattern only, as it finds faces but does not recognise them · `server/blobStore.ts` · `site-errors`.

## Risks

- **The Google sign-in is the one thing everything waits on.** Do O1 and O2 first; seeded demo mode keeps tasks 2, 5, 9, 10 and 11 moving meanwhile.
- **Worker size.** Load the face and label engines in the browser only, never in a server import. Check the dry-run size after tasks 5 and 11.
- **Supabase space.** The database has hit 500 MB before. Check the plan and what is used before task 18, and stop with a message at 80%.
- **iPhone memory.** Sort in batches of 25 and release each picture. If task 1 shows the phone cannot cope, the phone sends and the laptop sorts.
- **Phone deletions.** Photos chosen in a browser may be converted copies, so only Shortcut photos with a phone id are ever offered for deletion.
