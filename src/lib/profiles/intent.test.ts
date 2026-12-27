import { describe, expect, it } from "vitest";
import { applyChanges } from "./changes";
import { headline, headlineParts, readRename, renamePromptBlock, splitHeadline, targetOf } from "./intent";
import { offlineBrain } from "./offline";
import { systemPrompt } from "./agent";
import { seedProfiles } from "./seed";

const data = seedProfiles();
// The seed's son is "My Son", with a "Full name" row of "Leo Marquez".
const SON = "son";

describe("the request that was measured broken on 2026-12-27", () => {
  const asked = [
    "change the name of my son's profile to Leonard",
    "rename My Son to Leonard",
    "change My Son's name to Leonard",
    "change the name of My Son to Leonard",
    "My Son is now called Leonard",
  ];

  for (const q of asked) {
    it(`renames the profile, not a row: "${q}"`, () => {
      const r = readRename(data, q, SON);
      expect(r).not.toBeNull();
      expect(r!.changes).toEqual([{ op: "rename_node", node: SON, name: "Leonard" }]);
      expect(r!.target).toBe(SON);
      // Never the "Full name" row — that is the silent misroute this fixes.
      expect(r!.changes.some((c) => c.op === "set_item")).toBe(false);
    });

    it(`reads it back as one record line: "${q}"`, () => {
      const r = readRename(data, q, SON)!;
      expect(r.readback).toBe("RENAME · My Son → Leonard");
      expect(r.text).toContain("My Son");
      expect(r.text).toContain("Leonard");
    });
  }

  it("really renames when it is applied", () => {
    const r = readRename(data, "rename My Son to Leonard", SON)!;
    const out = applyChanges(data, r.changes);
    expect(out.data.nodes[SON].name).toBe("Leonard");
    expect(out.skipped).toEqual([]);
    // The row underneath is untouched.
    const row = out.data.nodes[SON].sections.flatMap((s) => s.items).find((i) => i.k === "Full name");
    expect(row?.v).toBe("Leo Marquez");
  });

  it("offers the row edit as the other reading, instead of guessing", () => {
    const r = readRename(data, "rename My Son to Leonard", SON)!;
    expect(r.instead?.changes[0].op).toBe("set_item");
    expect(r.instead?.label.toLowerCase()).toContain("full name");
  });
});

describe("a named field is a row, never the profile", () => {
  it("changes the Full name row and keeps the profile's name", () => {
    const r = readRename(data, "change my son's full name to Leonard Marquez", SON)!;
    expect(r.changes[0].op).toBe("set_item");
    expect(r.readback).toBe("SET · Full name · Leo Marquez → Leonard Marquez");
    expect(r.text).toContain("stays called");
    expect(r.instead?.changes[0].op).toBe("rename_node");
  });

  it("applies to the row only", () => {
    const r = readRename(data, "change My Son's legal name to Leonard Marquez", SON)!;
    const out = applyChanges(data, r.changes);
    expect(out.data.nodes[SON].name).toBe("My Son");
    expect(out.data.nodes[SON].sections.flatMap((s) => s.items).find((i) => i.k === "Full name")?.v).toBe("Leonard Marquez");
  });
});

describe("which profile", () => {
  it("uses the profile you are standing in when you say 'this profile'", () => {
    const r = readRename(data, "change the name of this profile to Leonard", SON)!;
    expect(r.changes).toEqual([{ op: "rename_node", node: SON, name: "Leonard" }]);
  });

  it("asks with real candidates instead of renaming the wrong card", () => {
    const r = readRename(data, "rename the printing thing to Northside", "root")!;
    if (r.pick) {
      expect(r.changes).toEqual([]);
      expect(r.pick.to).toBe("Northside");
    } else {
      // If it did resolve, it must have resolved to a real profile, never a row.
      expect(r.changes[0].op).toBe("rename_node");
    }
  });

  it("never invents a profile", () => {
    const r = readRename(data, "rename Zebediah Quux to Leonard", "root")!;
    expect(r.changes).toEqual([]);
    expect(r.pick).toBeTruthy();
  });
});

describe("sentences that are not a rename fall straight through", () => {
  for (const q of [
    "what is my son's teacher's email",
    "call the vendor tomorrow about the film order",
    "add a phone number for Ms. Alvarez",
    "show me pictures of my son",
    "move My Son into My Businesses",
  ]) {
    it(`leaves "${q}" alone`, () => {
      expect(readRename(data, q, SON)).toBeNull();
    });
  }
});

describe("the offline reader — no PC, no key", () => {
  it("renames instead of answering 'Here's My Son.'", () => {
    const r = offlineBrain(data, "rename My Son to Leonard", SON, "all", []);
    expect(r.actions.changes).toEqual([{ op: "rename_node", node: SON, name: "Leonard" }]);
  });

  it("no longer writes a name into the Full name row", () => {
    const r = offlineBrain(data, "change the name of my son's profile to Leonard", SON, "all", []);
    expect(r.actions.changes?.every((c) => c.op !== "set_item")).toBe(true);
    expect(r.actions.changes).toEqual([{ op: "rename_node", node: SON, name: "Leonard" }]);
  });

  it("asks rather than guessing when the profile is unknown", () => {
    const r = offlineBrain(data, "change the name of the Quux profile to Leonard", "root", "all", []);
    expect(r.actions.changes ?? []).toEqual([]);
    expect(r.text.toLowerCase()).toContain("which");
  });

  it("still edits a row when a row is what was named", () => {
    const r = offlineBrain(data, "change My Son's full name to Leonard Marquez", SON, "all", []);
    expect(r.actions.changes?.[0].op).toBe("set_item");
  });
});

describe("the read-back line for any change set", () => {
  it("names a rename", () => {
    expect(headline(data, [{ op: "rename_node", node: SON, name: "Leonard" }])).toBe("RENAME · My Son → Leonard");
  });

  it("names the profile a new row lands on", () => {
    expect(headline(data, [{ op: "add_item", node: SON, section: "Contact", k: "Phone", v: "555" }])).toBe("ADD · Phone · 555 to My Son");
  });

  it("masks a private value", () => {
    const secret = data.nodes.shell.sections.flatMap((s) => s.items).find((i) => i.secret);
    expect(secret).toBeTruthy();
    expect(headline(data, [{ op: "set_item", item: secret!.id, v: "9999" }])).toContain("••••");
  });

  it("counts the rest", () => {
    const line = headline(data, [
      { op: "rename_node", node: SON, name: "Leonard" },
      { op: "add_item", node: SON, section: "Contact", k: "Phone", v: "555" },
    ]);
    expect(line).toBe("RENAME · My Son → Leonard · +1 more");
  });
});

describe("the profile a change set writes to, before it is applied", () => {
  it("finds it for a rename", () => {
    expect(targetOf(data, [{ op: "rename_node", node: SON, name: "Leonard" }])).toBe(SON);
  });

  it("finds it for a row edit", () => {
    const row = data.nodes[SON].sections.flatMap((s) => s.items)[0];
    expect(targetOf(data, [{ op: "set_item", item: row.id, v: "x" }])).toBe(SON);
  });

  it("matches what applyChanges focuses, so the card and the save agree", () => {
    const changes = [{ op: "rename_node" as const, node: SON, name: "Leonard" }];
    expect(targetOf(data, changes)).toBe(applyChanges(data, changes).focus);
  });
});

describe("every brain is told the same rule", () => {
  it("the prompt carries the profile-vs-row distinction", () => {
    const p = systemPrompt(data, SON);
    expect(p).toContain("THE PROFILE'S NAME IS NOT A ROW INSIDE IT");
    expect(p).toContain("rename_node");
    expect(renamePromptBlock()).toContain("Never set_item");
  });
});

describe("the read-back, split for the slip", () => {
  it("strikes the old name and weights the new one", () => {
    const parts = headlineParts(data, [{ op: "rename_node", node: SON, name: "Leonard" }]);
    expect(parts).toEqual({ op: "RENAME", of: undefined, was: "My Son", now: "Leonard", more: undefined });
  });

  it("keeps the row's label beside the values", () => {
    const row = data.nodes[SON].sections.flatMap((s) => s.items).find((i) => i.k === "Full name")!;
    expect(headlineParts(data, [{ op: "set_item", item: row.id, v: "Leonard Marquez" }])).toEqual({
      op: "SET",
      of: "Full name",
      was: "Leo Marquez",
      now: "Leonard Marquez",
      more: undefined,
    });
  });

  it("carries the rest of the set", () => {
    const parts = headlineParts(data, [
      { op: "rename_node", node: SON, name: "Leonard" },
      { op: "add_item", node: SON, section: "Contact", k: "Phone", v: "555" },
    ]);
    expect(parts?.more).toBe("+1 more");
  });

  it("is null when there is nothing to say", () => {
    expect(headlineParts(data, [])).toBeNull();
  });
});

describe("a signed slip keeps the words it was signed with", () => {
  it("does not re-read the line against data the save already changed", () => {
    const changes = [{ op: "rename_node" as const, node: SON, name: "Leonard" }];
    const line = headline(data, changes);
    const after = applyChanges(data, changes).data;
    // Recomputed against the new data it would read "Leonard → Leonard".
    expect(headline(after, changes)).toBe("RENAME · Leonard → Leonard");
    // The stored line still says what was agreed.
    expect(splitHeadline(line)).toEqual({ op: "RENAME", of: undefined, was: "My Son", now: "Leonard", more: undefined });
  });
});
