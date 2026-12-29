import { describe, expect, it } from "vitest";
import { addFacts, alreadyOnBoard, changesFor, emptyIntake, forget, keptLine, pendingFacts, readIntake, settle, type NewFact } from "./intake";
import { ROOT } from "@/lib/profiles/seed";
import { applyChanges } from "@/lib/profiles/changes";
import type { ProfileNode, ProfilesData } from "@/lib/profiles/types";

const node = (id: string, over: Partial<ProfileNode> & { name: string }): ProfileNode => ({
  id,
  kind: "thing",
  label: "Folder",
  sub: "",
  children: [],
  links: [],
  sections: [],
  media: [],
  ...over,
});

function board(): ProfilesData {
  return {
    version: 1,
    nodes: {
      [ROOT]: node(ROOT, { name: "Profiles", label: "Home", children: ["prints"] }),
      prints: node("prints", {
        name: "Northside Prints",
        label: "Business",
        sections: [{ id: "s1", title: "Details", items: [{ id: "i1", k: "Trading name", v: "Northside Prints" }] }],
      }),
    },
    log: [],
    settings: {},
  } as unknown as ProfilesData;
}

const fact = (over: Partial<NewFact> = {}): NewFact => ({
  profileName: "Northside Prints",
  profileId: "prints",
  kind: "business",
  section: "Details",
  k: "EIN",
  v: "88-1234567",
  why: "You told Jarvis in the Forms chat.",
  ...over,
});

describe("what the chat was told", () => {
  it("reads a broken store as an empty one rather than throwing", () => {
    expect(readIntake(null)).toEqual(emptyIntake());
    expect(readIntake({ facts: "nope" })).toEqual(emptyIntake());
    // A row with no label or no value is not a detail.
    expect(readIntake({ facts: [{ k: "", v: "x" }, { k: "EIN", v: "" }] }).facts).toEqual([]);
  });

  it("adds a detail as pending, newest first", () => {
    const one = addFacts(emptyIntake(), [fact()]);
    const two = addFacts(one.store, [fact({ k: "Mailing address", v: "12 Oak St" })]);
    expect(pendingFacts(two.store).map((f) => f.k)).toEqual(["Mailing address", "EIN"]);
    expect(two.added).toHaveLength(1);
  });

  it("does not ask twice about the same detail", () => {
    const one = addFacts(emptyIntake(), [fact()]);
    const again = addFacts(one.store, [fact()]);
    expect(again.added).toEqual([]);
    expect(again.skipped[0]).toContain("already waiting");
  });

  it("asks again when the owner says it again after a no", () => {
    // Owner, 2026-12-28: he typed his birthday a second time and was told to
    // "say it again in different words". Jarvis re-asking by itself would be
    // nagging; HIM raising it again is a new instruction.
    const one = addFacts(emptyIntake(), [fact()]);
    const said = settle(one.store, one.added[0].id, "dropped");
    const again = addFacts(said, [fact()]);
    expect(again.added).toHaveLength(1);
    expect(again.skipped).toEqual([]);
    expect(pendingFacts(again.store)).toHaveLength(1);
  });

  it("the revived card replaces the refusal instead of stacking beside it", () => {
    const one = addFacts(emptyIntake(), [fact()]);
    const said = settle(one.store, one.added[0].id, "dropped");
    const again = addFacts(said, [fact()]);
    expect(again.store.facts).toHaveLength(1);
    expect(again.store.facts[0].state).toBe("pending");
  });

  it("a different value for the same label is a correction, not a repeat", () => {
    const one = addFacts(emptyIntake(), [fact()]);
    const fixed = addFacts(one.store, [fact({ v: "88-7654321" })]);
    expect(fixed.added).toHaveLength(1);
    // The mishearing is replaced, not stacked under it.
    expect(pendingFacts(fixed.store)).toHaveLength(1);
    expect(pendingFacts(fixed.store)[0].v).toBe("88-7654321");
  });

  it("skips what the profile already says", () => {
    const data = board();
    expect(alreadyOnBoard(data, { profileId: "prints", k: "Trading name", v: "northside prints" })).toBe(true);
    const r = addFacts(emptyIntake(), [fact({ k: "Trading name", v: "Northside Prints" })], data);
    expect(r.added).toEqual([]);
    expect(r.skipped[0]).toContain("already has that");
  });

  it("refuses a detail with nothing in it", () => {
    const r = addFacts(emptyIntake(), [fact({ v: "  " })]);
    expect(r.added).toEqual([]);
    expect(r.skipped).toHaveLength(1);
  });

  it("forgets a settled card so the list does not grow forever", () => {
    const one = addFacts(emptyIntake(), [fact()]);
    expect(forget(one.store, one.added[0].id).facts).toEqual([]);
  });
});

describe("keeping it", () => {
  it("adds the row to the named section of the named profile", () => {
    const one = addFacts(emptyIntake(), [fact()]);
    const changes = changesFor(one.added[0], board());
    expect(changes).toEqual([{ op: "add_item", node: "prints", section: "Details", k: "EIN", v: "88-1234567" }]);
    const r = applyChanges(board(), changes);
    expect(r.done).toHaveLength(1);
    expect(r.data.nodes.prints.sections[0].items.map((i) => i.k)).toEqual(["Trading name", "EIN"]);
  });

  it("replaces a row with the same label instead of doubling it", () => {
    const one = addFacts(emptyIntake(), [fact({ k: "Trading name", v: "Northside Printing Co." })]);
    const changes = changesFor(one.added[0], board());
    expect(changes).toEqual([{ op: "set_item", item: "i1", v: "Northside Printing Co." }]);
    const r = applyChanges(board(), changes);
    expect(r.data.nodes.prints.sections[0].items).toHaveLength(1);
    expect(r.data.nodes.prints.sections[0].items[0].v).toBe("Northside Printing Co.");
  });

  it("creates a profile the board does not have yet, with its kind", () => {
    const one = addFacts(emptyIntake(), [fact({ profileId: undefined, profileName: "Resale shop", k: "Trading name", v: "Resale shop" })]);
    const changes = changesFor(one.added[0], board());
    expect(changes[0]).toMatchObject({ op: "add_node", parent: ROOT, name: "Resale shop", kind: "thing", label: "Business" });
    const r = applyChanges(board(), changes);
    expect(r.done).toHaveLength(2);
    const made = Object.values(r.data.nodes).find((n) => n.name === "Resale shop");
    expect(made?.sections[0].items[0].v).toBe("Resale shop");
  });

  it("never files a detail hidden — a hidden row could not fill the form it was given for", () => {
    const one = addFacts(emptyIntake(), [fact()]);
    const r = applyChanges(board(), changesFor(one.added[0], board()));
    const added = r.data.nodes.prints.sections[0].items.find((i) => i.k === "EIN");
    expect(added?.secret).toBeUndefined();
  });

  it("says where it went, in the owner's words", () => {
    const one = addFacts(emptyIntake(), [fact()]);
    expect(keptLine(one.added[0], false)).toContain("Northside Prints › Details");
    expect(keptLine(one.added[0], true)).toContain("new business profile");
  });
});

describe("saying where it really belongs", () => {
  it("re-aims the card that is waiting instead of leaving the wrong one up", () => {
    // Told as the owner's own, then corrected: "no, that's for Northside Prints".
    const first = addFacts(emptyIntake(), [fact({ profileId: "me", profileName: "My Profile", kind: "person" })]);
    expect(pendingFacts(first.store)).toHaveLength(1);

    const fixed = addFacts(first.store, [fact({ insteadOf: "My Profile" })]);
    const pending = pendingFacts(fixed.store);
    expect(pending).toHaveLength(1);
    expect(pending[0].profileName).toBe("Northside Prints");
    expect(pending[0].kind).toBe("business");
    expect(fixed.moved).toHaveLength(1);
    expect(fixed.added).toHaveLength(0);
  });

  it("keeps the card's place in the list, and says where it moved from", () => {
    const first = addFacts(emptyIntake(), [fact({ profileId: "me", profileName: "My Profile", kind: "person" })]);
    const id = pendingFacts(first.store)[0].id;
    const fixed = addFacts(first.store, [fact({ insteadOf: "my profile" })]);
    expect(pendingFacts(fixed.store)[0].id).toBe(id);
    expect(pendingFacts(fixed.store)[0].movedFrom).toBe("My Profile");
  });

  it("without the correction, the same detail on two profiles stays two cards", () => {
    // A mailing address really can be both the owner's and their shop's.
    const first = addFacts(emptyIntake(), [
      fact({ profileId: "me", profileName: "My Profile", kind: "person", k: "Mailing address", v: "418 Alder St" }),
    ]);
    const second = addFacts(first.store, [fact({ k: "Mailing address", v: "418 Alder St" })]);
    expect(pendingFacts(second.store)).toHaveLength(2);
    expect(second.moved).toHaveLength(0);
  });

  it("a correction naming a profile nothing is waiting for still lands as a card", () => {
    const one = addFacts(emptyIntake(), [fact({ insteadOf: "Some shop that never was" })]);
    expect(one.added).toHaveLength(1);
    expect(one.moved).toHaveLength(0);
    expect(pendingFacts(one.store)[0].profileName).toBe("Northside Prints");
  });

  it("never re-aims a card the owner already answered", () => {
    const first = addFacts(emptyIntake(), [fact({ profileId: "me", profileName: "My Profile", kind: "person" })]);
    const answered = settle(first.store, pendingFacts(first.store)[0].id, "dropped");
    const fixed = addFacts(answered, [fact({ insteadOf: "My Profile" })]);
    expect(fixed.moved).toHaveLength(0);
    expect(fixed.added).toHaveLength(1);
  });
});
