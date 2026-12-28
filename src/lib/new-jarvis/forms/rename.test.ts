import { describe, expect, it } from "vitest";
import { readFormsRename, renameLine } from "./rename";
import { addFacts, alreadyOnBoard, changesFor, emptyIntake, isRename, keptLine, type NewFact } from "./intake";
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
      [ROOT]: node(ROOT, { name: "Profiles", label: "Home", children: ["me", "son", "prints"] }),
      me: node("me", { name: "My Profile", kind: "person", label: "Person" }),
      son: node("son", {
        name: "My Son",
        kind: "person",
        label: "Person",
        sections: [{ id: "s1", title: "Details", items: [{ id: "i1", k: "Full name", v: "Leo Marquez" }] }],
      }),
      prints: node("prints", { name: "Northside Prints", label: "Business" }),
    },
    log: [],
    // Every real board carries this list (checked on the owner's own board).
    memory: [],
  } as unknown as ProfilesData;
}

const fact = (f: NewFact) => f;

describe("the Forms chat reads a rename as a rename", () => {
  it("renames the PROFILE, not a row, and says which one", () => {
    const got = readFormsRename(board(), "change the name of my son's profile to Leonard");
    expect(got?.fact?.op).toBe("rename");
    expect(got?.fact?.profileId).toBe("son");
    expect(got?.fact?.was).toBe("My Son");
    expect(got?.fact?.v).toBe("Leonard");
    expect(got?.said).toMatch(/My Son/);
    expect(got?.said).toMatch(/nothing is saved/i);
  });

  it("writes rename_node, so the card's name really changes", () => {
    const got = readFormsRename(board(), "rename Northside Prints to Northside Print Co");
    const changes = changesFor({ ...(got!.fact as NewFact), id: "f1", state: "pending", at: "" }, board());
    expect(changes).toEqual([{ op: "rename_node", node: "prints", name: "Northside Print Co" }]);
    const after = applyChanges(board(), changes);
    expect(after.data.nodes.prints.name).toBe("Northside Print Co");
  });

  it("leaves a ROW edit to the model, exactly as before", () => {
    expect(readFormsRename(board(), "change my son's full name to Leonard Marquez")).toBeNull();
    expect(readFormsRename(board(), "my EIN is 12-3456789")).toBeNull();
    expect(readFormsRename(board(), "call the printer tomorrow about the order")).toBeNull();
  });

  it("asks which profile instead of renaming the wrong one", () => {
    const got = readFormsRename(board(), "rename the quux thing to Bramble");
    expect(got?.fact).toBeUndefined();
    expect(got?.said).toMatch(/which one/i);
  });

  it("never lands on My Profile just because that is the default", () => {
    const got = readFormsRename(board(), "rename Northside Prints to Northside Print Co");
    expect(got?.fact?.profileId).toBe("prints");
    expect(got?.fact?.profileId).not.toBe("me");
  });
});

describe("a rename card behaves like the other Forms cards", () => {
  it("is its own kind, so it never collapses into a row card", () => {
    const r = addFacts(emptyIntake(), [
      fact({ op: "rename", profileId: "son", profileName: "My Son", was: "My Son", kind: "person", section: "Details", k: "Profile name", v: "Leonard", why: "" }),
      fact({ profileId: "son", profileName: "My Son", kind: "person", section: "Details", k: "Profile name", v: "Leonard", why: "" }),
    ], board());
    expect(r.added).toHaveLength(2);
    expect(r.added.filter((f) => isRename(f))).toHaveLength(1);
  });

  it("replaces an earlier rename of the same profile rather than stacking", () => {
    const one = addFacts(emptyIntake(), [
      fact({ op: "rename", profileId: "son", profileName: "My Son", was: "My Son", kind: "person", section: "Details", k: "Profile name", v: "Leonard", why: "" }),
    ], board());
    const two = addFacts(one.store, [
      fact({ op: "rename", profileId: "son", profileName: "My Son", was: "My Son", kind: "person", section: "Details", k: "Profile name", v: "Leo", why: "" }),
    ], board());
    expect(two.store.facts.filter((f) => f.state === "pending")).toHaveLength(1);
    expect(two.store.facts.find((f) => f.state === "pending")?.v).toBe("Leo");
  });

  it("does not ask about a rename to the name it already has", () => {
    expect(alreadyOnBoard(board(), { op: "rename", profileId: "son", k: "Profile name", v: "My Son" })).toBe(true);
    expect(alreadyOnBoard(board(), { op: "rename", profileId: "son", k: "Profile name", v: "Leonard" })).toBe(false);
  });

  it("refuses a rename with no profile to act on", () => {
    const r = addFacts(emptyIntake(), [
      fact({ op: "rename", profileName: "Nobody", was: "Nobody", kind: "person", section: "Details", k: "Profile name", v: "Leonard", why: "" }),
    ], board());
    expect(r.added).toHaveLength(0);
    expect(r.skipped[0]).toMatch(/no profile/i);
  });

  it("says what it did in the owner's words", () => {
    const line = keptLine({ id: "f", op: "rename", profileId: "son", profileName: "My Son", was: "My Son", kind: "person", section: "Details", k: "Profile name", v: "Leonard", why: "", at: "", state: "kept" }, false);
    expect(line).toMatch(/Renamed to Leonard/);
    expect(line).toMatch(/stayed where it was/);
  });

  it("writes one record line with both names", () => {
    expect(renameLine({ was: "My Son", profileName: "My Son", v: "Leonard" })).toBe("RENAME · My Son → Leonard");
  });
});

describe("a rename card survives being stored", () => {
  it("is still a rename after a reload, never a row", async () => {
    const { readIntake } = await import("./intake");
    const r = addFacts(emptyIntake(), [
      { op: "rename", profileId: "son", profileName: "My Son", was: "My Son", kind: "person", section: "Details", k: "Profile name", v: "Leonard", why: "" },
    ], board());
    const back = readIntake(JSON.parse(JSON.stringify(r.store)));
    const card = back.facts[0];
    expect(card.op).toBe("rename");
    expect(card.was).toBe("My Son");
    expect(changesFor(card, board())).toEqual([{ op: "rename_node", node: "son", name: "Leonard" }]);
  });
});
