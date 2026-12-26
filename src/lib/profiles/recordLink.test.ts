// The bug these guard, in the owner's words: he asked for an address to be
// deleted off his profile and it "didnt delete it". The finding part
// was fixed first (forms/remove.ts). This is the half that came after: it DID
// find it, the row went, and the Life record put it back on the next load.

import { describe, expect, it } from "vitest";
import { applyChanges } from "./changes";
import { syncLifeRecord } from "./imports";
import { clearFromRecord, parseRecordKey, restoreToRecord } from "./recordLink";
import { emptyProfiles } from "./seed";
import type { LifeRecord } from "@/lib/jarvis/record/types";
import type { ProfilesData } from "./types";

const now = "2026-12-25T00:00:00.000Z";

/** A record shaped like the one this was measured on. */
function sampleRecord(): LifeRecord {
  return {
    version: 1,
    updatedAt: now,
    fields: {
      legal_first: { value: "joshua", updatedAt: now, source: "you" },
      address_line1: { value: "12 Larkspur Way", updatedAt: now, source: "you" },
      address_line2: { value: "Unit 7", updatedAt: now, source: "you" },
    },
    groups: {
      household_members: [{ id: "h1", values: { name: "Royce Henry", relation: "Son" }, updatedAt: now, source: "you" }],
    },
  };
}

/** The board after the record has been imported into My Profile once. */
function boardWithRecord(): ProfilesData {
  return syncLifeRecord(emptyProfiles(), sampleRecord()).data;
}

function rowNamed(data: ProfilesData, label: string): { id: string; v: string } | undefined {
  const it = data.nodes.me?.sections.flatMap((s) => s.items).find((i) => i.k === label);
  return it ? { id: it.id, v: it.v } : undefined;
}

describe("reading a record key", () => {
  it("knows a single field from a row of a group", () => {
    expect(parseRecordKey("field:address_line1")).toEqual({ kind: "field", field: "address_line1" });
    expect(parseRecordKey("group:jobs:j1")).toEqual({ kind: "entry", group: "jobs", entry: "j1" });
  });

  it("leaves a shape it does not know alone instead of guessing", () => {
    expect(parseRecordKey("recall:p4")).toBeNull();
    expect(parseRecordKey("")).toBeNull();
  });
});

describe("taking the detail out of the record", () => {
  it("clears the field and remembers what it held", () => {
    const r = clearFromRecord(sampleRecord(), ["field:address_line1"]);
    expect(r.record.fields.address_line1).toBeUndefined();
    expect(r.record.fields.legal_first?.value).toBe("joshua");
    expect(r.undo?.fields).toEqual({ address_line1: "12 Larkspur Way" });
  });

  it("takes out a whole group row and keeps it for later", () => {
    const r = clearFromRecord(sampleRecord(), ["group:household_members:h1"]);
    expect(r.record.groups.household_members).toHaveLength(0);
    expect(r.undo?.entries?.[0]).toMatchObject({ group: "household_members", entry: { id: "h1" } });
  });

  it("says nothing happened when nothing matched", () => {
    const record = sampleRecord();
    const r = clearFromRecord(record, ["field:not_a_field", "group:jobs:nope", "junk"]);
    expect(r.record).toBe(record);
    expect(r.undo).toBeUndefined();
  });
});

describe("putting it back", () => {
  it("restores the value", () => {
    const cleared = clearFromRecord(sampleRecord(), ["field:address_line1"]);
    const back = restoreToRecord(cleared.record, cleared.undo);
    expect(back.fields.address_line1?.value).toBe("12 Larkspur Way");
  });

  it("restores a group row under its own id, and will not double it", () => {
    const cleared = clearFromRecord(sampleRecord(), ["group:household_members:h1"]);
    const back = restoreToRecord(cleared.record, cleared.undo);
    expect(back.groups.household_members).toHaveLength(1);
    expect(back.groups.household_members[0].id).toBe("h1");
    expect(restoreToRecord(back, cleared.undo).groups.household_members).toHaveLength(1);
  });

  it("does nothing at all with nothing to put back", () => {
    const record = sampleRecord();
    expect(restoreToRecord(record, undefined)).toBe(record);
  });
});

describe("the detail the owner asked to be rid of", () => {
  it("names the record key when the row it filled is removed", () => {
    const board = boardWithRecord();
    const row = rowNamed(board, "Street address")!;
    const r = applyChanges(board, [{ op: "remove_item", item: row.id }]);
    expect(r.done[0]).toContain("Street address");
    expect(r.recordKeys).toEqual(["field:address_line1"]);
    expect(r.data.nodes.me.recordKeys?.["field:address_line1"]).toBeUndefined();
  });

  it("STAYS gone through the next page load, once the record is cleared too", () => {
    const board = boardWithRecord();
    const row = rowNamed(board, "Street address")!;
    const r = applyChanges(board, [{ op: "remove_item", item: row.id }]);
    const record = clearFromRecord(sampleRecord(), r.recordKeys).record;
    // withImports() runs this on every Profiles mount. This is the line that
    // was putting it back.
    const reloaded = syncLifeRecord(r.data, record);
    expect(rowNamed(reloaded.data, "Street address")).toBeUndefined();
    expect(rowNamed(reloaded.data, "Legal first name")?.v).toBe("joshua");
  });

  it("comes back, as it did live, when only the board is changed", () => {
    const board = boardWithRecord();
    const row = rowNamed(board, "Street address")!;
    const r = applyChanges(board, [{ op: "remove_item", item: row.id }]);
    const reloaded = syncLifeRecord(r.data, sampleRecord());
    expect(rowNamed(reloaded.data, "Street address")?.v).toBe("12 Larkspur Way");
  });

  it("takes the apt number with its own ask, not with the street", () => {
    const board = boardWithRecord();
    const r = applyChanges(board, [{ op: "remove_item", item: rowNamed(board, "Street address")!.id }]);
    expect(rowNamed(r.data, "Apt / unit")?.v).toBe("Unit 7");
    const r2 = applyChanges(r.data, [{ op: "remove_item", item: rowNamed(r.data, "Apt / unit")!.id }]);
    expect(r2.recordKeys).toEqual(["field:address_line2"]);
  });
});

describe("undo brings both halves back", () => {
  it("puts the row back bound to the record, so the record fills it instead of adding a second", () => {
    const board = boardWithRecord();
    const row = rowNamed(board, "Street address")!;
    const removed = applyChanges(board, [{ op: "remove_item", item: row.id }]);
    const cleared = clearFromRecord(sampleRecord(), removed.recordKeys);

    const undone = applyChanges(removed.data, removed.undo);
    const record = restoreToRecord(cleared.record, cleared.undo);
    expect(undone.data.nodes.me.recordKeys?.["field:address_line1"]).toBe(row.id);

    const reloaded = syncLifeRecord(undone.data, record);
    const back = reloaded.data.nodes.me.sections.flatMap((s) => s.items).filter((i) => i.k === "Street address");
    expect(back).toHaveLength(1);
    expect(back[0].v).toBe("12 Larkspur Way");
  });

  it("leaves a row that never came from the record alone", () => {
    const board = boardWithRecord();
    const added = applyChanges(board, [{ op: "add_item", node: "me", section: "Notes", k: "Gate code", v: "4412" }]);
    const id = added.data.nodes.me.sections.flatMap((s) => s.items).find((i) => i.k === "Gate code")!.id;
    const r = applyChanges(added.data, [{ op: "remove_item", item: id }]);
    expect(r.recordKeys).toEqual([]);
    expect(clearFromRecord(sampleRecord(), r.recordKeys).undo).toBeUndefined();
  });
});
