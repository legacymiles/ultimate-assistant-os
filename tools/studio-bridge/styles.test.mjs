import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { goodStyleId, paceOf, readingTimes, styleStore } from "./styles.mjs";

const fresh = () => mkdtempSync(join(tmpdir(), "my-styles-"));

describe("my styles on the PC", () => {
  it("keeps the upload byte for byte, once, and lists newest first", () => {
    const s = styleStore(fresh());
    const f = join(s.root, "in.MP4");
    writeFileSync(f, "first bytes");
    s.keepOriginal("my-one", f);
    writeFileSync(f, "other bytes");
    s.keepOriginal("my-one", f);
    expect(readFileSync(s.file("my-one", "original"), "utf8")).toBe("first bytes");
    s.save("my-one", { name: "One", createdAt: "2026-01-01" });
    s.save("my-two", { name: "Two", createdAt: "2026-02-01" });
    expect(s.list().map((x) => [x.record.id, x.original, x.preview])).toEqual([["my-two", false, 0], ["my-one", true, 0]]);
  });
  it("moves a removed style aside instead of deleting it", () => {
    const s = styleStore(fresh());
    s.save("my-one", { name: "One" });
    expect(s.remove("my-one")).toBe(true);
    expect(s.list()).toEqual([]);
    expect(readdirSync(join(s.root, "_removed")).length).toBe(1);
  });
  it("only ever takes an id that is a plain folder name", () => {
    for (const bad of ["../x", "my-", "riot-frame", "my-A", "my-a/b", 4, null]) expect(goodStyleId(bad)).toBe(false);
    expect(goodStyleId("my-field-notes-2")).toBe(true);
  });
  it("measures pace and picks frames to read", () => {
    expect(paceOf([1, 2, 3, 4], 20)).toMatchObject({ cuts: 4, cutsPerSec: 0.8, shotSec: 1 });
    expect(paceOf([], 8)).toEqual({ cuts: 0, cutsPerSec: 0, shotSec: 8 });
    expect(readingTimes([], 12, 4)).toEqual([1.5, 4.5, 7.5, 10.5]);
    const t = readingTimes(Array.from({ length: 40 }, (_, i) => i * 0.5 + 0.5), 25, 12);
    expect(t).toHaveLength(12);
    expect(Math.max(...t)).toBeLessThan(25);
  });
});
