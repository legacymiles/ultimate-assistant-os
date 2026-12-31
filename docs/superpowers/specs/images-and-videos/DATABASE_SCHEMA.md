# Images & Videos: data model

> Built first. Originals live in the account's Google Drives. The site holds small previews, words,
> sealed face signatures and a ledger of where every original is. Page ids match `sitemap.json`.
> The six technical decisions behind this model, with sources, are in `IMPLEMENTATION_PLAN.md`.

## Conventions

- Tables are `public.media_*`. `user_id uuid not null references auth.users(id) on delete cascade` is always the **account that owns the row**, never the client looking at it.
- `id uuid primary key default gen_random_uuid()` and `created_at timestamptz not null default now()` are on every table unless noted.
- Children carry `user_id` as well, with a composite foreign key `(user_id, parent_id) -> parent(user_id, id)`, so a row can never point into another account.
- Migrations only add, and are safe to run twice, like the rest of `supabase/migrations`.
- Three access classes, on top of route checks:

| Class | RLS | Who uses it |
|---|---|---|
| **A, owner rows** | one policy, `for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)` (as in `finance_bill_payments`) | routes, through the signed-in session client, so RLS is real protection |
| **B, server only** | RLS on, **no policy** (as in `server_docs`, `queue_*`) | service role, after the route has checked the caller. For anything sealed or holding an upload link |
| **C, room rows** | owner policy, plus member policies through `media_is_room_member()` | owner and invited clients |

## Entities

| Table | Purpose | Class | Read | Write |
|---|---|---|---|---|
| `media_accounts` | settings, consent, caretaker switches | A | owner | owner |
| `media_files` | one row per photo or video | A | owner | owner |
| `media_previews` | where each small preview lives | A | owner | owner |
| `media_drives` | ordered Drive chain, sealed tokens, free space | B | owner, through a route that omits sealed columns | server |
| `media_locations` | the location ledger | A read, B write | owner | server only |
| `media_piles`, `media_pile_items` | intake piles | A | owner | owner |
| `media_approvals` | every yes, append only | A (select, insert) | owner | owner, no update or delete |
| `media_albums`, `media_album_items` | the drawer | A | owner | owner |
| `media_face_signatures` | sealed signatures | B | owner's own, opened by a route | server |
| `media_words`, `media_notes` | words, typed and spoken notes | A | owner | owner |
| `media_transcripts` | speech with times | A | owner | server, owner corrects |
| `media_rooms` | client rooms | C | owner, members | owner |
| `media_room_members` | who may enter, and their own choices | C | owner; a member sees their own row | server |
| `media_room_invites` | hashed invite links | B | server | server |
| `media_room_versions` | v1, v2, v3 of a cut | C | owner, members | owner |
| `media_room_comments` | timed comments | C | owner, members | author, owner |
| `media_room_approvals` | approve or ask for changes | C | owner, members | member adds, nobody edits |
| `media_upload_sessions` | resumable uploads | B | uploader, through a route that omits the link | server |
| `media_drive_holds` | space promised to an upload that is just starting | B | server | server |
| `media_jobs` | work for the PC or the media Worker | B | owner, status only | server |
| `media_caretaker_runs`, `media_caretaker_actions` | nightly log | A read, B write | owner | server |

## Columns

### media_accounts (primary key `user_id`)
| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `face_grouping_at` | timestamptz | yes | | null = off. No signature is computed while null |
| `face_notice_version` | int | yes | | which wording was agreed to |
| `minors_attested_at` | timestamptz | yes | | "I am the parent or guardian" |
| `caretaker_on` | boolean | no | true | |
| `reserve_bytes` | bigint | no | 1 GiB | kept free on every Drive |
| `migrated_at`, `migration_report` | timestamptz, jsonb | yes | | counts from the old Photos tab |

Match thresholds stay in the existing `identity-settings:v1`.

### media_files
| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `user_id` | uuid | no | | owner |
| `kind` | text | no | | `photo` \| `video` |
| `name`, `mime` | text | no | | original file name and type |
| `bytes` | bigint | no | | |
| `sha256` | text | yes | | computed on the device while uploading |
| `width`, `height`, `duration_ms` | int | yes | | |
| `taken_at` | timestamptz | yes | | EXIF, else the file date |
| `taken_at_source` | text | no | `'file'` | `exif` \| `phone` \| `file` \| `typed` |
| `place` | text | yes | | words only, never coordinates |
| `source` | text | no | | `phone` \| `upload` \| `room` \| `legacy` |
| `room_id` | uuid | yes | | set = client footage, kept out of family piles, faces and search |
| `uploaded_by` | uuid | yes | | a client who added it |
| `approved_at` | timestamptz | yes | | **no original goes to Drive while null** |
| `device_ref` | text | yes | | the phone's own id, as in `dashboard/inbox.ts` |
| `phone_state` | text | no | `'unknown'` | `unknown` \| `on_phone` \| `safe` \| `asked` \| `gone` |
| `phash`, `sharpness` | text, real | yes | | duplicates and blur, from `photos/fingerprint.ts` |
| `duplicate_of` | uuid | yes | | |
| `extra_decision` | text | yes | | `keep` \| `remove`, from **cleanup** |
| `legacy_item_id` | text | yes | | Recall item it came from |
| `trashed_at` | timestamptz | yes | | 30 days to undo |

Indexes: `(user_id, taken_at desc)`; `(user_id, phone_state)`; `(user_id, phash)`; `(room_id)`; unique `(user_id, id)`, `(user_id, legacy_item_id)`, `(user_id, device_ref)`; `(user_id, sha256)`, not unique, because a double is offered for clean-up rather than refused.

### media_previews (primary key `media_id, variant`)
`user_id`, `media_id`, `variant` (`thumb` \| `poster` \| `strip`), `bucket` default `'media-previews'`, `object_key`, `mime`, `bytes int`, `width`, `height`.

- They live in the **private** Supabase bucket `media-previews`, through the existing `src/lib/server/blobStore.ts`. No storage policy; routes hand out signed links that last 10 minutes.
- Key: `<user_id>/<media_id>/<variant>.<ext>`. WebP, or JPEG where the browser cannot write WebP.
- Budget, enforced on write: photo thumb 40 KB (480 px), video poster plus 6-frame strip 120 KB. So 1,000 photos use at most 40 MB of site storage.
- Full-size viewing streams from Drive and is not stored on the site.

### media_drives (class B)
| Column | Type | Null | Notes |
|---|---|---|---|
| `user_id` | uuid | no | owner |
| `position` | int | no | fill order. Unique `(user_id, position)`, deferrable so it can be reordered |
| `google_sub`, `email` | text | no | unique `(user_id, google_sub)`: one Google account appears once |
| `refresh_token_sealed` | text | yes | AES-256-GCM, account id bound in. Null once disconnected |
| `scopes` | text | no | `drive.file` only, plus the email |
| `root_folder_id` | text | yes | |
| `limit_bytes`, `used_bytes`, `trash_bytes` | bigint | yes | from Drive `about.storageQuota`. Null limit = unlimited |
| `measured_at` | timestamptz | yes | the gauge shows this time |
| `state` | text | no | `ready` \| `full` \| `needs_signin` \| `paused` \| `disconnected` |
| `last_error` | text | yes | plain words |

### media_locations: the ledger
| Column | Type | Null | Notes |
|---|---|---|---|
| `user_id`, `media_id`, `drive_id` | uuid | no | which file, which Drive |
| `role` | text | no | `original` \| `review` (small H.264 copy for playing) |
| `drive_file_id` | text | no | unique `(drive_id, drive_file_id)` |
| `folder_id`, `folder_path` | text | no | the receipt shows the path |
| `bytes` | bigint | no | as Drive reports it |
| `sha256`, `md5` | text | yes | as Drive reports them |
| `state` | text | no | `uploaded` \| `verified` \| `mismatch` \| `missing` \| `unreachable` \| `superseded` |
| `verified_at`, `last_checked_at`, `last_error` | | yes | |

- Partial unique index on `(media_id, role) where state <> 'superseded'`: one current home per role. Index `(user_id, last_checked_at nulls first)` for the caretaker.
- `verified` means Drive's checksum **and** size equal what the device computed, and the file is not in Drive's bin.
- Rows are never deleted while the file exists. Moving a file writes the new row, verifies it, then marks the old one `superseded`.

### Piles, approvals and albums
- **`media_piles`**: `user_id`, `kind` (`person` \| `event` \| `meme` \| `cooking` \| `place` \| `screenshot` \| `other`), `label` ("Woman 1"), `identity_id text`, `suggested_album_id`, `state` (`open` \| `approved` \| `dismissed`), `count int`. Index `(user_id, state, created_at desc)`.
- **`media_pile_items`** (primary key `pile_id, media_id`): `user_id`, `confidence real`, `removed_at`. Taking a wrong photo out sets `removed_at`. Partial unique `(media_id) where removed_at is null`: a photo sits in one pile at a time.
- **`media_approvals`**: `user_id`, `pile_id`, `album_id`, `media_ids uuid[]`, `action` (`approve` \| `undo`), `by_user_id`.
- **`media_albums`**: `user_id`, `name`, `kind`, `identity_id text`, `cover_media_id`, `legacy_category_id text`, `position`. Unique `(user_id, lower(name))` and `(user_id, legacy_category_id)`.
- **`media_album_items`** (primary key `album_id, media_id`): `user_id`, `approval_id` not null. No album entry exists without a yes.

### media_face_signatures (class B)
| Column | Type | Null | Notes |
|---|---|---|---|
| `user_id` | uuid | no | |
| `identity_id` | text | **no** | the Profiles person id from `src/lib/identity/registry.ts`. An unnamed face has no row |
| `media_id` | uuid | yes | the photo it came from |
| `model` | text | no | `sface-2021dec`. Signatures from different models are never compared |
| `signature_sealed` | text | no | 128 numbers, sealed with `IDENTITY_ENC_KEY`, account id bound in |
| `source` | text | no | `profile_ref` \| `named_pile` \| `confirmed` |

- Index `(user_id, identity_id)`; at most 12 per person, enforced by the route.
- **Names, aliases and consent stay in Profiles** (`profiles:v1`, `faceConsent`). There is no people table here. Naming a pile creates or picks a Profiles person, then stores signatures.
- "Woman 1" signatures stay in that browser's IndexedDB, are never uploaded, and are dropped when the pile is named, dismissed or 30 days old. A second device therefore regroups unnamed faces for itself.
- With no `IDENTITY_ENC_KEY`, nothing is stored and signatures are rebuilt per device, as `identity/faces.ts` does today.

### Words and notes
- **`media_words`**: `user_id`, `media_id`, `word` (lower case), `label` (as shown), `kind` (`person` \| `event` \| `holiday` \| `place` \| `thing`), `source` (`typed` \| `spoken` \| `suggested`), `state` (`suggested` \| `kept` \| `removed`), `identity_id text`, `confidence real`. Unique `(media_id, kind, word)`. Index `(user_id, word) where state <> 'removed'`. A removed word stays as a marker, so it is never suggested again. The holiday list is `photos/occasions.ts`.
- **`media_notes`**: `user_id`, `media_id`, `body`, `source` (`typed` \| `spoken`), `audio_key` (preview bucket, 60 seconds at most), `tsv tsvector generated always as (to_tsvector('english', body)) stored`. GIN on `tsv`.

### media_transcripts
One row per spoken segment: `user_id`, `media_id`, `start_ms int`, `end_ms int`, `body`, `lang`, `engine`, `edited_at`, generated `tsv` with GIN. Index `(media_id, start_ms)`. A hit opens the video at `start_ms`.

### Client rooms
- **`media_rooms`**: `user_id`, `name`, `client_ref text` (existing client-folder project id), `state` (`open` \| `archived`), `allow_upload`, `allow_download`.
- **`media_room_members`**: `room_id`, `user_id` (room owner), `member_user_id`, `email`, `role` (`viewer` \| `reviewer`), `recognition_agreed_at`, `recognition_notice_version`, `revoked_at`. Unique `(room_id, member_user_id)`.
- **`media_room_invites`**: `room_id`, `user_id`, `email`, `token_hash` (SHA-256, the link itself is never stored), `expires_at` (14 days), `claimed_by`, `claimed_at`, `revoked_at`. Unique `token_hash`. The invited role has no column: the last letter of the link says it (`v` viewer, `r` reviewer), and changing that letter breaks the hash.
- **`media_room_versions`**: `room_id`, `user_id`, `cut_name`, `number int`, `media_id`, `note`, `state` (`draft` \| `shared` \| `approved` \| `changes`). Unique `(room_id, cut_name, number)`.
- **`media_room_comments`**: `room_id`, `version_id`, `author_user_id`, `author_name`, `at_ms int`, `body`, `parent_id`, `resolved_at`. Index `(version_id, at_ms)`.
- **`media_room_approvals`**: `room_id`, `version_id`, `by_user_id`, `decision` (`approved` \| `changes`), `note`. Append only; the latest wins.

### media_upload_sessions (class B)
`user_id`, `uploaded_by`, `media_id`, `drive_id`, `session_uri_sealed`, `origin`, `bytes_total`, `bytes_confirmed`, `fingerprint` (name, size, modified time and first and last MiB hash, to recognise the same file picked again), `state` (`open` \| `paused` \| `finishing` \| `done` \| `expired` \| `failed`), `expires_at` (Google's one week), `last_error`. Index `(user_id, state)`.

### media_drive_holds (class B)
`media_id` (primary key), `user_id`, `drive_id`, `bytes`, `created_at`. Written and cleared only inside `media_reserve_drive()`, so two uploads that start in the same second cannot both take the last space. A hold is ignored after ten minutes.

### media_jobs (class B)
`user_id`, `media_id`, `kind` (`transcribe` \| `review_copy` \| `transit_to_drive`), `runner` (`pc` \| `worker`), `state` (`queued` \| `leased` \| `done` \| `failed`), `lease_until`, `attempts int`, `last_error`. Claimed with `for update skip locked`, as `queue_claim` does. Unique `(media_id, kind) where state in ('queued','leased')`.

### Caretaker
- **`media_caretaker_runs`**: `user_id`, `started_at`, `finished_at`, `state` (`running` \| `ok` \| `attention` \| `failed`), `cursor jsonb`, `checked`, `verified`, `repaired`, `problems int`, `summary`. Unique `(user_id) where state = 'running'`.
- **`media_caretaker_actions`**: `run_id`, `user_id`, `media_id`, `drive_id`, `action`, `result`, `detail`. Kept 90 days.

## Rules the database enforces

1. **`media_reserve_drive(p_user, p_media, p_bytes)`**, security definer, service role only. It locks the account's drives and picks the first `ready` one by `position` where `limit - used - unsent bytes of open sessions - reserve_bytes >= p_bytes`. Two uploads cannot claim the same space. It refuses a file whose `approved_at` is null.
2. **A trigger on `media_locations`** refuses `role = 'original'` for an unapproved file. Together with rule 1 this is C8 as a guarantee, not a screen.
3. **`media_is_room_member(p_room uuid)`**: `language sql stable security definer set search_path = public`, true when `auth.uid()` has an unrevoked row. Being security definer avoids a policy that calls itself.
4. **View `media_safe_to_delete`**, with `security_invoker`: phone items with a `device_ref`, a current `verified` original checked in the last 7 days, and not in the bin. **phone** reads only this.

### Class C policies
| Table | Members may | Condition |
|---|---|---|
| rooms | select | `media_is_room_member(id)` |
| members | select | `member_user_id = auth.uid()` |
| versions | select | member and `state <> 'draft'` |
| comments | select, insert | member; insert also needs `author_user_id = auth.uid()` and role `reviewer`. Update only their own |
| approvals | select, insert | member; insert also needs `by_user_id = auth.uid()` and role `reviewer` |

The owner has `auth.uid() = user_id` on rooms, members and versions. Comments and approvals check the parent room's owner. Members have **no** policy on `media_files`, words, locations or drives: **guest** gets a whitelisted view from a route, the way Client Review's `portalView` works.

## Existing photos move without loss

Today a filed photo is a Recall item with a small inline preview. Its full bytes are in **one browser's IndexedDB** (`recall/files.ts`) or, once offloaded, in Drive under `attachment.driveFileId`. People, folders and rules are in `recall-photos:v1`; the unfiled queue is on the device only.

1. **Count first.** The importer lists every image and video item and shows the total.
2. **Copy, never move.** One `media_files` row per item, keyed by `legacy_item_id`, so running it again changes nothing. `approved_at` is the item's filed date, because the owner already said yes.
3. **Preview** from the inline thumbnail, or from the full file where this browser has it.
4. **Original already in Drive:** write a ledger row as `uploaded`; the server re-reads Drive before it becomes `verified`. This needs the same Google client id as today, because `drive.file` only shows an app its own files.
5. **Original only in a browser:** it uploads when Images & Videos is opened **on that device**. Each device reports what it holds.
6. **Original found nowhere:** kept with its preview and listed by name as "original not found". Never dropped.
7. Folders become albums (`legacy_category_id`), occasion tags become words, `identityId` links carry over. People without a profile go to **who** for the owner to match.
8. The waiting queue becomes piles, with `approved_at` left null.
9. The report compares old count, new count and originals verified. The old keys, IndexedDB files and Photos tab are **not removed** by this build. Retiring them is a separate step after the counts match on every device and the owner agrees.

## Deleting

- **Remove a photo:** the bin for 30 days, then the preview, words and signatures go. The Drive original goes to Drive's bin only if the owner ticked that.
- **Turn faces off for a person:** their signatures are deleted at once, everywhere. Words the owner typed stay.
- **Delete my data (settings):** every row, preview, voice note and signature goes and Google access is revoked. Originals stay in the owner's own Drives unless they choose otherwise.
- **Export:** a JSON file of files, words, albums, notes, transcripts and Drive locations. No tokens, no signatures.

## Seed data (local demo mode, no keys)

The invented family and music-video stills in `design/photos`: piles "Woman 1", "Kid 1", "Old man 1", Cooking, Memes and "At the lake"; an album "Christmas"; two Drives, one 96% full; one room, "Nova", with two versions, three timed comments and one approval; one caretaker run with one repair. Demo rows are never written to Supabase.

## Migrations, in order

1. `20261230100000_images_videos_core.sql`: accounts, files, previews, drives, locations, piles, approvals, albums, signatures, words, notes, transcripts.
2. `20261230100100_images_videos_rooms.sql`: rooms, members, invites, versions, comments, approvals, the member function.
3. `20261230100200_images_videos_work.sql`: upload sessions, jobs, caretaker, the reserve function, approval trigger and safe-to-delete view.
4. `20261230100300_images_videos_bucket.sql`: the private `media-previews` bucket, no policies.
