import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/recall/types";
import { occasionCards } from "./occasionMemory";
import { OCCASIONS } from "./occasions";

const photo = (id: string, over: Partial<Item> = {}): Item =>
  ({
    id,
    title: id,
    kind: "image",
    source: "upload",
    folderId: "f",
    tags: [],
    createdAt: "2026-11-27T00:00:00.000Z",
    updatedAt: "2026-11-27T00:00:00.000Z",
    ...over,
  }) as Item;

const people = [{ id: "isaiah", name: "Isaiah" }];

describe("what Jarvis is told about the library", () => {
  it("makes one card per occasion that has photos", () => {
    const cards = occasionCards(
      [photo("a", { tags: ["thanksgiving"] }), photo("b", { tags: ["thanksgiving"] }), photo("c", { tags: ["beach"] })],
      OCCASIONS,
      people,
    );
    expect(cards.map((c) => c.externalId)).toEqual(["occasion:beach", "occasion:thanksgiving"]);
    expect(cards[1].content).toContain("2 photos");
  });

  it("names who turns up in them", () => {
    const [card] = occasionCards([photo("a", { tags: ["thanksgiving"], identityIds: ["isaiah"] })], OCCASIONS, people);
    expect(card.content).toContain("People in them: Isaiah.");
    expect(card.content).toContain('"thanksgiving with Isaiah"');
  });

  it("gives a span only when the dates really differ", () => {
    const one = occasionCards([photo("a", { tags: ["beach"] })], OCCASIONS, people)[0];
    expect(one.content).toContain("on 27 November 2026");
    const two = occasionCards(
      [photo("a", { tags: ["beach"] }), photo("b", { tags: ["beach"], createdAt: "2024-07-04T00:00:00.000Z" })],
      OCCASIONS,
      people,
    )[0];
    expect(two.content).toContain("from 4 July 2024 to 27 November 2026");
  });

  it("ignores a tag that is not an occasion, so a person is never a card", () => {
    expect(occasionCards([photo("a", { tags: ["isaiah", "blurry"] })], OCCASIONS, people)).toEqual([]);
  });

  it("ignores anything that is not a picture", () => {
    expect(occasionCards([photo("n", { kind: "note", tags: ["beach"] })], OCCASIONS, people)).toEqual([]);
  });

  it("says nothing at all about an occasion with no photos", () => {
    const cards = occasionCards([photo("a", { tags: ["beach"] })], OCCASIONS, people);
    expect(cards.some((c) => c.externalId === "occasion:funeral")).toBe(false);
  });
});
