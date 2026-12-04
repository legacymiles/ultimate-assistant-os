import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/recall/types";
import { personTag, rememberTags, renames, retagPlan, type NameTagsAtRest } from "./tags";

const item = (over: Partial<Item>): Item =>
  ({
    id: "i1",
    title: "A photo",
    kind: "image",
    source: "upload",
    folderId: "f1",
    tags: [],
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    ...over,
  }) as Item;

describe("personTag", () => {
  it("lower-cases and hyphenates", () => {
    expect(personTag("  Leo  Smith ")).toBe("leo-smith");
  });
  it("is empty for a nameless person, so nothing is tagged with nothing", () => {
    expect(personTag("   ")).toBe("");
  });
});

describe("renames", () => {
  const at: NameTagsAtRest = { v: 1, by: { leo: "leo", bee: "bee" } };

  it("reports a name that moved", () => {
    expect(renames(at, [{ id: "leo", name: "Leonard" }])).toEqual([
      { identityId: "leo", from: "leo", to: "leonard" },
    ]);
  });

  it("says nothing when the name is the same", () => {
    expect(renames(at, [{ id: "leo", name: "Leo" }])).toEqual([]);
  });

  it("is not a rename when nothing was ever written for them", () => {
    expect(renames(at, [{ id: "new", name: "Ada" }])).toEqual([]);
  });

  it("ignores a rename to nothing rather than tagging with an empty word", () => {
    expect(renames(at, [{ id: "leo", name: "  " }])).toEqual([]);
  });
});

describe("retagPlan", () => {
  const r = { identityId: "leo", from: "leo", to: "leonard" };

  it("rewrites the word on that person's photos", () => {
    const items = [item({ id: "a", identityIds: ["leo"], tags: ["leo", "park"] })];
    expect(retagPlan(items, r)).toEqual([{ id: "a", tags: ["leonard", "park"] }]);
  });

  it("leaves a photo that is not theirs alone, word or no word", () => {
    const items = [item({ id: "b", identityIds: ["bee"], tags: ["leo"] })];
    expect(retagPlan(items, r)).toEqual([]);
  });

  it("leaves their photos that never carried the word alone", () => {
    const items = [item({ id: "c", identityIds: ["leo"], tags: ["park"] })];
    expect(retagPlan(items, r)).toEqual([]);
  });

  it("does not duplicate when the new word is already there", () => {
    const items = [item({ id: "d", identityIds: ["leo"], tags: ["leo", "leonard"] })];
    expect(retagPlan(items, r)).toEqual([{ id: "d", tags: ["leonard"] }]);
  });
});

describe("rememberTags", () => {
  it("records what was written and keeps everyone else", () => {
    const at: NameTagsAtRest = { v: 1, by: { bee: "bee" } };
    expect(rememberTags(at, [{ id: "leo", name: "Leo" }])).toEqual({ v: 1, by: { bee: "bee", leo: "leo" } });
  });

  it("does not record a nameless person", () => {
    expect(rememberTags(null, [{ id: "x", name: " " }])).toEqual({ v: 1, by: {} });
  });
});
