import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadRefs, mimeFromPath, refKind } from "./flow-refs.mjs";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("refKind", () => {
  it("knows an image data URL", () => {
    expect(refKind(PNG)).toBe("data");
    expect(refKind("data:image/jpeg;base64,/9j/4AAQ")).toBe("data");
  });

  it("refuses a data URL that is not an image", () => {
    // A PDF or an HTML data URL would otherwise be handed to an image model.
    expect(refKind("data:application/pdf;base64,JVBERi0=")).toBe("none");
    expect(refKind("data:text/html;base64,PGgxPg==")).toBe("none");
  });

  it("treats a Windows path as a path, not a URL scheme", () => {
    // C: looks like a scheme to a careless regex, and this runs on Windows.
    expect(refKind("C:/Users/honey/pic.png")).toBe("path");
    expect(refKind("C:\\Users\\honey\\pic.png")).toBe("path");
    expect(refKind("./art/hero.jpg")).toBe("path");
  });

  it("does not accept a web URL, because nothing here downloads", () => {
    expect(refKind("https://example.com/a.png")).toBe("none");
  });

  it("is unbothered by nothing at all", () => {
    expect(refKind("")).toBe("none");
    expect(refKind("   ")).toBe("none");
    expect(refKind(null)).toBe("none");
    expect(refKind(undefined)).toBe("none");
    expect(refKind(42)).toBe("none");
  });
});

describe("mimeFromPath", () => {
  it("maps the types an image model takes", () => {
    expect(mimeFromPath("a.png")).toBe("image/png");
    expect(mimeFromPath("a.JPG")).toBe("image/jpeg");
    expect(mimeFromPath("a.jpeg")).toBe("image/jpeg");
    expect(mimeFromPath("a.webp")).toBe("image/webp");
  });

  it("gives null for anything else, so it is refused rather than guessed", () => {
    expect(mimeFromPath("a.pdf")).toBeNull();
    expect(mimeFromPath("a.txt")).toBeNull();
    expect(mimeFromPath("noextension")).toBeNull();
  });
});

describe("loadRefs", () => {
  it("passes a data URL straight through", () => {
    expect(loadRefs([PNG])).toEqual({ refs: [PNG], bad: [] });
  });

  it("reads a real file into a data URL", () => {
    const dir = mkdtempSync(join(tmpdir(), "flowrefs-"));
    const file = join(dir, "pic.png");
    writeFileSync(file, Buffer.from([1, 2, 3, 4]));
    const { refs, bad } = loadRefs([file]);
    expect(bad).toEqual([]);
    expect(refs[0]).toBe(`data:image/png;base64,${Buffer.from([1, 2, 3, 4]).toString("base64")}`);
  });

  it("REPORTS what it could not use instead of dropping it", () => {
    // The whole point. A silently ignored argument still returns a good
    // picture, so nothing looks wrong -- which is how the model pin stayed
    // broken until the quota ledger refused to add up.
    const { refs, bad } = loadRefs(["C:/nope/missing.png", "notes.txt", "https://example.com/a.png"]);
    expect(refs).toEqual([]);
    expect(bad).toHaveLength(3);
    expect(bad[0]).toContain("no such file");
    expect(bad[1]).toContain("only png, jpg, webp or gif");
  });

  it("refuses an empty file, which reads fine and draws nothing", () => {
    const dir = mkdtempSync(join(tmpdir(), "flowrefs-"));
    const file = join(dir, "empty.jpg");
    writeFileSync(file, Buffer.alloc(0));
    const { refs, bad } = loadRefs([file]);
    expect(refs).toEqual([]);
    expect(bad[0]).toContain("empty");
  });

  it("keeps the good ones when one is bad", () => {
    const { refs, bad } = loadRefs([PNG, "C:/nope/missing.png"]);
    expect(refs).toEqual([PNG]);
    expect(bad).toHaveLength(1);
  });

  it("takes nothing, a bare string, or a list", () => {
    expect(loadRefs()).toEqual({ refs: [], bad: [] });
    expect(loadRefs([])).toEqual({ refs: [], bad: [] });
    expect(loadRefs(PNG)).toEqual({ refs: [PNG], bad: [] });
  });
});
