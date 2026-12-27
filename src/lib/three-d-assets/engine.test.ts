import { describe, expect, it } from "vitest";
import {
  acceptAsset, AssetError, embedSnippet, fileKey, glbDownloadUrl, glbName, markUsedIn, normalizeLibrary, partCount,
  passAsset, progress, shelves, unpassAsset, upsertAsset, type Library,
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
