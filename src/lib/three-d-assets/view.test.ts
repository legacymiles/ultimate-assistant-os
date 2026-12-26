import { describe, expect, it } from "vitest";
import { normalizeAsset, type Asset } from "./engine";
import { islandLine, leadAsset, sizeLine, stamps, tiltFor, topParts } from "./view";

const make = (x: Partial<Asset> & { slug: string }): Asset => normalizeAsset({ title: x.slug, files: {}, ...x }, "2026-12-26T10:00:00.000Z")!;

describe("drafting table view", () => {
  it("stamps come from the files: done, one now, the rest to do", () => {
    const a = make({ slug: "crawler", stage: "views", files: { concept: "c", plain: "p", left: "l", front: "f", top: "t", exploded: "e" } });
    expect(stamps(a).map((s) => s.state)).toEqual(["done", "done", "now", "todo", "todo", "todo"]);
  });

  it("a concept waits on the owner", () => {
    const s = stamps(make({ slug: "organ", stage: "concept", files: { concept: "c" } }));
    expect(s[0]).toMatchObject({ state: "now", note: "your call" });
  });

  it("leads with the pick, else the newest past concept", () => {
    const list = [make({ slug: "new-concept", stage: "concept" }), make({ slug: "building", stage: "views" })];
    expect(leadAsset(list)?.slug).toBe("building");
    expect(leadAsset(list, "new-concept")?.slug).toBe("new-concept");
    expect(leadAsset([], null)).toBeNull();
  });

  it("names the biggest parts and writes their sizes", () => {
    const a = make({ slug: "turbine", parts: { hub: { name: "Hub", size_mm: { d: 300, h: 200 } }, blade: { name: "Blade", size_mm: { l: 1200, w: 180, h: 40 } }, pin: { name: "Pin", size_mm: { l: 20, w: 5, h: 5 } } } });
    expect(topParts(a, 2).map((p) => p.id)).toEqual(["blade", "hub"]);
    expect(sizeLine({ name: "Blade", size_mm: { l: 1200, w: 180, h: 40 } })).toBe("1,200 × 180 × 40 mm");
    expect(sizeLine({ name: "Hub", size_mm: { d: 300 } })).toBe("Ø 300 mm");
  });

  it("the island says what the PC is doing, or what waits", () => {
    expect(islandLine([make({ slug: "aa", stage: "accepted", files: { concept: "c" } })]).text).toContain("Views");
    expect(islandLine([make({ slug: "bb", stage: "concept" })]).bold).toBe("1 concept waiting");
    expect(islandLine([]).text).toContain("Drop a photo");
  });

  it("tilts are stable and gentle", () => {
    expect(tiltFor("crawler")).toBe(tiltFor("crawler"));
    expect(Math.abs(tiltFor("anything-at-all"))).toBeLessThanOrEqual(4.5);
  });
});
