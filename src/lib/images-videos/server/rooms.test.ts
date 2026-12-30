// The real access code and the real route handlers, with real sign-ins faked at
// the one place they enter: Supabase's "who is this?". Rows live in the sample file.

import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_CLIENT as NOVA, SAMPLE_ROOM as ROOM, seedDb } from "../seed";
import type { GuestRoom, Me, RoomDetail, RoomView } from "../types";

type User = { id: string; email: string; name?: string; confirmed?: boolean } | null;
let user: User = null;
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: user && { id: user.id, email: user.email, email_confirmed_at: user.confirmed === false ? null : "2026-01-01", user_metadata: { full_name: user.name } } }, error: null }) } }),
}));
// access.ts must behave as it does with real accounts; the row store underneath stays the sample file.
vi.mock("./repo", async (original) => ({ ...(await original<typeof import("./repo")>()), sampleMode: () => false }));
vi.mock("@/lib/site-errors/store", () => ({ reportServer: vi.fn(async () => {}) }));

process.env.IMAGES_VIDEOS_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "iv-rooms-"));
process.env.MEDIA_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.HUB_OWNER_EMAILS = "owner@example.com";

const { SAMPLE_USER } = await import("./access");
const { repo, sampleDb, setSampleDb } = await import("./repo");
const { mayPlay, hashInvite, roomAccess } = await import("./rooms");
const { DELETE_ORDER } = await import("./me");
const { setDriveApi } = await import("./drive");
const { fakeDrive } = await import("./drive/fake");
const R = {
  me: await import("@/app/api/images-videos/me/route"),
  exp: await import("@/app/api/images-videos/me/export/route"),
  del: await import("@/app/api/images-videos/me/delete/route"),
  rooms: await import("@/app/api/images-videos/rooms/route"),
  room: await import("@/app/api/images-videos/rooms/[id]/route"),
  invites: await import("@/app/api/images-videos/rooms/[id]/invites/route"),
  versions: await import("@/app/api/images-videos/rooms/[id]/versions/route"),
  comments: await import("@/app/api/images-videos/rooms/[id]/comments/route"),
  claim: await import("@/app/api/images-videos/guest/claim/route"),
  guest: await import("@/app/api/images-videos/guest/[id]/route"),
  cleanup: await import("@/app/api/images-videos/cleanup/route"),
  phone: await import("@/app/api/images-videos/phone/route"),
};

const OWNER: User = { id: SAMPLE_USER, email: "owner@example.com", name: "Dee" };
const CLIENT: User = { id: NOVA, email: "nova@example.com", name: "Nova" };
const OTHER: User = { id: "00000000-0000-4000-8000-0000000000b0", email: "other@example.com" };
const NEWBIE: User = { id: "00000000-0000-4000-8000-0000000000c0", email: "Kay@Example.com", name: "Kay" };

/* eslint-disable @typescript-eslint/no-explicit-any -- one helper for a dozen handler shapes */
async function call<T = any>(as: User, handler: any, id?: string, body?: unknown): Promise<{ status: number; body: T; res: Response }> {
  user = as;
  const res: Response = await handler(new Request("http://localhost/api/images-videos/x", { method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ id }) });
  return { status: res.status, body: await res.clone().json(), res };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
const invite = async (email: string, role = "reviewer") => {
  const r = await call<{ link: string }>(OWNER, R.invites.POST, ROOM, { email, role });
  expect(r.status).toBe(200);
  return new URL(r.body.link, "http://x").searchParams.get("invite")!;
};
const newest = async () => (await sampleDb()).media_room_versions.find((v) => v.number === 3)!;

beforeEach(async () => {
  await setSampleDb(seedDb());
  await repo(OTHER!.id, { as: "server" }).insert("media_accounts", [{}]);
  setDriveApi(fakeDrive);
});

describe("who gets in", () => {
  const reads = () => [["rooms", R.rooms.GET], ["room", R.room.GET, ROOM], ["guest", R.guest.GET, ROOM], ["cleanup", R.cleanup.GET], ["phone", R.phone.GET], ["export", R.exp.GET]] as const;
  it("nobody signed in: 401 with a way in, everywhere", async () => {
    for (const [name, h, id] of reads()) {
      const r = await call(null, h, id);
      expect([name, r.status, r.body.code, r.body.button.label]).toEqual([name, 401, "sign_in", "Sign in"]);
    }
    expect((await call<Me>(null, R.me.GET)).body.role).toBe("signed_out");
  });
  it("a stranger: invite only, and cannot let themselves in", async () => {
    for (const [name, h, id] of reads()) expect([name, (await call(NEWBIE, h, id)).status]).toEqual([name, name === "guest" ? 404 : 403]);
    expect((await call<Me>(NEWBIE, R.me.GET)).body).toMatchObject({ role: "stranger", settings: null });
    expect((await call(NEWBIE, R.me.PATCH, undefined, { caretakerOn: true })).status).toBe(403);
    expect((await sampleDb()).media_accounts.some((a) => a.user_id === NEWBIE!.id)).toBe(false);
  });
  it("another holder: none of the first one's rooms, photos or settings", async () => {
    expect((await call(OTHER, R.rooms.GET)).body).toEqual([]);
    const v = await newest(), member = (await sampleDb()).media_room_members[0].id;
    expect((await call(OTHER, R.room.GET, ROOM)).status).toBe(404);
    expect((await call(OTHER, R.guest.GET, ROOM)).status).toBe(404);
    expect((await call(OTHER, R.room.PATCH, ROOM, { removeMember: member })).status).toBe(404);
    expect((await call(OTHER, R.invites.POST, ROOM, { email: "a@b.co", role: "viewer" })).status).toBe(404);
    expect((await call(OTHER, R.versions.PATCH, ROOM, { id: v.id, state: "approved" })).status).toBe(404);
    expect((await call(OTHER, R.comments.POST, ROOM, { versionId: v.id, atMs: 1, body: "hi" })).status).toBe(404);
    const blur = (await call(OWNER, R.cleanup.GET)).body.blurry[0].id;
    expect((await call(OTHER, R.cleanup.POST, undefined, { remove: [blur] })).status).toBe(409);
    expect((await sampleDb()).media_files.find((f) => f.id === blur)!.trashed_at).toBeNull();
    expect((await call(OTHER, R.exp.GET)).body.files).toEqual([]);
  });
  it("a client is a guest: their room, and nothing of the shoebox", async () => {
    expect((await call<Me>(CLIENT, R.me.GET)).body).toMatchObject({ role: "guest", settings: null, rooms: [{ id: ROOM, name: "Nova" }], counts: { files: 0 } });
    for (const [name, h, id] of reads().filter(([n]) => n !== "guest")) expect([name, (await call(CLIENT, h, id)).status]).toEqual([name, 403]);
  });
});

describe("the owner's side", () => {
  it("lists the room with true counts", async () => {
    const [r] = (await call<RoomView[]>(OWNER, R.rooms.GET)).body;
    expect(r).toMatchObject({ name: "Nova", clips: 3, versions: 3, openNotes: 2, approved: false, invited: ["nova@example.com"] });
    expect(r.cover!.id).toBe((await newest()).media_id);
  });
  it("makes a room, and keeps a new version a draft until it is shared", async () => {
    expect((await call<RoomDetail>(OWNER, R.rooms.POST, undefined, { name: " Eastside " })).body).toMatchObject({ name: "Eastside", clips: 0, versionList: [] });
    const clip = (await sampleDb()).media_files.find((f) => f.room_id)!;
    const made = (await call<RoomDetail>(OWNER, R.versions.POST, ROOM, { mediaId: clip.id, cutName: "Rooftop video" })).body.versionList[0];
    expect(made).toMatchObject({ number: 4, state: "draft" });
    const seen = async () => (await call<GuestRoom>(CLIENT, R.guest.GET, ROOM)).body.versions.map((v) => v.number);
    expect(await seen()).toEqual([3, 2, 1]);
    await call(OWNER, R.versions.PATCH, ROOM, { id: made.id, state: "shared" });
    expect(await seen()).toEqual([4, 3, 2, 1]);
  });
  it("will not put a family photo in front of a client", async () => {
    const mama = (await sampleDb()).media_files.find((f) => !f.room_id)!;
    expect((await call(OWNER, R.versions.POST, ROOM, { mediaId: mama.id })).status).toBe(404);
  });
  it("ticks a note off and opens it again", async () => {
    const c = (await sampleDb()).media_room_comments.find((x) => x.body.startsWith("Can the intro"))!;
    const done = async (d: boolean) => (await call(OWNER, R.comments.PATCH, ROOM, { id: c.id, done: d })).body.comments.find((x: { id: string }) => x.id === c.id).done;
    expect([await done(true), await done(false)]).toEqual([true, false]);
  });
  it("answers bad input in plain words, never a 500", async () => {
    const v = await newest(), said: string[] = [];
    for (const [h, id, body] of [
      [R.rooms.POST, undefined, { name: "" }], [R.rooms.POST, undefined, { name: "x".repeat(81) }], [R.room.PATCH, ROOM, {}], [R.room.PATCH, ROOM, { state: "gone" }],
      [R.room.PATCH, ROOM, { allowUpload: "yes" }], [R.invites.POST, ROOM, { email: "nope", role: "viewer" }], [R.invites.POST, ROOM, { email: "a@b.co", role: "boss" }],
      [R.versions.PATCH, ROOM, { id: v.id, state: "live" }], [R.comments.POST, ROOM, { versionId: v.id, atMs: -1, body: "x" }], [R.comments.POST, ROOM, { versionId: v.id, atMs: 1, body: " " }],
      [R.me.PATCH, undefined, { reserveBytes: -1 }], [R.me.PATCH, undefined, { faceGrouping: 1 }], [R.del.POST, undefined, { confirm: "delete" }],
      [R.cleanup.POST, undefined, {}], [R.cleanup.POST, undefined, { remove: ["x"] }], [R.phone.POST, undefined, { asked: [], gone: [] }], [R.guest.POST, ROOM, {}],
    ] as const) {
      const r = await call(OWNER, h, id, body);
      expect([r.status, !!r.body.button]).toEqual([400, true]);
      said.push(r.body.error);
    }
    expect(said.join(" ")).not.toMatch(/undefined|null|Error|JSON/);
  });
});

describe("invite links", () => {
  it("works once, only for that email whatever its capitals, and is stored only as a hash", async () => {
    const token = await invite("kay@example.com");
    expect(JSON.stringify(await sampleDb())).not.toContain(token);
    expect((await sampleDb()).media_room_invites[0].token_hash).toBe(hashInvite(token));
    const wrong = await call(OTHER, R.claim.POST, undefined, { token });
    expect([wrong.status, wrong.body.code]).toEqual([403, "wrong_account"]);
    expect(wrong.body.error).not.toContain("kay@example.com");
    expect((await call(NEWBIE, R.claim.POST, undefined, { token })).body).toEqual({ roomId: ROOM });
    expect((await call<Me>(NEWBIE, R.me.GET)).body.role).toBe("guest");
    // The same person opening their link again just walks in; anyone else finds it used.
    expect((await call(NEWBIE, R.claim.POST, undefined, { token })).status).toBe(200);
    expect((await call({ ...OTHER!, email: "kay@example.com" }, R.claim.POST, undefined, { token })).status).toBe(410);
  });
  it("two clicks at once let only one person in", async () => {
    const token = await invite("kay@example.com"), { claim } = await import("./rooms");
    const both = await Promise.allSettled([NEWBIE!, { ...OTHER!, email: "kay@example.com" }].map((u) => claim({ id: u.id, email: u.email, name: null }, token)));
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("refuses an expired, switched-off, replaced or made-up link, and an unproven email", async () => {
    const refused = async (token: string) => (await call(NEWBIE, R.claim.POST, undefined, { token })).status;
    const first = await invite("kay@example.com"), second = await invite("kay@example.com");
    expect(await refused(first)).toBe(410);
    expect((await call({ ...NEWBIE!, confirmed: false }, R.claim.POST, undefined, { token: second })).body.code).toBe("email_unproven");
    await repo(SAMPLE_USER, { as: "server" }).update("media_room_invites", {}, { expires_at: new Date(Date.now() - 1000).toISOString() });
    expect(await refused(second)).toBe(410);
    const third = await invite("kay@example.com");
    const id = (await call<RoomDetail>(OWNER, R.room.GET, ROOM)).body.invites[0].id;
    await call(OWNER, R.room.PATCH, ROOM, { revokeInvite: id });
    expect(await refused(third)).toBe(410);
    expect(await refused("made-up")).toBe(410);
  });
  it("carries the role, and changing the last letter breaks the link", async () => {
    const token = await invite("kay@example.com", "viewer");
    expect((await call(NEWBIE, R.claim.POST, undefined, { token: `${token.slice(0, -1)}r` })).status).toBe(410);
    await call(NEWBIE, R.claim.POST, undefined, { token });
    expect((await call<GuestRoom>(NEWBIE, R.guest.GET, ROOM)).body.canReview).toBe(false);
    const v = await newest();
    for (const body of [{ comment: { versionId: v.id, atMs: 1, body: "x" } }, { decision: { versionId: v.id, decision: "approved" } }]) expect((await call(NEWBIE, R.guest.POST, ROOM, body)).body.code).toBe("view_only");
  });
});

describe("the client's side", () => {
  it("shows no email, Drive name, place, family word or draft", async () => {
    const v = await newest();
    await call(OWNER, R.versions.PATCH, ROOM, { id: v.id, state: "draft" });
    await repo(SAMPLE_USER).update("media_files", { room_id: ROOM }, { place: "Secret studio" });
    const { body, res } = await call<GuestRoom>(CLIENT, R.guest.GET, ROOM), raw = await res.text();
    expect(body.versions.map((x) => x.number)).toEqual([2, 1]);
    expect(raw).not.toContain(v.media_id);
    for (const secret of ["@", "Studio Drive", "Shoebox/", "Secret studio", "Rooftop,", "sha256", "user_id"]) expect(raw).not.toContain(secret);
    expect(await mayPlay({ id: NOVA }, v.media_id)).toBeNull();
  });
  it("pins a note, asks for changes, then approves", async () => {
    const v = await newest();
    const noted = (await call<GuestRoom>(CLIENT, R.guest.POST, ROOM, { comment: { versionId: v.id, atMs: 42_000, body: "Hold this shot" } })).body.versions[0].comments.at(-1)!;
    expect(noted).toMatchObject({ by: "Nova", mine: true, atMs: 42_000, done: false });
    expect((await call<GuestRoom>(CLIENT, R.guest.POST, ROOM, { decision: { versionId: v.id, decision: "changes", note: "nearly" } })).body.versions[0].state).toBe("changes");
    await call(CLIENT, R.guest.POST, ROOM, { decision: { versionId: v.id, decision: "approved" } });
    expect((await call<RoomView[]>(OWNER, R.rooms.GET)).body[0].approved).toBe(true);
    expect((await sampleDb()).media_room_approvals.filter((a) => a.version_id === v.id)).toHaveLength(2);
  });
  it("only the client can approve or turn faces on; the owner gets a preview", async () => {
    const v = await newest();
    expect((await call(OWNER, R.guest.GET, ROOM)).status).toBe(200);
    for (const body of [{ decision: { versionId: v.id, decision: "approved" } }, { recognition: true }]) expect((await call(OWNER, R.guest.POST, ROOM, body)).body.code).toBe("client_only");
  });
  it("turning faces off wipes what was learned from that room, and only that", async () => {
    const db = repo(SAMPLE_USER, { as: "server" }), files = (await sampleDb()).media_files;
    const sig = { identity_id: "p", model: "m", signature_sealed: "s", source: "confirmed" as const };
    await db.insert("media_face_signatures", [{ ...sig, media_id: files.find((f) => f.room_id)!.id }, { ...sig, media_id: files.find((f) => !f.room_id)!.id }]);
    expect((await call<GuestRoom>(CLIENT, R.guest.POST, ROOM, { recognition: true })).body.recognition).toBe(true);
    expect(await db.count("media_face_signatures")).toBe(2);
    expect((await call<GuestRoom>(CLIENT, R.guest.POST, ROOM, { recognition: false })).body.recognition).toBe(false);
    expect(await db.count("media_face_signatures")).toBe(1);
  });
  it("a removed client is out at once, and a spare unused link does not let them back", async () => {
    const clip = (await newest()).media_id, spare = await invite("nova@example.com");
    expect((await mayPlay({ id: NOVA }, clip))?.as).toBe("reviewer");
    const member = (await call<RoomDetail>(OWNER, R.room.GET, ROOM)).body.members[0].id;
    await call(OWNER, R.room.PATCH, ROOM, { removeMember: member });
    expect(await roomAccess({ id: NOVA }, ROOM)).toBeNull();
    expect(await mayPlay({ id: NOVA }, clip)).toBeNull();
    expect((await call(CLIENT, R.guest.GET, ROOM)).status).toBe(404);
    expect((await call(CLIENT, R.claim.POST, undefined, { token: spare })).status).toBe(410);
  });
  it("a room put away can be looked at but not written in", async () => {
    await call(OWNER, R.room.PATCH, ROOM, { state: "archived" });
    const g = (await call<GuestRoom>(CLIENT, R.guest.GET, ROOM)).body;
    expect([g.canReview, g.allowUpload]).toEqual([false, false]);
    expect((await call(CLIENT, R.guest.POST, ROOM, { comment: { versionId: g.versions[0].id, atMs: 1, body: "x" } })).status).toBe(409);
  });
  it("nobody plays a family photo through a room", async () => {
    const db = await sampleDb(), mama = db.media_files.find((f) => !f.room_id)!;
    expect(await mayPlay({ id: NOVA }, mama.id)).toBeNull();
    expect((await mayPlay({ id: SAMPLE_USER }, mama.id))?.as).toBe("owner");
  });
});

describe("the account", () => {
  it("counts what is really there", async () => {
    const me = (await call<Me>(OWNER, R.me.GET)).body, db = await sampleDb();
    const inPiles = db.media_pile_items.length;
    expect(me).toMatchObject({ role: "holder", counts: { waiting: inPiles, piles: 8, albums: 5, files: db.media_files.filter((f) => !f.room_id).length, extras: 2, safeOnPhone: 4, drives: 2 } });
  });
  it("switching faces off wipes every saved face", async () => {
    const db = repo(SAMPLE_USER, { as: "server" });
    await db.insert("media_face_signatures", [{ identity_id: "p", model: "m", signature_sealed: "s", source: "confirmed" }]);
    expect((await call<Me>(OWNER, R.me.PATCH, undefined, { faceGrouping: false })).body.settings!.faceGrouping).toBe(false);
    expect(await db.count("media_face_signatures")).toBe(0);
  });
  it("a client may start their own shoebox", async () => {
    expect((await call<Me>(CLIENT, R.me.PATCH, undefined, { caretakerOn: true })).body).toMatchObject({ role: "holder", counts: { files: 0 }, rooms: [{ id: ROOM }] });
  });
  it("exports words, notes and places in Drive, and no secrets", async () => {
    const { body, res } = await call(OWNER, R.exp.GET), raw = await res.text(), db = await sampleDb();
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(body.files).toHaveLength(db.media_files.length);
    expect(raw).toContain("the day the grill caught fire");
    for (const secret of [db.media_drives[0].refresh_token_sealed!, "sealed", "token", "signature"]) expect(raw).not.toContain(secret);
  });
  it("deletes every row of one account, leaves the others, and says when Google could not be told", async () => {
    await repo(OTHER!.id).insert("media_files", [{ kind: "photo", name: "theirs", mime: "image/jpeg", bytes: 1, source: "upload" }]);
    setDriveApi({ ...fakeDrive, revoke: async () => { throw new Error("Google is down"); } });
    expect((await call(OWNER, R.del.POST, undefined, { confirm: "DELETE" })).body).toEqual({ ok: true, googleRevoked: false });
    const db = await sampleDb();
    expect(new Set(DELETE_ORDER)).toEqual(new Set(Object.keys(db)));
    for (const t of DELETE_ORDER) expect([t, (db[t] as { user_id: string }[]).filter((r) => r.user_id === SAMPLE_USER).length]).toEqual([t, 0]);
    expect(db.media_files).toHaveLength(1);
  });
  it("a client who deletes their account leaves the room, and their name goes", async () => {
    expect((await call(CLIENT, R.del.POST, undefined, { confirm: "DELETE" })).status).toBe(200);
    const db = await sampleDb();
    expect(db.media_room_members).toHaveLength(0);
    expect(db.media_room_comments.some((c) => c.author_name === "Nova")).toBe(false);
    expect(db.media_rooms).toHaveLength(1);
  });
});
