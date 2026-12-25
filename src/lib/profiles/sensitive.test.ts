import { describe, expect, it } from "vitest";
import { applyChanges, describeChanges, sanitizeChanges } from "./changes";
import { seedProfiles } from "./seed";
import { sensitivityNote, sensitivityOf } from "./sensitive";
import { findItem } from "./tree";
import type { Item, ProfilesData } from "./types";

const base = seedProfiles();

/** The seed makes its own row ids, so rows are found by what they are called. */
function row(data: ProfilesData, label: string): Item {
  for (const n of Object.values(data.nodes)) {
    for (const s of n.sections) {
      const hit = s.items.find((i) => i.k === label);
      if (hit) return hit;
    }
  }
  throw new Error(`no row called ${label}`);
}

describe("what counts as sensitive", () => {
  it("knows the ones that belong in no prompt at all", () => {
    expect(sensitivityOf("ssn")).toBe("never");
    expect(sensitivityOf("Social Security number")).toBe("never");
    expect(sensitivityOf("Wifi password")).toBe("never");
    expect(sensitivityOf("CVV")).toBe("never");
    expect(sensitivityOf("OpenRouter api key")).toBe("never");
  });

  it("catches a Social Security number by its shape, whatever the label says", () => {
    expect(sensitivityOf("His number", "123-45-6789")).toBe("never");
  });

  it("asks rather than decides where a form might really need it", () => {
    expect(sensitivityOf("Account number")).toBe("warn");
    expect(sensitivityOf("Routing number")).toBe("warn");
    expect(sensitivityOf("Member id", "4455 6677 8899 0011")).toBe("warn");
  });

  it("leaves ordinary rows alone", () => {
    expect(sensitivityOf("Street address", "4810 Rosedale Rd")).toBe(null);
    expect(sensitivityOf("Shirt size", "Youth M")).toBe(null);
    expect(sensitivityOf("Phone", "513-555-0184")).toBe(null);
    expect(sensitivityOf("Pickup", "3:05 pm, east gate")).toBe(null);
  });
});

describe("what the warning says", () => {
  // The line shows on a row that is NOT held back. Saying "is held back" there
  // told the owner a number was safe while it sat in the open two lines above.
  it("describes the row as it stands, both tiers", () => {
    expect(sensitivityNote("never", "ssn")).toContain("Right now it still is");
    expect(sensitivityNote("never", "ssn")).not.toMatch(/is held back/);
    expect(sensitivityNote("warn", "Account number")).toContain("still being handed out");
  });

  it("names the row and never the value", () => {
    expect(sensitivityNote("never", "ssn").startsWith("ssn")).toBe(true);
    expect(sensitivityNote("never", "  ")).toContain("This row");
  });
});

describe("holding a row back", () => {
  it("takes the row out of the AI's reach and puts it back exactly as it was", () => {
    const manager = row(base, "Manager");
    const held = applyChanges(base, [{ op: "hold_item", item: manager.id, secret: true, noAi: true }]);
    const after = findItem(held.data, manager.id)?.item;
    expect(after?.secret).toBe(true);
    expect(after?.noAi).toBe(true);

    const back = applyChanges(held.data, held.undo);
    const again = findItem(back.data, manager.id)?.item;
    expect(again?.secret).toBeUndefined();
    expect(again?.noAi).toBeUndefined();
  });

  it("returns a row that was only masked to being only masked", () => {
    const pin = row(base, "Lunch account PIN");
    expect(pin.secret).toBe(true);
    expect(pin.noAi).toBeUndefined();

    const out = applyChanges(base, [{ op: "hold_item", item: pin.id, secret: false, noAi: false }]);
    expect(findItem(out.data, pin.id)?.item.secret).toBeUndefined();

    const undone = applyChanges(out.data, out.undo);
    expect(findItem(undone.data, pin.id)?.item.secret).toBe(true);
    expect(findItem(undone.data, pin.id)?.item.noAi).toBeUndefined();
  });

  it("says what it did in plain words, both ways", () => {
    const gas = row(base, "Gas code");
    const on = applyChanges(base, [{ op: "hold_item", item: gas.id, secret: true, noAi: true }]);
    expect(on.done.join(" ")).toContain("Held Gas code back from the AI");
    expect(describeChanges(base, [{ op: "hold_item", item: gas.id, secret: true, noAi: true }])[0].title).toBe(
      "Hold Gas code back from the AI",
    );
    expect(describeChanges(base, [{ op: "hold_item", item: gas.id, secret: false, noAi: false }])[0].title).toBe(
      "Let Gas code be handed out again",
    );
  });

  it("reports a row that is no longer there instead of guessing", () => {
    const r = applyChanges(base, [{ op: "hold_item", item: "gone", secret: true, noAi: true }]);
    expect(r.skipped.length).toBe(1);
    expect(r.undo.length).toBe(0);
  });

  it("is never something a model can ask for", () => {
    // A brain that could un-hold a row could help itself to the number the row
    // is holding back. The op is the owner's alone.
    expect(sanitizeChanges([{ op: "hold_item", item: "i1", secret: false, noAi: false }])).toEqual([]);
  });
});

describe("a credential never lands in the open", () => {
  it("holds a Social Security number back the moment the row is made", () => {
    const r = applyChanges(base, [{ op: "add_item", node: "son", section: "Papers", k: "ssn", v: "123-45-6789" }]);
    const made = row(r.data, "ssn");
    expect(made.secret).toBe(true);
    expect(made.noAi).toBe(true);
  });

  it("holds a password back even when a model filed it", () => {
    const changes = sanitizeChanges([
      { op: "add_item", node: "son", section: "Papers", k: "School portal password", v: "hunter2" },
    ]);
    const r = applyChanges(base, changes);
    expect(row(r.data, "School portal password").noAi).toBe(true);
  });

  it("leaves a row a form may need alone, so nothing is taken away quietly", () => {
    const r = applyChanges(base, [{ op: "add_item", node: "son", section: "Papers", k: "Club dues account", v: "00112233" }]);
    expect(row(r.data, "Club dues account").noAi).toBeUndefined();
    expect(sensitivityOf("Account number", "00112233")).toBe("warn");
  });
});
