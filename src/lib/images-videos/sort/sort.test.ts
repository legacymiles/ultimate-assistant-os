import { describe, expect, it, vi } from "vitest";
import { analyzeImage, type Vision } from "./analyze";
import { categorize, isMeme, personWord } from "./classify";
import { groupFaces } from "./cluster";
import { doubleOf } from "./doubles";
import { fileId, runSort, type EngineDeps } from "./engine";
import { readExif, readMovieDate } from "./exif";
import { loadModel, sha256Hex, type LoadDeps } from "./models";
import { fromPhone, phoneRefOf } from "./phone";
import { textSigns } from "./pixels";
import { memoryKv, sortStore } from "./store";
import { face, fakeAnalyzer, found, photo } from "./testkit";
import { emptyState, type FaceRecord, type SortOptions, type SortUpdate } from "./types";

async function collect(files: File[], opts: SortOptions, deps: EngineDeps) {
  const out: SortUpdate[] = [];
  for await (const u of runSort(files, () => {}, opts, deps)) out.push(u);
  return out;
}
const rec = (id: string, mediaId: string, signature: number[], founds = true): FaceRecord => ({ id, mediaId, signature, founds, crop: "", who: { woman: 0.9 }, identityId: null, createdAt: 0 });
const text = { captionTop: false, captionBottom: false, bar: false };

describe("face grouping consent", () => {
  const vision = () => {
    const spy = {
      open: vi.fn(async () => 1),
      basics: vi.fn(async () => ({ width: 1, height: 1, previews: [], phash: null, sharpness: 0, text })),
      scene: vi.fn(async () => ({})),
      faces: vi.fn(async () => [found(face(0))]),
      close: vi.fn(),
    } satisfies Vision<number>;
    return spy;
  };
  it("never touches the face step unless the job says so", async () => {
    const v = vision();
    const off = await analyzeImage({ file: photo("a.jpg"), kind: "photo", faces: false }, v);
    expect(v.faces).not.toHaveBeenCalled();
    expect(off.faces).toEqual([]);
    await analyzeImage({ file: photo("a.jpg"), kind: "photo", faces: true }, v);
    expect(v.faces).toHaveBeenCalledTimes(1);
  });
  it("asks for no faces, stores none and drops unnamed ones when grouping is off", async () => {
    const store = sortStore(memoryKv());
    await store.putFaces([rec("old:0", "old", face(0)), { ...rec("named:0", "n", face(1)), identityId: "p1" }]);
    // Even an analyzer that hands faces back anyway gets nothing stored.
    const { analyzer, jobs } = fakeAnalyzer({ "a.jpg": () => ({ faces: [found(face(0))] }) });
    for (const settings of [{}, { faceGrouping: false }]) await collect([photo("a.jpg")], settings, { store, analyzer });
    expect(jobs.map((j) => j.faces)).toEqual([false]);
    expect((await store.faces()).map((f) => f.id)).toEqual(["named:0"]);
  });
  it("drops unnamed signatures after 30 days", async () => {
    const store = sortStore(memoryKv());
    await store.putFaces([rec("a:0", "a", face(0)), { ...rec("b:0", "b", face(0)), identityId: "p" }]);
    await store.purge(31 * 864e5);
    expect((await store.faces()).map((f) => f.id)).toEqual(["b:0"]);
  });
});

describe("grouping", () => {
  const sizes = (faces: FaceRecord[], state = emptyState()) => groupFaces(faces, [], state).groups.map((g) => g.faces.length).sort();
  it("groups like faces and keeps different ones apart", () => {
    expect(sizes([0, 1, 2].map((i) => rec(`a${i}`, `m${i}`, face(0, i))).concat(rec("b", "mb", face(1))))).toEqual([1, 3]);
  });
  it("does not let one bad pair chain two people", () => {
    const mix = (w: number) => {
      const v = new Array(128).fill(0);
      v[0] = Math.cos(w);
      v[1] = Math.sin(w);
      return v;
    };
    // Each neighbour is alike (cos 0.5 rad = 0.88) but the ends are not (cos 2.0 = -0.4).
    const chain = [0, 0.5, 1, 1.5, 2].map((w, i) => rec(`c${i}`, `m${i}`, mix(w)));
    expect(groupFaces(chain, [], emptyState()).groups.length).toBeGreaterThan(1);
  });
  it("never puts two faces of one photo together, and honours 'two people'", () => {
    expect(sizes([rec("a", "m", face(0, 0)), rec("b", "m", face(0, 1))])).toEqual([1, 1]);
    expect(sizes([rec("a", "m1", face(0, 0)), rec("b", "m2", face(0, 1))], { ...emptyState(), apart: [["a", "b"]] })).toEqual([1, 1]);
  });
  it("lets a blurry face join but not start a group", () => {
    expect(groupFaces([rec("a", "m1", face(0), false)], [], emptyState()).groups).toEqual([]);
    expect(sizes([rec("a", "m1", face(0)), rec("b", "m2", face(0, 1), false)])).toEqual([2]);
  });
  it("knows a saved person, and asks in the middle band", () => {
    const known = [{ identityId: "p", name: "Brandy", signatures: [face(0, 0)] }];
    expect(groupFaces([rec("a", "m1", face(0, 1))], known, emptyState()).groups[0].identityId).toBe("p");
    const half = face(0, 1, Math.sqrt(1 - 0.45 ** 2 / 0.84)); // likeness about 0.45
    const out = groupFaces([rec("a", "m1", half)], known, emptyState());
    expect(out.groups[0].identityId).toBeNull();
    expect(out.maybes[0]).toMatchObject({ identityId: "p" });
    expect(groupFaces([rec("a", "m1", half)], known, { ...emptyState(), rejected: [{ identityId: "p", faceId: "a" }] }).maybes).toEqual([]);
  });
});

describe("the sort", () => {
  it("works in batches of 25 and names unnamed groups", async () => {
    const files = Array.from({ length: 60 }, (_, i) => photo(`f${i}.jpg`));
    const { analyzer } = fakeAnalyzer(Object.fromEntries(files.slice(0, 3).map((f, i) => [f.name, () => ({ faces: [found(face(0, i), { kid: 0.9 })] })])));
    const ups = await collect(files, { faceGrouping: true }, { store: sortStore(memoryKv()), analyzer });
    expect(ups.map((u) => [u.done, u.files.length])).toEqual([[25, 25], [50, 25], [60, 10]]);
    const last = ups.at(-1)!;
    expect(last.piles.map((p) => [p.label, p.items.length])).toEqual([["Not sure", 57], ["Kid 1", 3]]);
    expect(new Set(ups.map((u) => u.piles.find((p) => p.label === "Kid 1")!.id)).size).toBe(1);
  });
  it("adds nothing twice, in one go or on a second run", async () => {
    const store = sortStore(memoryKv());
    const { analyzer, jobs } = fakeAnalyzer();
    const files = [photo("a.jpg", "same"), photo("renamed.jpg", "same"), photo("b.jpg")];
    const first = (await collect(files, {}, { store, analyzer })).at(-1)!;
    const second = (await collect(files, {}, { store, analyzer })).at(-1)!;
    expect(jobs).toHaveLength(2);
    expect(first.files.map((f) => f.id)).toEqual(second.files.map((f) => f.id));
    expect(first.files).toHaveLength(2);
    expect(first.piles[0].id).toBe(second.piles[0].id);
    expect(await store.queue()).toEqual([]);
  });
  it("marks a look-alike with the same name as a double and leaves it off the table", async () => {
    const same = () => ({ phash: "0f1e2d3c4b5a6978" });
    const { analyzer } = fakeAnalyzer({ "a.jpg": same, "b.jpg": same });
    const out = (await collect([photo("a.jpg"), photo("b.jpg")], {}, { store: sortStore(memoryKv()), analyzer })).at(-1)!;
    expect(out.doubles).toBe(1);
    expect(out.files[1].duplicateOf).toBe(out.files[0].id);
    expect(out.piles.flatMap((p) => p.items)).toHaveLength(1);
  });
  it("keeps a file it cannot open, in Not sure, with a plain reason", async () => {
    const out = (await collect([new File(["x"], "IMG_1.HEIC")], {}, {
      store: sortStore(memoryKv()), analyzer: { analyze: async () => { throw new Error("decode"); }, close() {} },
    })).at(-1)!;
    expect(out.files[0]).toMatchObject({ name: "IMG_1.HEIC", previews: [], mime: "image/heic" });
    expect(out.problems[0].reason).toMatch(/HEIC/);
    expect(out.piles[0].label).toBe("Not sure");
  });
  it("can be cancelled, and says how many were not added", async () => {
    const stop = new AbortController();
    stop.abort();
    const out = await collect([photo("a.jpg")], { signal: stop.signal }, { store: sortStore(memoryKv()), ...fakeAnalyzer() });
    expect(out.at(-1)!.stopped).toEqual({ reason: "canceled", notAdded: 1 });
  });
  it("stops with a count when the device is full", async () => {
    const kv = memoryKv();
    const set = kv.set.bind(kv);
    kv.set = async (b, k, v) => {
      if (b === "files") throw new DOMException("full", "QuotaExceededError");
      return set(b, k, v);
    };
    const out = await collect([photo("a.jpg"), photo("b.jpg")], {}, { store: sortStore(kv), ...fakeAnalyzer() });
    expect(out.at(-1)!.stopped).toEqual({ reason: "full", notAdded: 2 });
  });
  it("gives the same bytes the same id", async () => {
    expect(await fileId(photo("a.jpg", "z"))).toBe(await fileId(photo("b.jpg", "z")));
    expect(await fileId(photo("a.jpg", "z"))).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("categories", () => {
  const base = { kind: "photo" as const, name: "a.jpg", mime: "image/jpeg", camera: false, width: 800, height: 600, scene: {}, text };
  it("says nothing when unsure", () => expect(categorize({ ...base, scene: { christmas: 0.5, none_group: 0.5 } })).toBeNull());
  it("files a confident scene", () => expect(categorize({ ...base, scene: { christmas: 0.8 } })).toBe("christmas"));
  it("calls a meme only with caption-like writing and no camera", () => {
    expect(categorize({ ...base, scene: { meme: 0.9 } })).toBeNull();
    const caption = { captionTop: true, captionBottom: true, bar: false };
    expect(categorize({ ...base, text: caption })).toBe("meme");
    expect(isMeme({ camera: true, text: caption, width: 800, height: 600, memeScore: 1 })).toBe(false);
  });
  it("knows a screenshot by its name", () => expect(categorize({ ...base, name: "Screenshot 1.png" })).toBe("screenshot"));
  it("sees no writing on a flat picture", () => {
    expect(textSigns(new Float32Array(100 * 100).fill(128), 100, 100)).toEqual(text);
    expect(textSigns(new Float32Array(100 * 100).fill(255), 100, 100)).toEqual(text);
  });
  it("says Person when the faces do not clearly say", () => {
    expect(personWord([{ woman: 0.4, man: 0.35 }])).toBe("Person");
    expect(personWord([{ oldman: 0.9 }, { oldman: 0.8 }])).toBe("Old man");
  });
  it("does not trust a flat picture's hash", () => {
    expect(doubleOf({ id: "b", hash: "0000000000000000" }, [{ id: "a", hash: "0000000000000000" }])).toBeNull();
  });
});

describe("dates", () => {
  it("reads the shutter time and the camera from EXIF", () => {
    // Little-endian TIFF: IFD0 with Make and DateTime.
    const b = new Uint8Array(100);
    b.set([...Buffer.from("Exif\0\0II*\0")]);
    const v = new DataView(b.buffer, 6);
    v.setUint32(4, 8, true);
    v.setUint16(8, 2, true);
    const entry = (at: number, tag: number, count: number, offset: number) => {
      v.setUint16(at, tag, true);
      v.setUint16(at + 2, 2, true);
      v.setUint32(at + 4, count, true);
      v.setUint32(at + 8, offset, true);
    };
    entry(10, 0x010f, 6, 40);
    entry(22, 0x0132, 20, 50);
    b.set([...Buffer.from("Apple\0")], 46);
    b.set([...Buffer.from("2026:12:25 09:30:00\0")], 56);
    expect(readExif(b)).toEqual({ takenAt: new Date("2026-12-25T09:30:00").toISOString(), camera: true });
    expect(readExif(new Uint8Array(64))).toEqual({ takenAt: null, camera: false });
  });
  it("reads a movie's recording time", () => {
    const b = new Uint8Array(32);
    b.set([...Buffer.from("mvhd")]);
    new DataView(b.buffer).setUint32(8, Date.UTC(2025, 11, 25) / 1000 + 2_082_844_800);
    expect(readMovieDate(b)).toBe("2025-12-25T00:00:00.000Z");
  });
});

describe("model files", () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5]);
  const deps = () => {
    const cache = new Map<string, Response>();
    const asked: string[] = [];
    const d: LoadDeps = {
      fetch: (async (u: string) => {
        asked.push(u);
        return new Response(u.endsWith("1") ? bytes.slice(0, 3) : bytes.slice(3));
      }) as typeof fetch,
      cache: { match: async (u) => cache.get(u)?.clone(), put: async (u, r) => void cache.set(u, r), delete: async (u) => cache.delete(u) },
    };
    return { d, asked };
  };
  it("joins the parts, checks them, and downloads once", async () => {
    const { d, asked } = deps();
    const entry = { parts: ["m.part1", "m.part2"], bytes: 5, sha256: await sha256Hex(bytes.buffer) };
    expect(new Uint8Array(await loadModel("/x/", entry, d))).toEqual(bytes);
    await loadModel("/x/", entry, d);
    expect(asked).toEqual(["/x/m.part1", "/x/m.part2"]);
    await expect(loadModel("/x/", { ...entry, sha256: "bad" }, d)).rejects.toThrow(/checksum/);
  });
  it("matches the files that ship", async () => {
    const fs = await import("node:fs/promises");
    const dir = "public/images-videos/models/";
    const manifest = JSON.parse(await fs.readFile(`${dir}manifest.json`, "utf8"));
    for (const name of ["clip", "yunet", "sface"]) {
      const parts = await Promise.all(manifest[name].parts.map((p: string) => fs.readFile(dir + p)));
      const all = new Uint8Array(Buffer.concat(parts));
      expect(all.length).toBe(manifest[name].bytes);
      expect(await sha256Hex(all.buffer)).toBe(manifest[name].sha256);
      for (const p of parts) expect(p.length).toBeLessThan(25 * 1024 * 1024);
    }
  });
});

describe("photos from the iPhone", () => {
  it("keep the phone's own id, also when the tab closed before they were looked at", async () => {
    const kv = memoryKv(), store = sortStore(kv), { analyzer } = fakeAnalyzer({});
    const mine = fromPhone(photo("a.jpg"), "IMG-7"), plain = photo("b.jpg");
    const files = (await collect([mine, plain], {}, { store, analyzer })).flatMap((u) => u.files);
    expect(files.map((f) => [f.name, f.source, f.deviceRef])).toEqual([["a.jpg", "phone", "IMG-7"], ["b.jpg", "upload", null]]);

    // A fresh copy of the file, as a new tab would read it back from disk.
    await kv.set("queue", "x", { id: "x", file: photo("c.jpg"), ref: "IMG-8" });
    expect((await store.queue()).map((q) => phoneRefOf(q.file))).toEqual(["IMG-8"]);
    await store.enqueue("y", mine);
    expect(await kv.get("queue", "y")).toMatchObject({ ref: "IMG-7" });
  });
});
