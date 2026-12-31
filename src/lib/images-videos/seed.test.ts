import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { seedDb } from "./seed";
import { pickDrive, TABLES } from "./server/repo";
import { SAMPLE_USER } from "./server/access";
import { isId } from "./server/http";

const db = seedDb(Date.parse("2026-12-30T12:00:00Z"));
describe("the sample shoebox", () => {
  it("is the same every time for the same moment", () => {
    // The sealed sign-ins are salted, so they differ on purpose.
    const plain = (d: typeof db) => ({ ...d, media_drives: d.media_drives!.map((x) => ({ ...x, refresh_token_sealed: null })) });
    expect(plain(seedDb(Date.parse("2026-12-30T12:00:00Z")))).toEqual(plain(db));
  });
  it("gives every row the sample account and a unique, valid id", () => {
    for (const t of TABLES) {
      const rows = (db[t] ?? []) as { id?: string; user_id: string }[];
      expect(rows.every((r) => r.user_id === SAMPLE_USER), t).toBe(true);
      const ids = rows.filter((r) => "id" in r).map((r) => r.id);
      expect(ids.every(isId), t).toBe(true);
      expect(new Set(ids).size, t).toBe(ids.length);
    }
  });
  it("points only at rows and pictures that exist", () => {
    const files = new Set(db.media_files!.map((f) => f.id));
    for (const t of ["media_previews", "media_pile_items", "media_album_items", "media_locations", "media_words", "media_notes", "media_transcripts", "media_room_versions", "media_jobs"] as const)
      expect((db[t] as { media_id: string }[]).every((r) => files.has(r.media_id)), t).toBe(true);
    expect(db.media_previews!.every((p) => existsSync(`public/images-videos/sample/${p.object_key}`))).toBe(true);
    for (const f of files) expect(db.media_previews!.some((p) => p.media_id === f)).toBe(true);
  });
  it("counts piles truthfully and keeps unapproved photos out of Drive", () => {
    for (const p of db.media_piles!) expect(db.media_pile_items!.filter((i) => i.pile_id === p.id)).toHaveLength(p.count);
    for (const l of db.media_locations!) expect(db.media_files!.find((f) => f.id === l.media_id)!.approved_at).toBeTruthy();
  });
  it("has a first Drive too full for the next file, so the second takes it", () =>
    expect(pickDrive(db.media_drives!, [], db.media_accounts![0], 3e6)).toBe(db.media_drives![1].id));
});
