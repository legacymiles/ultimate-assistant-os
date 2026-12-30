import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { FACE_MODEL } from "@/lib/identity/signatures";
import { SAMPLE_USER, whoIsAsking } from "./access";
import { repo, setSampleDb } from "./repo";
import { forgetSignatures, listSignatures, saveSignatures } from "./signatures";

process.env.IMAGES_VIDEOS_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "iv-sig-"));
const vec = (i: number) => Array.from({ length: 128 }, (_, k) => (k === i ? 1 : 0));
const body = (n = 1, extra: Record<string, unknown> = {}) => ({ identityId: "p-brandy", model: FACE_MODEL, source: "named_pile", consent: true, minor: false, items: Array.from({ length: n }, (_, i) => ({ mediaId: "x", signature: vec(i) })), ...extra });
const account = (patch: object) => setSampleDb({ media_accounts: [{ user_id: SAMPLE_USER, face_grouping_at: "2026-01-01", minors_attested_at: null, ...patch } as never] });
const who = async () => (await whoIsAsking())!;

beforeEach(() => account({}));

describe("saved signatures", () => {
  it("seals them, keeps 12 at most and adds nothing twice", async () => {
    const me = await who();
    expect(await saveSignatures(me, body(20))).toEqual({ saved: 12 });
    expect(await saveSignatures(me, body(1))).toEqual({ saved: 12 });
    const rows = await repo(SAMPLE_USER, { as: "server" }).list("media_face_signatures");
    expect(rows).toHaveLength(12);
    expect(rows[0].signature_sealed).toMatch(/^v1\./);
    expect((await listSignatures(me)).people[0].signatures).toHaveLength(12);
  });
  it("refuses without consent, with grouping off, and for a child without a guardian", async () => {
    await expect(saveSignatures(await who(), body(1, { consent: false }))).rejects.toThrow(/Say yes/);
    await expect(saveSignatures(await who(), body(1, { minor: true }))).rejects.toMatchObject({ code: "guardian" });
    await account({ face_grouping_at: null });
    await expect(saveSignatures(await who(), body())).rejects.toMatchObject({ code: "faces_off" });
  });
  it("forgets one person", async () => {
    const me = await who();
    await saveSignatures(me, body(3));
    expect(await forgetSignatures(me, "p-brandy")).toEqual({ removed: 3 });
    expect((await listSignatures(me)).people).toEqual([]);
  });
});
