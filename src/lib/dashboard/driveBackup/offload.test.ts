import { describe, expect, it } from "vitest";
import { planOffload } from "./offload";
import type { Item } from "@/lib/recall/types";

// ---------------------------------------------------------------------------
// The rule that decides what gets DELETED from the device. Tested on its own,
// because every bug here costs someone a photo.
// ---------------------------------------------------------------------------

function photo(id: string, size: number, extra: Partial<Item["attachment"]> = {}): Item {
  return {
    id,
    title: `photo ${id}`,
    body: "",
    summary: "",
    kind: "image",
    source: "upload",
    folderId: null,
    tags: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    attachment: { name: `${id}.jpg`, type: "image/jpeg", size, fileId: `f-${id}`, url: "data:,", ...extra },
  } as unknown as Item;
}

const backedUp = (...ids: string[]) => new Map(ids.map((id) => [id, `drive-${id}`]));
const local = (...ids: string[]) => new Set(ids.map((id) => `f-${id}`));

describe("planOffload", () => {
  it("frees the biggest files first, and stops as soon as the target is met", () => {
    const items = [photo("a", 1_000), photo("b", 9_000), photo("c", 5_000)];
    const plan = planOffload(items, backedUp("a", "b", "c"), local("a", "b", "c"), 10_000);
    expect(plan.candidates.map((c) => c.itemId)).toEqual(["b", "c"]);
  });

  it("never offloads a file Drive has not confirmed, and says why", () => {
    const items = [photo("a", 9_000)];
    const plan = planOffload(items, backedUp(), local("a"), 9_000);
    expect(plan.candidates).toEqual([]);
    expect(plan.held[0].reason).toMatch(/Drive does not have this version/);
  });

  it("never offloads a file whose size was never recorded", () => {
    // Size is what Drive's copy is checked against; with no size there is no
    // check, and an unchecked delete is the one thing this must not do.
    const plan = planOffload([photo("a", 0)], backedUp("a"), local("a"), 9_000);
    expect(plan.candidates).toEqual([]);
    expect(plan.held[0].reason).toMatch(/size was never recorded/);
  });

  it("skips what is already offloaded and what this device no longer holds", () => {
    const items = [photo("a", 9_000, { offloadedAt: "2026-02-01T00:00:00.000Z" }), photo("b", 9_000)];
    const plan = planOffload(items, backedUp("a", "b"), local("a"), 20_000);
    // "b" is backed up but its blob is on another device; "a" has already gone.
    expect(plan.candidates).toEqual([]);
  });

  it("does nothing at all when there is no space to reclaim", () => {
    const plan = planOffload([photo("a", 9_000)], backedUp("a"), local("a"), 0);
    expect(plan.candidates).toEqual([]);
    expect(plan.target).toBe(0);
  });

  it("leaves items with no attachment alone", () => {
    const note = { ...photo("a", 9_000), kind: "note", attachment: null } as unknown as Item;
    const plan = planOffload([note], backedUp("a"), local("a"), 9_000);
    expect(plan.candidates).toEqual([]);
    expect(plan.held).toEqual([]);
  });
});
