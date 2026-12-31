// The invented family and client in the preview (no accounts connected). Every
// number a page shows is a true count of these rows. Never written to Supabase:
// only the sample file in server/repo.ts reads it.

import { SAMPLE_USER } from "./server/access";
import { seal } from "./server/seal";
import type { Db } from "./server/repo";
import type { AlbumRow, FileRow, LocationRow, PileKind, WordKind } from "./types";

const GIB = 2 ** 30, MIB = 2 ** 20, HOUR = 3_600_000, DAY = 24 * HOUR;

const uid = (group: number, n: number) => `${String(group).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** The invented client. In the preview, the guest page acts as this person. */
export const SAMPLE_CLIENT = uid(0, 2);
export const SAMPLE_ROOM = uid(9, 1);

// name | where it sits | words | month taken | width x height | video seconds
const RAW = `brandy-1|w1|kitchen laughing home|2026-03|896x1152
brandy-2|w1|beach summer vacation|2026-07|896x1152
brandy-3|w1|christmas holiday tree red jumper|2026-12|1000x1000
brandy-4|w1|city night friends out|2026-09|896x1152
brandy-5|w1|sofa nap dog home|2026-11|896x1152
brandy-6|w1|wedding party gold dress|2026-06|896x1152
not-brandy|w1|office work glasses|2026-02|896x1152
kid-1|k1|bike outside first ride|2026-04|896x1152
kid-2|k1|birthday cake candles party|2026-05|1000x1000
kid-3|k1|halloween robot costume|2026-10|896x1152
kid-4|k1|spaghetti dinner messy food|2026-01|896x1152
kid-5|k1|rain puddle raincoat|2026-03|896x1152
grandpa-1|o1|porch morning|2026-02|896x1152
grandpa-2|o1|fishing lake summer|2026-06|1000x778
grandpa-3|o1|dominoes park friends|2026-08|896x1152
meme-dog|mm|meme funny dog sunglasses|2026-03|1000x1000
meme-dog-2|mm|meme funny dog blanket|2026-04|900x900
meme-cat|mm|meme funny cat laptop taxes|2026-09|1000x1000
cooking-1|ck|cooking gumbo shrimp food|2026-01|1000x1000
cooking-2|ck|cooking dough baking food|2026-09|1000x1000
christmas|xm|christmas holiday tree presents family|2026-12|1000x778
thanksgiving|tg|thanksgiving holiday turkey dinner family|2026-11|1000x778
lake|lk|birthday lake grandma cake party summer|2026-08|1000x778
lake-blur|lk|birthday lake party|2026-08|900x700
mama-1|ma|mama church hat laughing|2026-04|896x1152
baby-1|bb|baby quilt grass laughing|2026-05|896x1152
beach-1|bc|beach summer family sea|2026-07|900x700
wedding-1|wd|wedding dancing lights party|2026-06|900x700
cookout-1|bq|cookout food ribs grill family|2026-07|900x700
mv-1|nv|music video rooftop night nova|2026-11|1000x562|42
mv-2|nv|music video car sunset nova|2026-08|1000x562|78
mv-3|nv|music video dancers warehouse smoke nova|2026-10|1000x562|125`;

// Measured on these pictures with sort/pixels.ts's rule, in the order above. lake-blur is the 218.
const SHARP = [659, 468, 1489, 926, 707, 1001, 486, 1328, 289, 566, 504, 1746, 576, 1209, 2494, 585, 761, 903, 625, 329, 1635, 2209, 2048, 218, 587, 772, 801, 1385, 2205, 499, 603, 483];

const PILES: [string, string, PileKind][] = [
  ["w1", "Woman 1", "person"], ["k1", "Kid 1", "person"], ["o1", "Old man 1", "person"], ["mm", "Memes", "meme"],
  ["ck", "Cooking", "cooking"], ["xm", "Christmas", "event"], ["tg", "Thanksgiving", "event"], ["lk", "Lake birthday", "event"],
];
const ALBUMS: [string, string, PileKind][] = [
  ["ma", "Mama", "person"], ["bb", "Baby Ray", "person"], ["bc", "Beach day", "place"], ["wd", "Keisha's wedding", "event"], ["bq", "Cookouts", "event"],
];
const TALK: [number, string][] = [
  [3, "City's asleep but we're up on the roof"], [11, "Ride out, ride out, windows down"], [17, "Everybody jump when the lights come on"],
  [29, "Mama called, said she's proud of the kid"], [36, "Up on the roof till the sun comes up"],
];

const HOLIDAYS = new Set(["christmas", "thanksgiving", "halloween"]);
const EVENTS = new Set(["birthday", "wedding", "party", "vacation", "cookout", "church"]);
const PLACES = new Set(["kitchen", "home", "beach", "city", "office", "porch", "lake", "park", "rooftop", "warehouse", "outside"]);
const kindOf = (w: string): WordKind => (HOLIDAYS.has(w) ? "holiday" : EVENTS.has(w) ? "event" : PLACES.has(w) ? "place" : "thing");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function seedDb(now: number = Date.now()): Partial<Db> {
  const at = (ago: number) => new Date(now - ago).toISOString();
  const lastNight = at(9 * HOUR), keptAt = at(20 * DAY);
  const own = (group: number, n: number, ago: number) => ({ id: uid(group, n), user_id: SAMPLE_USER, created_at: at(ago) });
  const FAMILY = uid(4, 1), STUDIO = uid(4, 2);

  const items = RAW.split("\n").map((line, i) => {
    const [name, set, words, month, size, secs] = line.split("|");
    const [width, height] = size.split("x").map(Number);
    const album = ALBUMS.find(([k]) => k === set);
    return { n: i + 1, id: uid(1, i + 1), photo: name, set, words: words.split(" "), month, width, height, secs: secs ? +secs : null, album, client: set === "nv" };
  });

  const files: FileRow[] = items.map((p) => {
    const done = !!p.album || p.client;
    // The wedding came from a computer, so the phone never had it.
    const phone = !p.client && p.photo !== "wedding-1";
    return {
      ...own(1, p.n, done ? 20 * DAY + p.n * 60_000 : 2 * HOUR + p.n * 60_000),
      kind: p.secs ? "video" : "photo",
      name: p.secs ? `NOVA_ROOFTOP_${p.n}.mov` : `IMG_${4100 + p.n * 7}.jpg`,
      mime: p.secs ? "video/quicktime" : "image/jpeg",
      bytes: p.secs ? Math.round(p.secs * 26.5 * MIB) : Math.round((2.4 + ((p.n * 37) % 29) / 10) * MIB),
      sha256: done ? String(p.n).padStart(64, "a") : null,
      width: p.secs ? 3840 : p.width * 3, height: p.secs ? 2160 : p.height * 3,
      duration_ms: p.secs ? p.secs * 1000 : null,
      taken_at: `${p.month}-${String(3 + ((p.n * 5) % 22)).padStart(2, "0")}T1${p.n % 9}:24:00.000Z`,
      taken_at_source: p.secs ? "file" : "exif",
      place: null, source: p.client ? "room" : phone ? "phone" : "upload",
      room_id: p.client ? SAMPLE_ROOM : null, uploaded_by: SAMPLE_USER,
      approved_at: done ? keptAt : null,
      device_ref: phone ? `sample-iphone/${p.photo}` : null, phone_state: phone ? "on_phone" : "unknown",
      phash: (BigInt(p.n) * 0x9e3779b97f4a7c15n & 0xffffffffffffffffn).toString(16).padStart(16, "0"),
      sharpness: SHARP[p.n - 1],
      duplicate_of: null, extra_decision: null, legacy_item_id: null, trashed_at: null,
    };
  });
  const byName = (name: string) => files[items.findIndex((p) => p.photo === name)];

  // The cookout picture was saved twice; the second one came back smaller.
  const cookout = byName("cookout-1");
  const double: FileRow = {
    ...cookout, id: uid(1, 90), name: "IMG_4303 (1).jpg", created_at: at(3 * HOUR), bytes: Math.round(0.9 * MIB), sha256: null, width: 1350, height: 1050,
    approved_at: null, device_ref: "sample-iphone/cookout-1-copy", sharpness: 1180, duplicate_of: cookout.id,
  };
  files.push(double);

  const keptItems = items.filter((p) => p.album || p.client);
  const locations: LocationRow[] = keptItems.map((p) => ({
    ...own(5, p.n, 20 * DAY), media_id: p.id, drive_id: p.client ? STUDIO : FAMILY, role: "original",
    drive_file_id: `sample-${p.photo}`, folder_id: `sample-folder-${p.set}`,
    folder_path: `Shoebox/${p.client ? "Nova" : p.album![1]}`,
    bytes: files[p.n - 1].bytes, sha256: files[p.n - 1].sha256, md5: null, state: "verified", verified_at: keptAt, last_checked_at: lastNight, last_error: null,
  }));

  const albums: AlbumRow[] = ALBUMS.map(([key, name, kind], i) => ({
    ...own(3, i + 1, 20 * DAY - i * HOUR), name, kind, identity_id: null, cover_media_id: items.find((p) => p.set === key)!.id, legacy_category_id: null, position: i,
  }));
  const kept = ALBUMS.map(([key], i) => ({ album: uid(3, i + 1), approval: uid(6, i + 1), ids: items.filter((p) => p.set === key).map((p) => p.id), ago: 20 * DAY - i * HOUR }));

  let w = 0;
  const words = items.flatMap((p) => {
    const done = !!p.album || p.client;
    const labels: [string, WordKind][] = p.words.filter((x) => x !== "mama" && x !== "nova").map((x) => [cap(x), kindOf(x)]);
    if (p.album?.[2] === "person") labels.unshift([p.album[1], "person"]);
    if (p.client) labels.unshift(["Nova", "person"]);
    return labels.map(([label, kind]) => ({
      ...own(7, ++w, done ? 20 * DAY : 2 * HOUR), media_id: p.id, word: label.toLowerCase(), label, kind,
      source: done ? "typed" as const : "suggested" as const, state: done ? "kept" as const : "suggested" as const, identity_id: null, confidence: done ? null : 0.8,
    }));
  });

  const V = (n: number) => uid(10, n), mv = (n: number) => byName(`mv-${n}`).id;
  const say = (n: number, version: number, who: "Nova" | "You", sec: number, body: string, ago: number, doneAgo?: number) => ({
    ...own(11, n, ago), room_id: SAMPLE_ROOM, version_id: V(version), author_user_id: who === "Nova" ? SAMPLE_CLIENT : SAMPLE_USER, author_name: who,
    at_ms: sec * 1000, body, parent_id: null, resolved_at: doneAgo === undefined ? null : at(doneAgo),
  });
  const RUN = uid(13, 1);
  const act = (n: number, media: string | null, drive: string | null, action: string, result: "ok" | "fixed", detail: string) => ({
    ...own(14, n, 9 * HOUR - n * 1000), run_id: RUN, media_id: media, drive_id: drive, action, result, detail,
  });

  return {
    media_accounts: [{
      user_id: SAMPLE_USER, created_at: at(40 * DAY), face_grouping_at: at(40 * DAY), face_notice_version: 1, minors_attested_at: at(40 * DAY),
      caretaker_on: true, reserve_bytes: GIB, migrated_at: null, migration_report: null,
    }],
    media_files: files,
    media_previews: [...items.map((p) => ({ id: p.id, photo: p.photo, video: !!p.secs, width: p.width, height: p.height })), { id: double.id, photo: "cookout-1", video: false, width: 900, height: 700 }]
      .flatMap((p) => (p.video ? ["thumb", "poster"] as const : ["thumb"] as const).map((variant) => ({
        media_id: p.id, variant, user_id: SAMPLE_USER, created_at: at(2 * HOUR), bucket: "sample", object_key: `${p.photo}.jpg`, mime: "image/jpeg", bytes: 40_000, width: p.width, height: p.height,
      }))),
    media_drives: [
      { ...own(4, 1, 40 * DAY), position: 1, google_sub: "sample-family", email: "family@example.com", label: "Family Drive", refresh_token_sealed: seal("drive-token", SAMPLE_USER, "refresh:sample-family"), scopes: "drive.file email", root_folder_id: "sample-root-1", limit_bytes: 15 * GIB, used_bytes: Math.round(14.1 * GIB), trash_bytes: 0, measured_at: lastNight, state: "ready", last_error: null },
      { ...own(4, 2, 38 * DAY), position: 2, google_sub: "sample-studio", email: "studio@example.com", label: "Studio Drive", refresh_token_sealed: seal("drive-token", SAMPLE_USER, "refresh:sample-studio"), scopes: "drive.file email", root_folder_id: "sample-root-2", limit_bytes: 2048 * GIB, used_bytes: 412 * GIB, trash_bytes: 0, measured_at: lastNight, state: "ready", last_error: null },
    ],
    media_locations: locations,
    media_piles: PILES.map(([key, label, kind], i) => ({
      ...own(2, i + 1, 2 * HOUR + i * 60_000), kind, label, identity_id: null, suggested_album_id: null, state: "open" as const, count: items.filter((p) => p.set === key).length,
    })),
    media_pile_items: items.flatMap((p) => {
      const i = PILES.findIndex(([k]) => k === p.set);
      return i < 0 ? [] : [{ pile_id: uid(2, i + 1), media_id: p.id, user_id: SAMPLE_USER, created_at: at(2 * HOUR), confidence: p.photo === "not-brandy" ? 0.41 : 0.88 + (p.n % 10) / 100, removed_at: null }];
    }),
    media_approvals: kept.map((k, i) => ({ ...own(6, i + 1, k.ago), pile_id: null, album_id: k.album, media_ids: k.ids, action: "approve" as const, by_user_id: SAMPLE_USER })),
    media_albums: albums,
    media_album_items: kept.flatMap((k) => k.ids.map((media_id) => ({ album_id: k.album, media_id, user_id: SAMPLE_USER, created_at: at(k.ago), approval_id: k.approval }))),
    media_words: words,
    media_notes: [
      { ...own(8, 1, 19 * DAY), media_id: byName("mama-1").id, body: "Easter Sunday. She picked that hat herself.", source: "typed", audio_key: null },
      { ...own(8, 2, 18 * DAY), media_id: byName("cookout-1").id, body: "This was at Mama's house, the day the grill caught fire.", source: "spoken", audio_key: null },
    ],
    media_transcripts: TALK.map(([sec, body], i) => ({ ...own(15, i + 1, 5 * DAY), media_id: mv(1), start_ms: sec * 1000, end_ms: (sec + 5) * 1000, body, lang: "en", engine: "sample", edited_at: null })),
    media_rooms: [{ ...own(9, 1, 25 * DAY), name: "Nova", client_ref: null, state: "open", allow_upload: true, allow_download: true }],
    media_room_members: [{ ...own(16, 1, 24 * DAY), room_id: SAMPLE_ROOM, member_user_id: SAMPLE_CLIENT, email: "nova@example.com", role: "reviewer", recognition_agreed_at: null, recognition_notice_version: null, revoked_at: null }],
    media_room_versions: [
      { ...own(10, 1, 18 * DAY), room_id: SAMPLE_ROOM, cut_name: "Rooftop video", number: 1, media_id: mv(2), note: "First pass, rough sound", state: "changes" },
      { ...own(10, 2, 10 * DAY), room_id: SAMPLE_ROOM, cut_name: "Rooftop video", number: 2, media_id: mv(3), note: "More dancers, less car", state: "changes" },
      { ...own(10, 3, 2 * DAY), room_id: SAMPLE_ROOM, cut_name: "Rooftop video", number: 3, media_id: mv(1), note: "New colour, tighter ending", state: "shared" },
    ],
    media_room_comments: [
      say(1, 1, "Nova", 24, "Too much of the car, not enough of us", 17 * DAY, 10 * DAY),
      say(2, 2, "Nova", 61, "Love this part. Keep it.", 9 * DAY, 2 * DAY),
      say(3, 3, "Nova", 12, "Can the intro be shorter?", DAY),
      say(4, 3, "You", 31, "New colour from here. Like it?", DAY - HOUR),
    ],
    media_room_approvals: [
      { ...own(12, 1, 17 * DAY), room_id: SAMPLE_ROOM, version_id: V(1), by_user_id: SAMPLE_CLIENT, decision: "changes", note: null },
      { ...own(12, 2, 9 * DAY), room_id: SAMPLE_ROOM, version_id: V(2), by_user_id: SAMPLE_CLIENT, decision: "changes", note: null },
    ],
    media_jobs: [
      { ...own(17, 1, 5 * DAY), media_id: mv(1), kind: "transcribe", runner: "pc", state: "done", lease_until: null, attempts: 1, last_error: null },
      { ...own(17, 2, 5 * DAY), media_id: mv(2), kind: "transcribe", runner: "pc", state: "queued", lease_until: null, attempts: 0, last_error: null },
      { ...own(17, 3, 5 * DAY), media_id: mv(3), kind: "transcribe", runner: "pc", state: "queued", lease_until: null, attempts: 0, last_error: null },
    ],
    media_caretaker_runs: [{
      ...own(13, 1, 9 * HOUR), started_at: lastNight, finished_at: at(9 * HOUR - 60_000), state: "ok", cursor: null,
      checked: locations.length, verified: locations.length, repaired: 1, problems: 0, summary: `Checked ${locations.length} files. Fixed 1.`,
    }],
    media_caretaker_actions: [
      act(1, null, FAMILY, "measure", "ok", "Family Drive is 94% full, so new files go to Studio Drive."),
      act(2, byName("cookout-1").id, FAMILY, "repair", "fixed", "A cookout photo was in Drive's bin. Put it back and checked it."),
      act(3, null, null, "verify", "ok", `Compared ${locations.length} files with their originals. None missing.`),
    ],
  };
}
