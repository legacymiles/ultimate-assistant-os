# Images & Videos

Route: `/apps/images-videos` · Category: Apps · Live

Record reviewed: 2026-12-30

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- images-videos "what to change"`.

## What it does

A family photo organizer and a client video room, called "Shoebox" on screen, that looks like a kitchen table with
piles of prints on it. Photos are sorted into piles on the person's own device, approved by them, and kept in their own
Google Drives. The site itself only holds small pictures, words and where each original is. Design, flows, data rules
and decisions: `docs/superpowers/specs/images-and-videos/`.

## Features

- **Piles by who is in them.** Faces are found and grouped on the device; memes, cooking and dates get piles too. Nothing is filed until the person keeps the pile, and Keep has an Undo.
- **Who is this?** Naming a pile teaches that face for next time. Off until the person says yes.
- **Drive chain.** Originals go to the person's own Drives, in order, moving to the next when one fills up.
- **The receipt.** Turn a photo over: which Drive, which folder, when it was last checked, and Check now.
- **Night check.** Looks over the Drives, repairs what it can and logs what it did.
- **Safe to delete.** Lists only phone photos whose original was checked in Drive.
- **Big videos.** Uploads carry on after a dropped connection or a closed page.
- **Client rooms.** Private link per client, versions, notes pinned to a moment, approve or ask for changes, footage in, downloads if allowed.
- **Find.** Ask in plain words or by voice; reaches words, notes, places, dates and what was said in videos. A client's footage only shows when you say their name; when it is the only match, Find offers to look there.
- **Words and voice notes** on any photo.
- **Clean up.** Doubles and blurry shots, with a 30-day bin.
- **Old photos.** Copies the old Photos tab over and leaves the old one as it was.

## Must keep working

- A person's own yes comes before any file goes to Drive or into an album.
- "Safe" is only said after the Drive copy was compared with the original.
- Pages and routes are listed as "public" below because clients who are not the hub's owner use them. Each route checks the person itself (`server/access.ts`).
- Nobody sees another account's files. A client sees only the rooms they were invited to. A stranger sees "invite only".
- Turning face grouping off deletes the stored face patterns.
- The old Photos tab is never changed by the import.
- Originals and videos never pass into the site's own storage.

## Requested, not built yet

- iPhone Shortcut "Shoebox Clean Up": the page and the list are ready, the Shortcut itself has to be made on an iPhone.
- Keeping a computer photo sends it while the page is open on that computer; only photos sent by the iPhone Shortcut go up with every page closed.
- People timeline, auto highlight films and a private vault: later ideas the owner has not picked yet.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/images-videos` — public
- Page `/apps/images-videos/add` — public
- Page `/apps/images-videos/album` — public
- Page `/apps/images-videos/cleanup` — public
- Page `/apps/images-videos/clients` — public
- Page `/apps/images-videos/drawer` — public
- Page `/apps/images-videos/find` — public
- Page `/apps/images-videos/guest` — public
- Page `/apps/images-videos/phone` — public
- Page `/apps/images-videos/photo` — public
- Page `/apps/images-videos/pile` — public
- Page `/apps/images-videos/room` — public
- Page `/apps/images-videos/settings` — public
- Page `/apps/images-videos/storage` — public
- Page `/apps/images-videos/upload` — public
- Page `/apps/images-videos/welcome` — public
- Page `/apps/images-videos/who` — public
- `src/app/api/images-videos/`
- `src/components/images-videos/`
- `src/lib/images-videos/`

### Sign-in & who can use it

- Google sign-in — one tap + button (src/lib/auth/google.ts) — `src/components/images-videos/guest/Door.tsx`, `src/components/images-videos/shell/SignIn.tsx`
- Needs a signed-in user (requireUser / auth.getUser) — `src/lib/images-videos/server/access.ts`, `src/lib/images-videos/server/me.ts`
- Owner-only check (requireOwner / isOwner) — `src/lib/images-videos/server/access.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| GET POST | `/api/images-videos/albums` | public |
| GET PATCH DELETE | `/api/images-videos/albums/[id]` | public |
| POST | `/api/images-videos/approvals/[id]/undo` | public |
| GET POST | `/api/images-videos/caretaker` | public |
| POST | `/api/images-videos/caretaker/tick` | public |
| GET POST | `/api/images-videos/cleanup` | public |
| GET | `/api/images-videos/drive/callback` | public |
| GET | `/api/images-videos/drive/connect` | public |
| PUT | `/api/images-videos/drive/fake-upload/[sid]` | public |
| GET PATCH DELETE | `/api/images-videos/drives` | public |
| GET POST DELETE | `/api/images-videos/faces` | public |
| POST | `/api/images-videos/files` | public |
| GET PATCH | `/api/images-videos/files/[id]` | public |
| POST | `/api/images-videos/files/[id]/check` | public |
| POST DELETE | `/api/images-videos/files/[id]/notes` | public |
| POST DELETE | `/api/images-videos/files/[id]/words` | public |
| GET | `/api/images-videos/find` | public |
| GET POST | `/api/images-videos/guest/[id]` | public |
| POST | `/api/images-videos/guest/claim` | public |
| POST | `/api/images-videos/jobs/claim` | public |
| POST | `/api/images-videos/jobs/result` | public |
| POST | `/api/images-videos/legacy` | public |
| GET PATCH | `/api/images-videos/me` | public |
| POST | `/api/images-videos/me/delete` | public |
| GET | `/api/images-videos/me/export` | public |
| GET POST | `/api/images-videos/phone` | public |
| GET | `/api/images-videos/piles` | public |
| GET PATCH | `/api/images-videos/piles/[id]` | public |
| POST | `/api/images-videos/piles/[id]/keep` | public |
| POST | `/api/images-videos/play/[id]` | public |
| GET | `/api/images-videos/preview/[id]/[variant]` | public |
| GET POST | `/api/images-videos/rooms` | public |
| GET PATCH | `/api/images-videos/rooms/[id]` | public |
| POST PATCH | `/api/images-videos/rooms/[id]/comments` | public |
| POST | `/api/images-videos/rooms/[id]/invites` | public |
| POST PATCH | `/api/images-videos/rooms/[id]/versions` | public |
| GET | `/api/images-videos/stream/[ticket]` | public |
| GET POST | `/api/images-videos/uploads` | public |
| GET POST DELETE | `/api/images-videos/uploads/[id]` | public |

### Data & database rules

- Table `media_drive_holds` (public.media_drive_holds) · RLS **off** — used in `src/lib/images-videos/server/repo.ts`
- Database function `media_reserve_drive` — `src/lib/images-videos/server/repo.ts`
- Saved data `iv-drive-later:v1` — `src/components/images-videos/welcome/WelcomePage.tsx`
- Saved data `iv-faces-asked:v1` — `src/components/images-videos/welcome/WelcomePage.tsx`
- Saved data `iv-sort-loose:v1` — `src/components/images-videos/add/sorter.ts`
- Saved data `iv-who-later:v1` — `src/components/images-videos/who/WhoPage.tsx`
- Saved data `profiles:v1` — `src/components/images-videos/settings/rename.ts`, `src/lib/images-videos/people.ts`

### Keys & outside services

- `GOOGLE_OAUTH_CLIENT_SECRET` — `src/lib/images-videos/server/drive/index.ts`
- `HUB_OWNER_EMAILS` — `src/lib/images-videos/server/access.ts`
- `IMAGES_VIDEOS_DATA_DIR` — `src/lib/images-videos/server/drive/fake.ts`, `src/lib/images-videos/server/library/previews.ts` +2 more
- `IMAGES_VIDEOS_PC_TOKEN` — `src/lib/images-videos/server/jobs.ts`, `src/lib/images-videos/server/me.ts`
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID` — `src/lib/images-videos/server/drive/index.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/lib/images-videos/server/repo.ts`
- `RECALL_DATA_DIR` — `src/lib/images-videos/server/drive/fake.ts`, `src/lib/images-videos/server/library/previews.ts` +2 more
- `SUPABASE_SERVICE_ROLE_KEY` — `src/lib/images-videos/server/repo.ts`

### Tests

- `src/lib/images-videos/agent/understand.test.ts`
- `src/lib/images-videos/caretaker/cron.test.ts`
- `src/lib/images-videos/caretaker/engine.test.ts`
- `src/lib/images-videos/format.test.ts`
- `src/lib/images-videos/migrate/plan.test.ts`
- `src/lib/images-videos/people.test.ts`
- `src/lib/images-videos/seed.test.ts`
- `src/lib/images-videos/server/care.test.ts`
- `src/lib/images-videos/server/drive/chain.test.ts`
- `src/lib/images-videos/server/drive/google.test.ts`
- `src/lib/images-videos/server/footage.test.ts`
- `src/lib/images-videos/server/http.test.ts`
- `src/lib/images-videos/server/jobs.test.ts`
- `src/lib/images-videos/server/legacy.test.ts`
- `src/lib/images-videos/server/library.signedout.test.ts`
- `src/lib/images-videos/server/library.test.ts`
- `src/lib/images-videos/server/rooms.test.ts`
- `src/lib/images-videos/server/signatures.test.ts`
- `src/lib/images-videos/sort/sort.test.ts`
- `src/lib/images-videos/upload/sha256.test.ts`
<!-- code:end -->
