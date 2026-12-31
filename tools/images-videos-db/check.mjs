// Proves the Images & Videos migrations on a real Postgres (PGlite, in memory).
// Never touches Supabase.
//
//   npm i @electric-sql/pglite      (in any scratch folder, not this repo)
//   node tools/images-videos-db/check.mjs <that folder>/node_modules/@electric-sql/pglite
//
// Applies all four files TWICE, then acts as two owners, a client, a viewer, a
// removed client, a stranger and an anonymous visitor.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../..");
if (!process.argv[2]) { console.error("Pass the path to @electric-sql/pglite."); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(path.resolve(process.argv[2]), "dist/index.js")).href);
const db = new PGlite();

// What Supabase provides, as far as these files use it, including its habit of
// granting every new table to anon and authenticated.
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create table storage.buckets (id text primary key, name text not null, public boolean default false);
`);
const files = ["100000_images_videos_core", "100100_images_videos_rooms", "100200_images_videos_work", "100300_images_videos_bucket"];
for (const round of [1, 2]) for (const f of files) {
  try { await db.exec(readFileSync(path.join(root, `supabase/migrations/20261230${f}.sql`), "utf8")); }
  catch (e) { console.error(`FAIL  round ${round}, ${f}: ${e.message}`); process.exit(1); }
}

let bad = 0, good = 0;
const ok = (name, pass, got = "") => { pass ? good++ : bad++; console.log(`${pass ? "ok  " : "FAIL"}  ${name}${pass ? "" : `  got: ${got}`}`); };
ok("all four migrations apply twice", true);

const u = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const A = u(1), B = u(2), CLIENT = u(3), VIEWER = u(4), REMOVED = u(5), STRANGER = u(6);
const fA = u(101), fB = u(102), fRaw = u(103), clip = u(104), draftClip = u(105);
const d1 = u(201), d2 = u(202), dB = u(203), room = u(301), roomB = u(302), v1 = u(401), vDraft = u(402);

/** Run as somebody, in a transaction that is always undone unless `keep`. */
async function as(role, uid, sql, { keep = false } = {}) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}; select set_config('request.jwt.claim.sub', '${uid ?? ""}', true);`);
    const r = await db.query(sql);
    await db.exec("reset role");
    await db.exec(keep ? "commit" : "rollback");
    return { rows: r.rows, n: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec("rollback");
    return { error: e.message, code: e.code };
  }
}
const server = (sql) => as("service_role", null, sql, { keep: true });
const must = async (sql) => { const r = await server(sql); if (r.error) { console.error(`setup failed: ${r.error}\n${sql}`); process.exit(1); } return r; };
const refused = (name, r, like) => ok(name, !!r.error && (!like || like.test(r.error)), r.error ?? `${r.n} rows`);
const count = async (role, uid, t) => { const r = await as(role, uid, `select count(*)::int as n from ${t}`); return r.error ? r.error : r.rows[0].n; };

await db.exec([A, B, CLIENT, VIEWER, REMOVED, STRANGER].map((x) => `insert into auth.users values ('${x}');`).join(""));
await must(`insert into media_accounts (user_id) values ('${A}'), ('${B}')`);
await must(`insert into media_rooms (id, user_id, name) values ('${room}', '${A}', 'Nova'), ('${roomB}', '${B}', 'Other')`);
await must(`insert into media_files (id, user_id, kind, name, mime, bytes, source, approved_at, room_id) values
  ('${fA}', '${A}', 'photo', 'a.jpg', 'image/jpeg', 100, 'phone', now(), null), ('${fB}', '${B}', 'photo', 'b.jpg', 'image/jpeg', 100, 'phone', now(), null),
  ('${fRaw}', '${A}', 'photo', 'raw.jpg', 'image/jpeg', 100, 'phone', null, null),
  ('${clip}', '${A}', 'video', 'v1.mov', 'video/quicktime', 100, 'room', now(), '${room}'), ('${draftClip}', '${A}', 'video', 'v2.mov', 'video/quicktime', 100, 'room', now(), '${room}')`);
await must(`insert into media_drives (id, user_id, position, google_sub, email, scopes, limit_bytes, used_bytes, refresh_token_sealed) values
  ('${d1}', '${A}', 1, 'g1', 'one@example.com', 'drive.file', 16106127360, 15139759718, 'SEALED'), ('${d2}', '${A}', 2, 'g2', 'two@example.com', 'drive.file', 2199023255552, 442381631488, 'SEALED'),
  ('${dB}', '${B}', 1, 'g1', 'one@example.com', 'drive.file', null, 0, 'SEALED')`);
await must(`insert into media_locations (user_id, media_id, drive_id, drive_file_id, folder_id, folder_path, bytes) values ('${A}', '${fA}', '${d1}', 'x1', 'f', 'Shoebox', 100), ('${B}', '${fB}', '${dB}', 'x1', 'f', 'Shoebox', 100)`);
await must(`insert into media_words (user_id, media_id, word, label, kind, source) values ('${A}', '${fA}', 'mama', 'Mama', 'person', 'typed'), ('${B}', '${fB}', 'bob', 'Bob', 'person', 'typed')`);
await must(`insert into media_transcripts (user_id, media_id, start_ms, end_ms, body, engine) values ('${A}', '${clip}', 0, 10, 'hi', 'x')`);
await must(`insert into media_face_signatures (user_id, identity_id, model, signature_sealed, source) values ('${A}', 'p1', 'm', 'SEALED', 'confirmed')`);
await must(`insert into media_room_invites (user_id, room_id, email, token_hash, expires_at) values ('${A}', '${room}', 'x@example.com', 'hash', now() + interval '1 day')`);
await must(`insert into media_room_members (user_id, room_id, member_user_id, email, role, revoked_at) values
  ('${A}', '${room}', '${CLIENT}', 'c@example.com', 'reviewer', null), ('${A}', '${room}', '${VIEWER}', 'v@example.com', 'viewer', null), ('${A}', '${room}', '${REMOVED}', 'r@example.com', 'reviewer', now())`);
await must(`insert into media_room_versions (id, user_id, room_id, number, media_id, state) values ('${v1}', '${A}', '${room}', 1, '${clip}', 'shared'), ('${vDraft}', '${A}', '${room}', 2, '${draftClip}', 'draft')`);
await must(`insert into media_room_comments (user_id, room_id, version_id, author_user_id, author_name, at_ms, body) values ('${A}', '${room}', '${v1}', '${A}', 'You', 1, 'shared note'), ('${A}', '${room}', '${vDraft}', '${A}', 'You', 1, 'secret draft note')`);
await must(`insert into media_upload_sessions (user_id, uploaded_by, media_id, drive_id, session_uri_sealed, origin, bytes_total, fingerprint, expires_at, state) values ('${A}', '${A}', '${fA}', '${d1}', 'SEALED', 'o', 1, 'f', now(), 'done')`);
await must(`insert into media_jobs (user_id, media_id, kind, runner) values ('${A}', '${clip}', 'transcribe', 'pc')`);
await must(`insert into media_caretaker_runs (user_id) values ('${A}')`);

const all = (await db.query("select tablename from pg_tables where schemaname = 'public' and tablename like 'media_%' order by 1")).rows.map((r) => r.tablename);
const noRls = (await db.query("select relname from pg_class c join pg_namespace n on n.oid = relnamespace where nspname = 'public' and relkind = 'r' and relname like 'media_%' and not relrowsecurity")).rows;
ok(`row-level security is on for all ${all.length} tables`, all.length === 25 && !noRls.length, JSON.stringify([all.length, noRls]));

// ----- anonymous, stranger -----
let seen = [];
for (const t of [...all, "media_safe_to_delete"]) { const n = await count("anon", null, t); if (!/permission denied/.test(n)) seen.push([t, n]); }
ok("an anonymous visitor is refused on every table and the view", !seen.length, JSON.stringify(seen));
refused("an anonymous visitor cannot write", await as("anon", null, `insert into media_files (user_id, kind, name, mime, bytes, source) values ('${A}', 'photo', 'x', 'x', 1, 'phone')`), /permission denied/);
seen = [];
for (const t of all) { const n = await count("authenticated", STRANGER, t); if (typeof n === "number" && n) seen.push([t, n]); }
ok("a signed-in stranger sees no rows anywhere", !seen.length, JSON.stringify(seen));
refused("a stranger cannot make themselves an account (invite only)", await as("authenticated", STRANGER, `insert into media_accounts (user_id) values ('${STRANGER}')`), /permission denied/);

// ----- two owners -----
for (const [t, mine] of [["media_accounts", 1], ["media_files", 4], ["media_locations", 1], ["media_words", 1], ["media_rooms", 1]]) ok(`owner A sees only their own ${t}`, (await count("authenticated", A, t)) === mine, await count("authenticated", A, t));
for (const [t, mine] of [["media_files", 1], ["media_locations", 1], ["media_words", 1], ["media_rooms", 1], ["media_room_versions", 0], ["media_room_comments", 0], ["media_transcripts", 0], ["media_caretaker_runs", 0]]) ok(`owner B sees only their own ${t}`, (await count("authenticated", B, t)) === mine, await count("authenticated", B, t));
ok("B cannot change A's photo", (await as("authenticated", B, `update media_files set name = 'mine now' where id = '${fA}'`)).n === 0);
ok("B cannot delete A's photo", (await as("authenticated", B, `delete from media_files where id = '${fA}'`)).n === 0);
refused("B cannot write a row in A's name", await as("authenticated", B, `insert into media_words (user_id, media_id, word, label, kind, source) values ('${A}', '${fA}', 'z', 'Z', 'thing', 'typed')`), /row-level security/);
refused("B cannot hang a word on A's photo", await as("authenticated", B, `insert into media_words (user_id, media_id, word, label, kind, source) values ('${B}', '${fA}', 'z', 'Z', 'thing', 'typed')`), /foreign key/);
refused("even the server cannot link B's row to A's photo", await as("service_role", null, `insert into media_notes (user_id, media_id, body, source) values ('${B}', '${fA}', 'x', 'typed')`), /foreign key/);
refused("B cannot put a file in A's room", await as("authenticated", B, `update media_files set room_id = '${room}' where id = '${fB}'`), /foreign key/);
refused("B cannot hand their photo to A", await as("authenticated", B, `update media_files set user_id = '${A}' where id = '${fB}'`), /row-level security/);

// ----- server-only and server-written -----
for (const t of ["media_drives", "media_face_signatures", "media_room_invites", "media_upload_sessions", "media_jobs", "media_drive_holds"]) refused(`the owner's own session cannot read ${t}`, await as("authenticated", A, `select * from ${t}`), /permission denied/);
for (const [t, sql] of [["media_locations", "update media_locations set state = 'verified'"], ["media_transcripts", "delete from media_transcripts"], ["media_room_members", "update media_room_members set revoked_at = null"], ["media_caretaker_runs", "update media_caretaker_runs set state = 'ok'"]]) refused(`the owner's session cannot write ${t}`, await as("authenticated", A, sql), /permission denied/);
refused("a yes cannot be edited afterwards", await as("authenticated", A, "update media_approvals set action = 'undo'"), /permission denied/);

// ----- a client in a room -----
ok("the client sees the room they were invited to", (await count("authenticated", CLIENT, "media_rooms")) === 1);
ok("the client sees the shared version, not the draft", (await count("authenticated", CLIENT, "media_room_versions")) === 1);
ok("the client sees notes on the shared version, not on the draft", (await count("authenticated", CLIENT, "media_room_comments")) === 1);
ok("the client sees only their own membership", (await count("authenticated", CLIENT, "media_room_members")) === 1);
seen = [];
for (const t of all.filter((t) => !t.startsWith("media_room"))) { const n = await count("authenticated", CLIENT, t); if (typeof n === "number" && n) seen.push([t, n]); }
ok("the client sees no files, words, places, Drives or anything else", !seen.length, JSON.stringify(seen));
const note = (uid, version, name = "Nova", who = uid) => `insert into media_room_comments (user_id, room_id, version_id, author_user_id, author_name, at_ms, body) values ('${A}', '${room}', '${version}', '${who}', '${name}', 5, 'hello')`;
ok("a reviewer can add a note", !(await as("authenticated", CLIENT, note(CLIENT, v1))).error);
refused("a reviewer cannot write as someone else", await as("authenticated", CLIENT, note(CLIENT, v1, "You", A)), /row-level security/);
refused("a reviewer cannot write on a draft", await as("authenticated", CLIENT, note(CLIENT, vDraft)), /row-level security/);
ok("a reviewer cannot change the owner's note", (await as("authenticated", CLIENT, "update media_room_comments set body = 'x'")).n === 0);
refused("a viewer cannot write", await as("authenticated", VIEWER, note(VIEWER, v1)), /row-level security/);
refused("a viewer cannot approve", await as("authenticated", VIEWER, `insert into media_room_approvals (user_id, room_id, version_id, by_user_id, decision) values ('${A}', '${room}', '${v1}', '${VIEWER}', 'approved')`), /row-level security/);
ok("a reviewer can approve", !(await as("authenticated", CLIENT, `insert into media_room_approvals (user_id, room_id, version_id, by_user_id, decision) values ('${A}', '${room}', '${v1}', '${CLIENT}', 'approved')`)).error);
ok("a removed client sees no room, version or note", (await count("authenticated", REMOVED, "media_rooms")) + (await count("authenticated", REMOVED, "media_room_versions")) + (await count("authenticated", REMOVED, "media_room_comments")) === 0);
ok("the client cannot change a version or the room", (await as("authenticated", CLIENT, "update media_room_versions set state = 'approved'")).n === 0 && (await as("authenticated", CLIENT, "update media_rooms set allow_download = true")).n === 0);
refused("a family photo cannot become a room version", await as("service_role", null, `insert into media_room_versions (user_id, room_id, number, media_id) values ('${A}', '${room}', 9, '${fA}')`), /foreign key/);

// ----- the yes -----
const loc = (media) => `insert into media_locations (user_id, media_id, drive_id, drive_file_id, folder_id, folder_path, bytes) values ('${A}', '${media}', '${d2}', 'n1', 'f', 'Shoebox', 100)`;
refused("an unapproved original is refused, even from the server", await as("service_role", null, loc(fRaw)), /not been approved/);
ok("an approved original is accepted", !(await as("service_role", null, loc(clip))).error);
refused("a file has one current home", await as("service_role", null, loc(fA)), /unique/);

// ----- which Drive -----
const reserve = (media, bytes, keep = false) => as("service_role", null, `select media_reserve_drive('${A}', '${media}', ${bytes}) as id`, { keep });
ok("the first Drive is full past its reserve, so the second takes the file", (await reserve(clip, 100)).rows?.[0].id === d2);
refused("no Drive is reserved for an unapproved file", await reserve(fRaw, 100), /not approved/);
refused("no Drive is reserved for another account's file", await reserve(fB, 100), /not approved/);
for (const who of ["authenticated", "anon"]) refused(`${who} cannot call media_reserve_drive`, await as(who, A, `select media_reserve_drive('${A}', '${clip}', 1)`), /permission denied/);
const room2 = 2199023255552 - 442381631488 - 1073741824;
ok("the last of the space can be promised once", (await reserve(clip, room2, true)).rows?.[0].id === d2);
ok("the same space cannot be promised to a second file", (await reserve(draftClip, 1, true)).rows?.[0].id === null);
ok("asking again for the same file does not count it twice", (await reserve(clip, room2, true)).rows?.[0].id === d2);
await must(`update media_drives set state = 'paused' where id = '${d2}'`);
ok("a paused Drive is skipped", (await reserve(clip, 1)).rows?.[0].id === null);
await must(`update media_drives set state = 'ready' where id = '${d2}'`);
await must(`delete from media_drive_holds`);

// ----- safe to delete from the phone: the shared cases -----
const { cases } = JSON.parse(readFileSync(path.join(here, "safe-cases.json"), "utf8"));
const q = (v) => (v === null ? "null" : `'${v}'`);
for (const [i, c] of cases.entries()) {
  const id = u(900 + i);
  await must(`insert into media_files (id, user_id, kind, name, mime, bytes, source, approved_at, device_ref, phone_state, trashed_at) values ('${id}', '${A}', 'photo', 'c', 'image/jpeg', 100, 'phone', now(), ${q(c.deviceRef ? `ref${i}` : null)}, '${c.phone}', ${c.trashed ? "now()" : "null"})`);
  if (c.state) await must(`insert into media_locations (user_id, media_id, drive_id, role, drive_file_id, folder_id, folder_path, bytes, state, last_checked_at) values ('${A}', '${id}', '${d2}', '${c.role}', 'case${i}', 'f', 'p', ${c.sameSize ? 100 : 99}, '${c.state}', ${c.checkedDaysAgo === null ? "null" : `now() - interval '${c.checkedDaysAgo} days'`})`);
}
const listed = new Set((await as("authenticated", A, "select media_id from media_safe_to_delete")).rows.map((r) => r.media_id));
for (const [i, c] of cases.entries()) ok(`phone: ${c.name} -> ${c.safe ? "safe" : "stays"}`, listed.has(u(900 + i)) === c.safe, listed.has(u(900 + i)));
ok("B sees none of A's phone photos through the view", (await count("authenticated", B, "media_safe_to_delete")) === 0);

// ----- the rest -----
ok("the previews bucket is private", (await db.query("select public from storage.buckets where id = 'media-previews'")).rows[0]?.public === false);
await must(`insert into media_files (id, user_id, kind, name, mime, bytes, source, duplicate_of) values ('${u(990)}', '${A}', 'photo', 'dup', 'image/jpeg', 1, 'phone', '${fRaw}')`);
await must(`delete from media_files where id = '${fRaw}'`);
const dup = (await db.query(`select user_id, duplicate_of from media_files where id = '${u(990)}'`)).rows[0];
ok("deleting a kept photo frees its double without losing the double's owner", dup.user_id === A && dup.duplicate_of === null, JSON.stringify(dup));
await db.exec(`delete from auth.users where id = '${A}'`);
let left = 0;
for (const t of all) left += (await db.query(`select count(*)::int as n from ${t} where user_id = '${A}'`)).rows[0].n;
ok("closing an account removes every row it had, and nobody else's", left === 0 && (await db.query(`select count(*)::int as n from media_files where user_id = '${B}'`)).rows[0].n === 1, left);

console.log(`\n${good} ok, ${bad} failed  (${(await db.query("select version()")).rows[0].version.split(" on ")[0]})`);
process.exit(bad ? 1 : 0);
