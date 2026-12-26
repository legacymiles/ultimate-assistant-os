import { describe, expect, it } from "vitest";
import { findRemovable, nothingToRemove, whatIsThere, whichOne } from "./remove";
import { addFacts, changesFor, emptyIntake, keptLine, type IntakeFact } from "./intake";
import type { ProfilesData } from "@/lib/profiles/types";

/** A board with the owner, a shop, and a second shop — the ambiguity case. */
function board(): ProfilesData {
  return {
    version: 1,
    nodes: {
      root: { id: "root", name: "Home", kind: "place", label: "Home", sections: [], children: ["me", "shop", "other"] },
      me: {
        id: "me",
        name: "Joshua",
        kind: "person",
        label: "You",
        children: [],
        sections: [
          {
            id: "s1",
            title: "Details",
            items: [
              { id: "i1", k: "Mailing address", v: "418 Alder St, Apt 3" },
              { id: "i2", k: "Phone", v: "555-0101" },
              { id: "i3", k: "Social Security number", v: "123-45-6789", noAi: true },
            ],
          },
        ],
      },
      shop: {
        id: "shop",
        name: "Northside Prints",
        kind: "thing",
        label: "Business",
        children: [],
        sections: [
          {
            id: "s2",
            title: "Details",
            items: [
              { id: "i4", k: "Mailing address", v: "2140 Harper Ave, Suite 4" },
              { id: "i5", k: "EIN", v: "88-1234567" },
            ],
          },
        ],
      },
      other: {
        id: "other",
        name: "Alder Supply",
        kind: "thing",
        label: "Business",
        children: [],
        sections: [{ id: "s3", title: "Details", items: [{ id: "i6", k: "Account number", v: "AS-9912" }] }],
      },
    },
    log: [],
  } as unknown as ProfilesData;
}

describe("findRemovable", () => {
  it("finds the exact row and says which profile it is on", () => {
    const found = findRemovable(board(), "EIN");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ profileName: "Northside Prints", itemId: "i5", v: "88-1234567", how: "exact" });
  });

  it("returns every profile carrying the label, so the caller can ask which", () => {
    const found = findRemovable(board(), "mailing address");
    expect(found.map((f) => f.profileName)).toEqual(["Joshua", "Northside Prints"]);
    // The owner's own comes first: "remove my address" means theirs far more often.
    expect(found[0].itemId).toBe("i1");
  });

  it("narrows to the profile the owner named", () => {
    const found = findRemovable(board(), "mailing address", "Northside Prints");
    expect(found).toHaveLength(1);
    expect(found[0].itemId).toBe("i4");
  });

  it("answers to a word out of the business's own name", () => {
    expect(findRemovable(board(), "EIN", "northside")).toHaveLength(1);
    expect(findRemovable(board(), "EIN", "my shop")).toHaveLength(0);
  });

  it("matches a shorter word the owner used for a longer label", () => {
    const found = findRemovable(board(), "address", "Northside Prints");
    expect(found).toHaveLength(1);
    expect(found[0].how).toBe("partial");
  });

  it("never matches a label that merely contains the letters", () => {
    // "ein" inside "being" was the trap: whole words only.
    expect(findRemovable(board(), "bei")).toHaveLength(0);
    // Both are partial hits, and the owner's own profile sorts ahead of a business.
    expect(findRemovable(board(), "number").map((f) => f.k)).toEqual(["Social Security number", "Account number"]);
  });

  it("finds a kept-back row but never carries its value", () => {
    const found = findRemovable(board(), "Social Security number");
    expect(found).toHaveLength(1);
    expect(found[0].secret).toBe(true);
    expect(found[0].v).toBe("");
  });

  it("returns nothing for a word that is on no profile", () => {
    expect(findRemovable(board(), "passport")).toEqual([]);
    expect(findRemovable(null, "EIN")).toEqual([]);
    expect(findRemovable(board(), "")).toEqual([]);
  });

  it("writes both lines in the owner's words", () => {
    expect(nothingToRemove("passport", "Northside Prints")).toContain("Northside Prints");
    expect(whichOne(findRemovable(board(), "mailing address"))).toContain("Northside Prints › Mailing address");
  });
});

describe("a removal as an intake card", () => {
  const row = findRemovable(board(), "EIN")[0];
  const asFact = {
    op: "remove" as const,
    itemId: row.itemId,
    profileId: row.profileId,
    profileName: row.profileName,
    kind: row.kind,
    section: row.section,
    k: row.k,
    v: row.v,
    why: "You asked Jarvis to take it off.",
  };

  it("lands as a pending card even though the value IS on the board", () => {
    // The add path skips a detail already on file. A removal must not: the row
    // being there is the whole point of the card.
    const r = addFacts(emptyIntake(), [asFact], board());
    expect(r.added).toHaveLength(1);
    expect(r.added[0].op).toBe("remove");
    expect(r.added[0].itemId).toBe("i5");
    expect(r.skipped).toEqual([]);
  });

  it("asks once: a second request for the same row is not a second card", () => {
    const first = addFacts(emptyIntake(), [asFact], board());
    const again = addFacts(first.store, [asFact], board());
    expect(again.added).toEqual([]);
    expect(again.skipped[0]).toContain("already waiting");
  });

  it("is never confused with adding the same label back", () => {
    const first = addFacts(emptyIntake(), [asFact], board());
    const add = addFacts(
      first.store,
      [{ profileId: "shop", profileName: "Northside Prints", kind: "business", section: "Details", k: "EIN", v: "99-7654321", why: "new one" }],
      board(),
    );
    expect(add.added).toHaveLength(1);
    expect(add.store.facts.filter((f) => f.state === "pending")).toHaveLength(2);
  });

  it("turns into exactly one remove_item, with no profile created", () => {
    const fact = addFacts(emptyIntake(), [asFact], board()).added[0];
    expect(changesFor(fact, board())).toEqual([{ op: "remove_item", item: "i5" }]);
  });

  it("will not act on a card with no row behind it", () => {
    const broken = { ...asFact, itemId: "" };
    const r = addFacts(emptyIntake(), [broken], board());
    expect(r.added).toEqual([]);
    expect(r.skipped[0]).toContain("no row");
    expect(changesFor({ op: "remove", itemId: "" } as IntakeFact, board())).toEqual([]);
  });

  it("says it can be put back, because Profiles keeps the undo", () => {
    const fact = addFacts(emptyIntake(), [asFact], board()).added[0];
    expect(keptLine(fact, false)).toContain("Changed today");
  });

  it("carries a kept-back row with no value at all", () => {
    const secret = findRemovable(board(), "Social Security number")[0];
    const r = addFacts(
      emptyIntake(),
      [{ op: "remove", itemId: secret.itemId, profileId: secret.profileId, profileName: secret.profileName, kind: secret.kind, section: secret.section, k: secret.k, v: "", why: "asked" }],
      board(),
    );
    expect(r.added).toHaveLength(1);
    expect(r.added[0].v).toBe("");
  });
});

// ---------------------------------------------------------------------------
// What the owner actually typed, 2026-12-25: "remove 418 alder and that apt
// numbers from my profile". The chat looked for rows LABELLED "address",
// "street address", "mailing address", found none it was sure of, and asked
// him how they were labelled — on a board that was carrying the address the
// whole time. Two things were wrong, and both are held here.
// ---------------------------------------------------------------------------
describe("the address he read out loud", () => {
  it("finds the row by its VALUE, not only its label", () => {
    const hit = findRemovable(board(), "418 alder");
    expect(hit.map((r) => r.itemId)).toEqual(["i1"]);
    expect(hit[0].how).toBe("value");
    expect(hit[0].k).toBe("Mailing address");
  });

  it("finds it with the filler words he used", () => {
    expect(findRemovable(board(), "that 418 alder address")[0]?.itemId).toBe("i1");
  });

  it("still takes the label when he uses one", () => {
    expect(findRemovable(board(), "EIN")[0]?.how).toBe("exact");
  });

  it("never matches a value on vague words alone", () => {
    // "my old address" against values would hit the first row with a number.
    expect(findRemovable(board(), "my old address").every((r) => r.how !== "value")).toBe(true);
    expect(findRemovable(board(), "the number").every((r) => r.how !== "value")).toBe(true);
  });

  it("needs every word he said, not just one of them", () => {
    expect(findRemovable(board(), "418 beechwood")).toEqual([]);
  });

  it("matches a held-back row by value without ever carrying the value", () => {
    const hit = findRemovable(board(), "123-45-6789");
    expect(hit[0]?.itemId).toBe("i3");
    expect(hit[0]?.secret).toBe(true);
    expect(hit[0]?.v).toBe("");
  });
});

describe('"my profile" means his', () => {
  it.each(["me", "my", "my profile", "mine", "myself", "my own profile"])(
    "narrows to the owner's own profile for %s",
    (said) => {
      const hit = findRemovable(board(), "mailing address", said);
      expect(hit.map((r) => r.profileId)).toEqual(["me"]);
    },
  );

  it("still tells one business from another", () => {
    expect(findRemovable(board(), "mailing address", "Northside").map((r) => r.profileId)).toEqual(["shop"]);
  });

  it("asks when no profile was named and two carry the label", () => {
    expect(new Set(findRemovable(board(), "mailing address").map((r) => r.profileId)).size).toBeGreaterThan(1);
  });
});

describe("a miss is never a dead end", () => {
  it("hands back what the profile DOES hold", () => {
    const holds = whatIsThere(board(), "me");
    expect(holds.map((h) => h.profileName)).toEqual(["Joshua"]);
    expect(holds[0].labels).toContain("Mailing address");
    expect(holds[0].labels).toContain("Phone");
  });

  it("covers the whole board when no profile was named", () => {
    expect(whatIsThere(board()).length).toBeGreaterThan(1);
  });

  it("says it looked at values too", () => {
    expect(nothingToRemove("passport", "My Profile")).toContain("labelled or written");
  });
});
