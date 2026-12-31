# Images & Videos: the build contract

Everyone builds to this and to `src/lib/images-videos/types.ts`. Changing either = tell the project lead, never edit silently.
`LIB` = `src/lib/images-videos`, `API` = `src/app/api/images-videos`, `UI` = `src/components/images-videos`, `PAGE` = `src/app/apps/images-videos`.

## Changes to the plan (they win over IMPLEMENTATION_PLAN.md)
1. **No separate streaming Worker.** Playback is `API/stream/[ticket]`, a route that passes Drive's bytes through with `Range`. The body is piped, never buffered.
2. **Nightly job:** a tiny cron Worker (`tools/images-videos-cron/`) that only POSTs `API/caretaker/tick` with a bearer token, again and again until `{done:true}`, and throws when a tick fails. All logic lives in the app.
3. **Invite-only.** `holder` = hub owner, or someone who has claimed a room invite and chose their own shoebox. A stranger's account gets a plain "invite only" page. This protects the owner's storage.
4. **Sample mode:** with Supabase not configured, `LIB/server/repo.ts` keeps rows in a local JSON file (`IMAGES_VIDEOS_DATA_DIR`, else `RECALL_DATA_DIR`, else `.data`) seeded from `LIB/seed.ts`. The same routes and logic run in both. Drive in sample mode is `LIB/server/drive/fake.ts`: real state changes, no Google. It must never be reachable when Supabase is configured.

## Server rules
- Every route: `const who = await caller()` from `LIB/server/access.ts`; wrap with `route("images-videos/<step>", handler)` from `LIB/server/http.ts`, which turns `Fail` into `ApiError` JSON and sends every unexpected throw to `reportServer`.
- All rows go through `repo` (`LIB/server/repo.ts`). It adds `user_id` to every read and write itself. Never create a Supabase client elsewhere.
- Class B tables only through `repo` with `as: "server"`, after a check. Never return a Row.
- A `route.ts` exports only handlers. Works on Cloudflare Workers: no fs outside the sample backend, no native modules.
- Validate every body. Ids are UUIDs. Say errors in the auntie's plain words, with a `button`.

## Routes (all under /api/images-videos)
| Route | Method: body → result | Owner |
|---|---|---|
| `me` | GET → `Me`; PATCH `{faceGrouping?, minorsAttested?, caretakerOn?, reserveBytes?}` → `Me` | core |
| `me/export` | GET → JSON download | care |
| `me/delete` | POST `{confirm:"DELETE"}` → `{ok, googleRevoked}` | care |
| `files` | POST `{files: NewFile[], piles: NewPile[]}` (≤ 25 files) → `{added, piles}`; idempotent by id | library |
| `files/[id]` | GET → `FileDetail`; PATCH `{takenAt?, place?, trashed?}` → `FileDetail` | library |
| `files/[id]/words` | POST `{label, kind?, source}` → `WordView[]`; DELETE `?word=<id>` → `WordView[]` | library |
| `files/[id]/notes` | POST `{body, source, audioDataUrl?}` → `NoteView[]`; DELETE `?note=<id>` → `NoteView[]` | library |
| `files/[id]/check` | POST → `Receipt` (asks Drive now) | drive |
| `preview/[id]/[variant]` | GET → the picture bytes, `private` cache | library |
| `piles` | GET → `PileView[]` | library |
| `piles/[id]` | GET → `PileDetail`; PATCH `{label?, identityId?, remove?: id[], restore?: id[], mergeInto?: pileId, split?: id[]}` → `PileDetail` | library |
| `piles/[id]/keep` | POST `{albumId?, newAlbum?}` → `{approvalId, album: AlbumView, count}` | library |
| `approvals/[id]/undo` | POST → `{ok}` | library |
| `albums` | GET → `AlbumView[]`; POST `{name}` → `AlbumView` | library |
| `albums/[id]` | GET `?cursor=` → `AlbumDetail`; PATCH `{name?, coverId?, remove?: id[]}`; DELETE (photos stay) | library |
| `find` | GET `?q=&drop=<chipId,…>` → `FindResult` | library |
| `faces` | GET → `{people: {identityId, model, signatures: number[][]}[]}`; POST `{identityId, model, source, items:[{mediaId, signature:number[]}], consent:true, minor:boolean}`; DELETE `?identity=<id>` | faces |
| `cleanup` | GET → `CleanupView`; POST `{remove?: id[], keep?: id[], restore?: id[]}` → `CleanupView` | care |
| `phone` | GET → `PhoneView`; POST `{asked: id[]}` or `{gone: id[]}` → `PhoneView` | care |
| `drive/connect` | GET → 302 to Google (`?back=welcome\|storage`) | drive |
| `drive/callback` | GET → 302 back, with `?drive=ok\|<code>` | drive |
| `drives` | GET → `DriveView[]`; PATCH `{order?: id[], id?, paused?, label?}` → `DriveView[]`; DELETE `?id=` → `DriveView[]` | drive |
| `uploads` | GET → `UploadView[]`; POST `{mediaId, fingerprint}` → `{upload: UploadView, url}` | drive |
| `uploads/[id]` | GET → `{upload, url, offset}` (server asks Google where to carry on); POST `{sha256}` finish → `{upload, receipt}`; DELETE → cancel | drive |
| `play/[id]` | POST `{download?: true}` → `{url, mime, note?}` (a ticket good for 5 minutes) | drive |
| `stream/[ticket]` | GET with `Range` → bytes | drive |
| `caretaker` | GET → `CaretakerView`; POST → run now | drive |
| `caretaker/tick` | POST bearer → `{done, checked, problems}` | drive |
| `rooms` | GET → `RoomView[]`; POST `{name}` → `RoomDetail` | rooms |
| `rooms/[id]` | GET → `RoomDetail`; PATCH `{name?, state?, allowUpload?, allowDownload?, removeMember?, revokeInvite?}` | rooms |
| `rooms/[id]/invites` | POST `{email, role}` → `{link}` (shown once; nothing is emailed) | rooms |
| `rooms/[id]/versions` | POST `{mediaId, cutName?, note?}` → `RoomDetail`; PATCH `{id, state}` | rooms |
| `rooms/[id]/comments` | POST `{versionId, atMs, body, parentId?}`; PATCH `{id, done}` → `VersionView` | rooms |
| `guest/claim` | POST `{token}` → `{roomId}` | rooms |
| `guest/[id]` | GET → `GuestRoom`; POST `{comment?}\|{decision?}\|{recognition?}` → `GuestRoom` | rooms |
| `jobs/claim`, `jobs/result` | POST bearer, for the PC helper | jobs |

## Cross-module server functions (import, do not re-write)
- `LIB/server/views.ts` (library): `fileViews(who, rows)`, `fileView`, `receiptOf`.
- `LIB/server/drive/index.ts` (drive): `drives(userId)`, `accessToken(driveId)`, `queueOriginals(userId, mediaIds)`, `verifyLocation(locationId)`, `trashOriginal(mediaId)`, `revokeAll(userId)`.
- `LIB/server/rooms.ts` (rooms): `roomAccess(who, roomId)` → `"owner" | "reviewer" | "viewer" | null`, `mayPlay(who, mediaId)`.

## Browser modules
- `LIB/client.ts` (core): `api.get/post/patch/del(path, body)`; throws `ApiFailure` with `.button`; logs unexpected failures with `reportCaught`.
- `LIB/sort/` (sort): `sortFiles(files: File[], onProgress): AsyncIterable<SortUpdate>`; signatures; nothing about faces runs unless `settings.faceGrouping`.
- `LIB/people.ts` (sort): `people()`, `nameFace({pileId, name, minor, remember})`, `questions()`, `answer()`, built on `src/lib/identity`.
- `LIB/upload/` (drive): `uploader` singleton: `add(files, {roomId?})`, `resume(id, file)`, `subscribe()`; originals wait in IndexedDB until verified.
- `LIB/voice.ts` (core): `dictate()` and `recordNote()`.
