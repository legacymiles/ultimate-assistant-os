import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/recall/types";
import { ask, readQuestion, saidBack, type AskPerson } from "./ask";
import {
  OCCASIONS,
  asTag,
  occasionPatch,
  occasionsOf,
  vocabulary,
  asOccasion,
  customOccasion,
  rememberRead,
  unread,
} from "./occasions";

const photo = (id: string, over: Partial<Item> = {}): Item =>
  ({
    id,
    title: id,
    kind: "image",
    source: "upload",
    folderId: "f1",
    tags: [],
    createdAt: "2026-11-01",
    updatedAt: "2026-11-01",
    ...over,
  }) as Item;

const people: AskPerson[] = [
  { id: "isaiah", name: "Isaiah", role: "son" },
  { id: "bee", name: "Bee", role: "partner" },
];
const vocab = OCCASIONS;

describe("the vocabulary", () => {
  it("resolves a synonym to the one real tag", () => {
    expect(asOccasion("turkey day", vocab)?.id).toBe("thanksgiving");
    expect(asOccasion("bbq", vocab)?.id).toBe("cookout");
  });

  it("does not invent an occasion for a word it does not know", () => {
    expect(asOccasion("tuesday", vocab)).toBeNull();
  });

  it("keeps a word the owner typed", () => {
    expect(customOccasion("Pumpkin Patch")).toEqual({ id: "pumpkin-patch", label: "Pumpkin Patch", group: "Everyday" });
    expect(customOccasion("   ")).toBeNull();
  });

  it("offers words already used in the library alongside the built-in ones", () => {
    const v = vocabulary(["pumpkin-patch"]);
    expect(v.some((o) => o.id === "pumpkin-patch")).toBe(true);
    expect(v.length).toBe(OCCASIONS.length + 1);
  });

  it("reads the occasions off an item and ignores other tags", () => {
    expect(occasionsOf(["isaiah", "thanksgiving", "blurry"], vocab).map((o) => o.id)).toEqual(["thanksgiving"]);
  });

  it("adds and removes without disturbing the rest", () => {
    expect(occasionPatch(["isaiah", "beach"], ["thanksgiving"], ["beach"])).toEqual(["isaiah", "thanksgiving"]);
  });

  it("never writes the same occasion twice", () => {
    expect(occasionPatch(["thanksgiving"], ["Thanksgiving"])).toEqual(["thanksgiving"]);
  });

  it("strips punctuation out of a tag word", () => {
    expect(asTag("  Fourth of July!  ")).toBe("fourth-of-july");
  });
});

describe("what has already been looked at", () => {
  const shots = [
    { id: "a", tags: [] as string[] },
    { id: "b", tags: ["thanksgiving"] },
    { id: "c", tags: [] as string[] },
  ];

  it("offers only photos with no occasion on them", () => {
    expect(unread(shots, OCCASIONS, null).map((s) => s.id)).toEqual(["a", "c"]);
  });

  it("never offers one that was already read and found to be nothing", () => {
    const at = rememberRead(null, ["a"]);
    expect(unread(shots, OCCASIONS, at).map((s) => s.id)).toEqual(["c"]);
  });

  it("remembers without duplicating", () => {
    expect(rememberRead(rememberRead(null, ["a"]), ["a", "b"])).toEqual({ v: 1, ids: ["a", "b"] });
  });
});

describe("reading the question", () => {
  it("finds a person and an occasion in a plain sentence", () => {
    const q = readQuestion("show me thanksgiving pictures with my son", people, vocab);
    expect(q.terms).toEqual([
      { kind: "occasion", key: "thanksgiving", label: "Thanksgiving", keys: ["thanksgiving"] },
      { kind: "person", key: "role:child", label: "Isaiah", keys: ["isaiah"] },
    ]);
  });

  it("matches someone by name as well as by role", () => {
    expect(readQuestion("bee at the beach", people, vocab).terms).toEqual([
      { kind: "person", key: "bee", label: "Bee", keys: ["bee"] },
      { kind: "occasion", key: "beach", label: "Beach", keys: ["beach"] },
    ]);
  });

  it("prefers the longer phrase, so 'family dinner' is not 'dinner out'", () => {
    expect(readQuestion("family dinner photos", people, vocab).terms).toEqual([
      { kind: "occasion", key: "family-dinner", label: "Family dinner", keys: ["family-dinner"] },
    ]);
  });

  it("understands the word people actually use for the role", () => {
    const q = readQuestion("my son at the beach", people, vocab);
    expect(q.terms.find((t) => t.kind === "person")).toEqual({
      kind: "person",
      key: "role:child",
      label: "Isaiah",
      keys: ["isaiah"],
    });
  });

  it("asking for 'my son' with two sons means either of them, not both", () => {
    const two: AskPerson[] = [
      { id: "a", name: "Isaiah", role: "child" },
      { id: "b", name: "Noah", role: "child" },
    ];
    const q = readQuestion("my son at the beach", two, vocab);
    const person = q.terms.find((t) => t.kind === "person");
    expect(person?.keys).toEqual(["a", "b"]);
    // Naming only the first would be a lie about what the answer contains.
    expect(person?.label).toBe("son");
  });

  it("never reads 'show me' as the owner's own photos", () => {
    const withSelf: AskPerson[] = [{ id: "me", name: "Osh", role: "self" }];
    expect(readQuestion("show me the beach", withSelf, vocab).terms).toEqual([
      { kind: "occasion", key: "beach", label: "Beach", keys: ["beach"] },
    ]);
  });

  it("reports a word it does not know instead of dropping it", () => {
    const q = readQuestion("pictures from skiing", people, vocab);
    expect(q.terms).toEqual([]);
    expect(q.unknown).toContain("skiing");
  });

  it("does not treat filler words as unknown", () => {
    expect(readQuestion("show me my pictures", people, vocab).unknown).toEqual([]);
  });
});

describe("answering", () => {
  const items = [
    photo("a", { tags: ["thanksgiving", "isaiah"], identityIds: ["isaiah"], createdAt: "2026-11-27" }),
    photo("b", { tags: ["thanksgiving"], createdAt: "2026-11-26" }),
    photo("c", { tags: ["beach", "isaiah"], identityIds: ["isaiah"] }),
    photo("d", { tags: [] }),
  ];

  it("returns only photos that satisfy every term", () => {
    const r = ask("thanksgiving with my son", items, people, vocab);
    expect(r.hits.map((h) => h.item.id)).toEqual(["a"]);
    expect(r.near).toEqual([]);
  });

  it("says which terms put each photo there", () => {
    const r = ask("thanksgiving with my son", items, people, vocab);
    expect(r.hits[0].because.map((t) => t.label)).toEqual(["Thanksgiving", "Isaiah"]);
  });

  it("offers near misses only when nothing satisfies everything", () => {
    const r = ask("beach with bee", items, people, vocab);
    expect(r.hits).toEqual([]);
    expect(r.near.map((h) => h.item.id)).toEqual(["c"]);
  });

  it("finds either son, not photos containing both", () => {
    const two: AskPerson[] = [
      { id: "a", name: "Isaiah", role: "child" },
      { id: "b", name: "Noah", role: "child" },
    ];
    const shots = [photo("x", { tags: ["beach"], identityIds: ["b"] })];
    expect(ask("my son at the beach", shots, two, vocab).hits.map((h) => h.item.id)).toEqual(["x"]);
  });

  it("matches a person by their tag when they have no profile", () => {
    const loose: AskPerson[] = [{ name: "Gran" }];
    const r = ask("gran at christmas", [photo("g", { tags: ["gran", "christmas"] })], loose, vocab);
    expect(r.hits.map((h) => h.item.id)).toEqual(["g"]);
  });

  it("returns nothing at all when the question has no known words", () => {
    const r = ask("photos from skiing", items, people, vocab);
    expect(r.hits).toEqual([]);
    expect(r.near).toEqual([]);
  });

  it("puts the newest first", () => {
    const r = ask("thanksgiving", items, people, vocab);
    expect(r.hits.map((h) => h.item.id)).toEqual(["a", "b"]);
  });
});

describe("saying it back", () => {
  const items = [photo("a", { tags: ["thanksgiving", "isaiah"], identityIds: ["isaiah"] })];

  it("counts what it found", () => {
    expect(saidBack(ask("thanksgiving with my son", items, people, vocab))).toBe(
      "1 photo: Thanksgiving with Isaiah.",
    );
  });

  it("admits when it understood nothing", () => {
    expect(saidBack(ask("skiing", items, people, vocab))).toBe("I don't know any of those words yet.");
  });

  it("says plainly when the tag exists but no photo has it", () => {
    expect(saidBack(ask("funeral", items, people, vocab))).toBe("No photos tagged Funeral yet.");
  });
});
