import { describe, expect, it } from "vitest";
import { SEED_BOTS } from "./seed";
import { emptyStore, mergeById, resolve, upsert } from "./store";
import type { Bot, EaWorldStore } from "./types";

/**
 * Starring and ranking are edits to a record like any other, which means they
 * go through the same seed-override path. The subtle case — and the one that
 * would quietly lose data — is starring a bot that only exists as a SEED.
 */
function star(store: EaWorldStore, id: string, patch: Partial<Bot>): EaWorldStore {
  const current = resolve(store).bots.find((b) => b.id === id);
  return current ? upsert(store, "bots", { ...current, ...patch }) : store;
}

const seeded = SEED_BOTS[0];

describe("favouriting", () => {
  it("starts with nothing starred", () => {
    expect(resolve(emptyStore()).bots.every((b) => !b.favorite)).toBe(true);
  });

  it("stars a seeded bot by writing the WHOLE record, not a fragment", () => {
    const after = star(emptyStore(), seeded.id, { favorite: true });
    const stored = after.bots.find((b) => b.id === seeded.id);
    expect(stored?.favorite).toBe(true);
    // Everything the seed carried has to survive: the store holds overrides by
    // id, so a half record would replace the seed with one missing its source,
    // its measured line and the features taken out of it.
    expect(stored?.name).toBe(seeded.name);
    expect(stored?.how).toBe(seeded.how);
    expect(stored?.weakness).toBe(seeded.weakness);
    expect(stored?.featureIds).toEqual(seeded.featureIds);
  });

  it("shows the star through resolve(), not just in the raw store", () => {
    const after = star(emptyStore(), seeded.id, { favorite: true });
    expect(resolve(after).bots.find((b) => b.id === seeded.id)?.favorite).toBe(true);
  });

  it("un-stars without losing the record", () => {
    const on = star(emptyStore(), seeded.id, { favorite: true });
    const off = star(on, seeded.id, { favorite: false });
    const b = resolve(off).bots.find((x) => x.id === seeded.id);
    expect(b?.favorite).toBe(false);
    expect(b?.name).toBe(seeded.name);
  });

  it("does not duplicate the bot when starred twice", () => {
    const once = star(emptyStore(), seeded.id, { favorite: true });
    const twice = star(once, seeded.id, { rating: 4 });
    expect(twice.bots.filter((b) => b.id === seeded.id)).toHaveLength(1);
    expect(resolve(twice).bots.filter((b) => b.id === seeded.id)).toHaveLength(1);
  });

  it("keeps a star and a rank independent of each other", () => {
    // A bot can be a favourite because it is worth studying rather than good.
    const s1 = star(emptyStore(), seeded.id, { favorite: true });
    const b1 = resolve(s1).bots.find((b) => b.id === seeded.id);
    expect(b1?.favorite).toBe(true);
    expect(b1?.rating).toBeUndefined();

    const s2 = star(s1, seeded.id, { rating: 2 });
    const b2 = resolve(s2).bots.find((b) => b.id === seeded.id);
    expect(b2?.favorite).toBe(true);
    expect(b2?.rating).toBe(2);
  });
});

describe("the leaderboard order", () => {
  /** The comparator the Bots table uses for "Sort: my ranking". */
  const byMine = (a: Bot, b: Bot) => {
    if (!!b.favorite !== !!a.favorite) return b.favorite ? 1 : -1;
    const ra = a.rating ?? -1;
    const rb = b.rating ?? -1;
    if (rb !== ra) return rb - ra;
    return a.name.localeCompare(b.name);
  };

  const bot = (name: string, over: Partial<Bot> = {}): Bot => ({
    ...SEED_BOTS[0],
    id: name,
    name,
    favorite: false,
    rating: undefined,
    ...over,
  });

  it("puts favourites above everything, whatever they scored", () => {
    const rows = [bot("high", { rating: 5 }), bot("fav", { favorite: true, rating: 1 })];
    expect([...rows].sort(byMine).map((b) => b.name)).toEqual(["fav", "high"]);
  });

  it("orders by your score, high to low", () => {
    const rows = [bot("two", { rating: 2 }), bot("five", { rating: 5 }), bot("four", { rating: 4 })];
    expect([...rows].sort(byMine).map((b) => b.name)).toEqual(["five", "four", "two"]);
  });

  it("sorts UNRATED last — below a bot you scored 1", () => {
    // "Unrated" and "rated 1" are opposite claims. A list that floats the
    // unrated to the top is recommending what you have not judged.
    const rows = [bot("unrated"), bot("worst", { rating: 1 })];
    expect([...rows].sort(byMine).map((b) => b.name)).toEqual(["worst", "unrated"]);
  });

  it("breaks ties by name, so the order never shuffles between renders", () => {
    const rows = [bot("beta", { rating: 3 }), bot("alpha", { rating: 3 })];
    expect([...rows].sort(byMine).map((b) => b.name)).toEqual(["alpha", "beta"]);
  });

  it("keeps a starred bot visible to the Favourites filter after a reload", () => {
    const after = star(emptyStore(), seeded.id, { favorite: true, rating: 5 });
    // What a reload does: seeds merged with stored overrides, same as resolve.
    const reloaded = mergeById(SEED_BOTS, after.bots, after.hiddenSeeds);
    expect(reloaded.filter((b) => b.favorite).map((b) => b.id)).toEqual([seeded.id]);
  });
});
