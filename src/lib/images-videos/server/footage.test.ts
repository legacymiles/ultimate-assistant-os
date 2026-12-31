// A client sends a video into their room: it lands with its small picture. Nobody else can.

import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { SAMPLE_CLIENT, SAMPLE_ROOM, seedDb } from "../seed";

let user = "";
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: user, email: `${user.slice(-4)}@example.com`, email_confirmed_at: "2026-01-01", user_metadata: {} } }, error: null }) } }),
}));
vi.mock("./repo", async (original) => ({ ...(await original<typeof import("./repo")>()), sampleMode: () => false }));
vi.mock("@/lib/site-errors/store", () => ({ reportServer: vi.fn(async () => {}) }));
process.env.IMAGES_VIDEOS_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "iv-footage-"));
process.env.MEDIA_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");

const { sampleDb, setSampleDb } = await import("./repo");
const { POST } = await import("@/app/api/images-videos/files/route");
const ID = "00000000-0000-4000-8000-00000000f001";
const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(40).fill(1)]).toString("base64")}`;
const send = async (as: string) => {
  user = as;
  const file = { id: ID, kind: "video", name: "roof 2.mp4", mime: "video/mp4", bytes: 5000, width: 1920, height: 1080, durationMs: 4000, takenAt: null, takenAtSource: "file", phash: null, sharpness: null,
    duplicateOf: null, source: "room", deviceRef: null, roomId: SAMPLE_ROOM, previews: [{ variant: "poster", dataUrl: jpeg, width: 10, height: 10 }], words: [] };
  return (await POST(new Request("http://localhost/api/images-videos/files", { method: "POST", body: JSON.stringify({ files: [file], piles: [] }) }), { params: Promise.resolve({}) })).status;
};
beforeEach(() => setSampleDb(seedDb()));

it("the client's video lands in the room with its picture", async () => {
  expect(await send(SAMPLE_CLIENT)).toBe(200);
  const db = await sampleDb(), row = db.media_files.find((f) => f.id === ID)!;
  expect(row).toMatchObject({ room_id: SAMPLE_ROOM, uploaded_by: SAMPLE_CLIENT });
  expect(row.user_id).not.toBe(SAMPLE_CLIENT); // the room's owner holds it
  expect(row.approved_at).toBeTruthy();
  expect(db.media_previews.filter((p) => p.media_id === ID)).toHaveLength(1);
});
it("an outsider can't tell the room exists", async () => {
  expect(await send("00000000-0000-4000-8000-00000000dead")).toBe(404);
  expect((await sampleDb()).media_files.some((f) => f.id === ID)).toBe(false);
});
it("not when the owner switched uploads off", async () => {
  (await sampleDb()).media_rooms[0].allow_upload = false;
  expect(await send(SAMPLE_CLIENT)).toBe(403);
});
