import { describe, expect, it } from "vitest";
import {
  acceptAsset, askBatch, AssetError, chiefIntent, describeAsset, embedSnippet, endBatch, fileKey, glbDownloadUrl, glbName, markUsedIn, normalizeLibrary, partCount,
  isWeaponIdea, nextJob, nextStep, passAsset, progress, reportBuild, shelves, startBuild, unpassAsset, upsertAsset, type Library,
} from "./engine";

const T0 = "2026-12-26T10:00:00.000Z";
const T1 = "2026-12-26T11:00:00.000Z";
const empty = (): Library => ({ v: 1, assets: [] });
const concept = (slug: string) => ({ slug, title: slug, stage: "concept", source: "drawn", files: { concept: `${slug}/concept.jpg` } });

describe("3D Assets library", () => {
  it("a file-only update keeps the title, material and overall size it does not carry", () => {
    let lib = upsertAsset(empty(), { ...concept("turbine"), title: "Tidal Turbine", material: "carbon fibre", stage: "parts", overall_mm: [14600, 10400, 9800], madeWith: ["gflow (free)"] }, T0);
    lib = upsertAsset(lib, { slug: "turbine", files: { plain: "turbine/plain.jpg" } }, T1);
    const a = lib.assets[0];
    expect(a.title).toBe("Tidal Turbine");
    expect(a.material).toBe("carbon fibre");
    expect(a.overall_mm).toEqual([14600, 10400, 9800]);
    expect(a.madeWith).toEqual(["gflow (free)"]);
    expect(a.stage).toBe("parts");
    expect(a.files.plain).toBe("turbine/plain.jpg");
  });

  it("adds without duplicates and keeps newest first", () => {
    let lib = upsertAsset(empty(), concept("crawler"), T0);
    lib = upsertAsset(lib, concept("organ"), T1);
    lib = upsertAsset(lib, concept("crawler"), "2026-12-26T12:00:00.000Z");
    expect(lib.assets.map((a) => a.slug)).toEqual(["crawler", "organ"]);
  });

  it("merges files and never moves a stage backwards", () => {
    let lib = upsertAsset(empty(), { ...concept("turbine"), stage: "views", files: { plain: "turbine/plain.jpg" } }, T0);
    lib = upsertAsset(lib, { ...concept("turbine"), stage: "concept", files: { glb: "turbine/glb.glb" } }, T1);
    const a = lib.assets[0];
    expect(a.stage).toBe("views");
    expect(a.files).toEqual({ plain: "turbine/plain.jpg", glb: "turbine/glb.glb" });
    expect(a.created).toBe(T0);
  });

  it("refuses an asset without a valid slug", () => {
    expect(() => upsertAsset(empty(), { slug: "../etc", title: "x" })).toThrow(AssetError);
  });

  it("accepts and passes only concepts, and a pass can be undone", () => {
    let lib = upsertAsset(empty(), concept("aa"), T0);
    lib = upsertAsset(lib, concept("bb"), T0);
    lib = acceptAsset(lib, "aa", T1);
    lib = passAsset(lib, "bb", T1);
    const s = shelves(lib);
    expect(s.building.map((x) => x.slug)).toEqual(["aa"]);
    expect(s.passed.map((x) => x.slug)).toEqual(["bb"]);
    expect(s.waiting).toEqual([]);
    expect(() => acceptAsset(lib, "aa")).toThrow(/past the concept/);
    lib = unpassAsset(lib, "bb");
    expect(shelves(lib).waiting.map((x) => x.slug)).toEqual(["bb"]);
  });

  it("records where an asset is used, once", () => {
    let lib = upsertAsset(empty(), { ...concept("aa"), stage: "done" }, T0);
    lib = markUsedIn(lib, "aa", "motion-lab");
    lib = markUsedIn(lib, "aa", "motion-lab");
    expect(lib.assets[0].usedIn).toEqual(["motion-lab"]);
  });

  it("repairs a stored library", () => {
    const lib = normalizeLibrary({ assets: [concept("ok"), { slug: "BAD SLUG" }, concept("ok"), null] });
    expect(lib.assets.map((a) => a.slug)).toEqual(["ok"]);
  });

  it("counts parts with their counts and measures progress", () => {
    const lib = upsertAsset(empty(), { ...concept("pp"), stage: "parts", parts: { hull: { name: "Hull" }, wheel: { name: "Wheel", count: 6 } } }, T0);
    expect(partCount(lib.assets[0])).toBe(7);
    expect(progress(lib.assets[0])).toBeCloseTo(3 / 7);
  });

  it("builds safe storage keys only", () => {
    expect(fileKey("crawler", "glb", ".GLB")).toBe("crawler/glb.glb");
    expect(() => fileKey("crawler", "glb", "exe")).toThrow();
    expect(() => fileKey("../x", "concept", "jpg")).toThrow();
  });

  it("writes an embed that loads the GLB", () => {
    const lib = upsertAsset(empty(), concept("crawler"), T0);
    const s = embedSnippet(lib.assets[0], "https://x.test/crawler.glb");
    expect(s).toContain('"https://x.test/crawler.glb"');
    expect(s).toContain('id="asset-crawler"');
    // Add-ons import "three" by bare name, which a browser refuses from a raw CDN copy: this embed never ran.
    expect(s).not.toContain("unpkg.com");
    // Sized to the model (a 20 cm bird and a 4 m ray both fill the frame) and lit so metal isn't black.
    expect(s).toContain("setFromObject");
    expect(s).toContain("RoomEnvironment");
  });

  it("names the downloaded GLB the way the embed asks for it", () => {
    expect(glbName({ slug: "crawler" })).toBe("crawler.glb");
    expect(glbDownloadUrl({ slug: "crawler" }, "https://s.test/glb.glb?token=x")).toBe("https://s.test/glb.glb?token=x&download=crawler.glb");
    expect(glbDownloadUrl({ slug: "crawler" }, "/api/3d-assets/file?key=a")).toBe("/api/3d-assets/file?key=a");
  });
});

import { addUpload, parseImageDataUrl, slugFor } from "./engine";

describe("uploads", () => {
  it("makes unique slugs from words", () => {
    let lib = upsertAsset(empty(), concept("brass-bell"), T0);
    expect(slugFor(lib, "Brass Bell!")).toBe("brass-bell-2");
    expect(slugFor(lib, "   ")).toBe("asset");
    lib = upsertAsset(lib, concept("asset"), T0);
    expect(slugFor(lib, "?")).toBe("asset-2");
  });

  it("an upload is accepted on arrival and waits for views", () => {
    const { lib, slug } = addUpload(empty(), "My espresso machine", "my-espresso-machine/concept.jpg", T0);
    const a = lib.assets[0];
    expect(slug).toBe("my-espresso-machine");
    expect(a.stage).toBe("accepted");
    expect(a.source).toBe("uploaded");
    expect(shelves(lib).building).toHaveLength(1);
  });

  it("reads picture data URLs only", () => {
    expect(parseImageDataUrl("data:image/png;base64,iVBORw0KGgo=")?.ext).toBe("png");
    expect(parseImageDataUrl("data:image/jpeg;base64,/9j/4AAQ")?.ext).toBe("jpg");
    expect(parseImageDataUrl("data:text/html;base64,PGh0bWw+")).toBeNull();
    expect(parseImageDataUrl(42)).toBeNull();
  });
});

describe("builds on the PC", () => {
  const t = (n: number) => new Date(Date.UTC(2026, 11, 27, 12, n)).toISOString();
  const all = { concept: "mm/concept.jpg", plain: "mm/plain.jpg", left: "mm/left.jpg", front: "mm/front.jpg", top: "mm/top.jpg", exploded: "mm/exploded.jpg" };
  const lib = (...assets: Record<string, unknown>[]) => normalizeLibrary({ v: 1, assets: assets.map((a) => ({ title: String(a.slug), family: "x", created: t(0), updated: t(0), files: {}, usedIn: [], source: "drawn", stage: "concept", ...a })) });
  const one = (l: Library, slug = "mm") => l.assets.find((a) => a.slug === slug)!;

  it("Build it starts exactly one build, however often it is pressed", () => {
    const l = acceptAsset(lib({ slug: "mm", files: { concept: "mm/concept.jpg" } }), "mm", t(1));
    expect(one(l).build).toMatchObject({ state: "queued", step: "views", since: t(1) });
    expect(startBuild(l, "mm", t(5))).toEqual(l);
  });
  it("won't build a concept that isn't drawn or approved", () => {
    expect(() => acceptAsset(lib({ slug: "mm" }), "mm")).toThrow(/hasn't been drawn/);
    expect(() => startBuild(lib({ slug: "mm", files: { concept: "mm/concept.jpg" } }), "mm")).toThrow(/Press Build it/);
  });
  it("a described machine is drawn, then waits for its owner", () => {
    const { lib: l, slug } = describeAsset(lib(), "Build me a brass deep-sea diving bell with four portholes. Make it shiny", t(1));
    expect(one(l, slug)).toMatchObject({ title: "Brass deep-sea diving bell with four portholes", family: "brass deep-sea diving bell with four portholes. Make it shiny", stage: "concept", build: { state: "queued", step: "concept" } });
    const drawn = upsertAsset(l, { slug, files: { concept: `${slug}/concept.jpg` } });
    const back = reportBuild(drawn, slug, { state: "done" }, t(3));
    expect(one(back, slug).stage).toBe("concept");
    expect(one(back, slug).build).toBeUndefined();
  });
  it("turns weapons down in plain words, and nothing else", () => {
    expect(() => describeAsset(lib(), "a steampunk rifle")).toThrow(/doesn't make weapons/);
    expect(() => askBatch(lib(), "missiles")).toThrow(/doesn't make weapons/);
    expect(["a glue gun", "a water tank robot", "a robotic crab"].some(isWeaponIdea)).toBe(false);
  });
  it("is only done when every step is", () => {
    const l = lib({ slug: "mm", stage: "cad", files: all, build: { state: "running", step: "loop", note: "", since: t(1), at: t(1) } });
    expect(() => reportBuild(l, "mm", { state: "done" })).toThrow(/isn't finished/);
    const full = lib({ slug: "mm", stage: "threejs", files: { ...all, glb: "mm/glb.glb", loop: "mm/loop.mp4" }, parts: { a: { name: "A" } } });
    const done = one(reportBuild(full, "mm", { state: "done" }));
    expect(done.stage).toBe("done");
    expect(nextStep(done)).toBeNull();
  });
  it("keeps the build when the PC sends files, and keeps the batch when anything changes", () => {
    const l = askBatch(acceptAsset(lib({ slug: "mm", files: { concept: "mm/concept.jpg" } }), "mm", t(1)), "sea life", t(2));
    const after = upsertAsset(l, { slug: "mm", files: { plain: "mm/plain.jpg" } });
    expect(one(after).build?.state).toBe("queued");
    expect(after.batch?.theme).toBe("sea life");
    expect(normalizeLibrary(after).batch?.state).toBe("queued");
    expect(endBatch(after).batch).toBeUndefined();
    expect(endBatch(after, "no").batch).toMatchObject({ state: "failed", note: "no" });
  });
  it("hands out work in the right order", () => {
    const b = (state: string, step: string, n: number, extra = {}) => ({ state, step, note: "", since: t(n), at: t(n), ...extra });
    const now = Date.parse(t(5));
    const l = lib(
      { slug: "old-one", stage: "views", build: b("queued", "cad", 1) },
      { slug: "sketch", build: b("queued", "concept", 3) },
      { slug: "needs-claude", stage: "views", build: b("waiting", "parts", 0, { signin: true }) },
      { slug: "resting", stage: "views", build: b("waiting", "views", 0) },
      { slug: "broken", stage: "views", build: b("failed", "cad", 0) },
    );
    expect(nextJob(l, { signedIn: false }, now)).toEqual({ kind: "build", slug: "sketch" });
    const rest = { ...l, assets: l.assets.filter((a) => a.slug !== "sketch") };
    expect(nextJob(rest, { signedIn: false }, now)).toEqual({ kind: "build", slug: "old-one" });
    expect(nextJob(rest, { signedIn: true }, now)).toEqual({ kind: "build", slug: "needs-claude" });
    expect(nextJob(askBatch(rest, ""), { signedIn: true }, now)).toEqual({ kind: "batch", theme: "" });
    const only = (slug: string) => ({ ...l, assets: l.assets.filter((a) => a.slug === slug) });
    expect(nextJob(only("broken"), { signedIn: true }, now)).toBeNull();
    expect(nextJob(only("resting"), { signedIn: true }, now)).toBeNull();
    expect(nextJob(only("resting"), { signedIn: true }, now + 6 * 60_000)).toEqual({ kind: "build", slug: "resting" });
  });
  it("tells a question from a job in the chat", () => {
    expect(["Build me a robotic crab", "a brass diving bell", "can you make a lunar rover"].map(chiefIntent)).toEqual(["machine", "machine", "machine"]);
    expect(["draw 3 new concepts", "show me another batch"].map(chiefIntent)).toEqual(["batch", "batch"]);
    expect(["invent a machine", "surprise me", "make something cool"].map(chiefIntent)).toEqual(["batch", "batch", "batch"]);
    expect(chiefIntent("model this photo")).toBe("photo");
    expect(["how many parts does it have?", "what is it made of", "thanks"].map(chiefIntent)).toEqual(["ask", "ask", "ask"]);
  });
});
