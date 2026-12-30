import { describe, expect, it } from "vitest";
import { buildLedger, duplicates, elsewhere, homeOf, place, totals, type LedgerAccount, type LedgerFile } from "./ledger";

const f = (id: string, over: Partial<LedgerFile> = {}): LedgerFile => ({ id, name: `${id}.jpg`, path: "Ultimate Assistant OS › Photos", mime: "image/jpeg", size: 1000, ...over });

const full: LedgerAccount = {
  email: "StorageDump01@gmail.com",
  inventory: { truncated: false, files: [f("a1", { key: "item:beach", md5: "m-beach", modified: "2025-01-01" }), f("a2", { key: "item:cake", md5: "m-cake", modified: "2025-02-01" })] },
};
const filling: LedgerAccount = {
  email: "storagedump02@gmail.com",
  inventory: { truncated: false, files: [f("b1", { key: "item:dog", md5: "m-dog", modified: "2026-06-01" })] },
};

describe("ledger — one file, one drive", () => {
  it("knows which drive holds each item, by its Dashboard id", () => {
    const l = buildLedger([full, filling]);
    expect(homeOf(l, "item:beach")?.email).toBe("storagedump01@gmail.com");
    expect(homeOf(l, "item:dog")?.email).toBe("storagedump02@gmail.com");
    expect(homeOf(l, "item:nope")).toBeUndefined();
  });

  it("will not copy a photo the full drive already holds into the next drive", () => {
    const l = buildLedger([full, filling]);
    const p = place(l, { key: "item:beach", md5: "m-beach" }, "storagedump02@gmail.com");
    expect(p).toMatchObject({ action: "skip", why: "same-item", in: { email: "storagedump01@gmail.com" } });
  });

  it("catches the same picture saved as a different item, by its bytes", () => {
    const l = buildLedger([full, filling]);
    const p = place(l, { key: "item:beach-copy", md5: "m-beach" }, "storagedump02@gmail.com");
    expect(p).toMatchObject({ action: "skip", why: "same-bytes", in: { name: "a1.jpg" } });
  });

  it("updates a file in place when the target already holds it", () => {
    const l = buildLedger([full, filling]);
    expect(place(l, { key: "item:dog", md5: "m-dog-v2" }, "storagedump02@gmail.com")).toEqual({ action: "here" });
  });

  it("uploads what no drive has", () => {
    const l = buildLedger([full, filling]);
    expect(place(l, { key: "item:new", md5: "m-new" }, "storagedump02@gmail.com")).toEqual({ action: "upload" });
    expect(place(l, { key: "item:doc" }, "storagedump02@gmail.com")).toEqual({ action: "upload" });
  });

  it("does not treat a file as elsewhere when this drive has a copy too", () => {
    const both: LedgerAccount = { email: "storagedump02@gmail.com", inventory: { truncated: false, files: [f("b9", { key: "item:beach" })] } };
    const l = buildLedger([full, both]);
    expect(elsewhere(l, "item:beach", "storagedump02@gmail.com")).toBeUndefined();
  });

  it("lists files already sitting in two drives, the oldest copy first", () => {
    const twin: LedgerAccount = {
      email: "storagedump02@gmail.com",
      inventory: { truncated: false, files: [f("b2", { key: "item:beach", md5: "m-beach", size: 4_000_000, modified: "2026-03-01" })] },
    };
    const d = duplicates(buildLedger([full, twin]));
    expect(d).toHaveLength(1); // by item and by bytes are the same pair — counted once
    expect(d[0].holders.map((h) => h.email)).toEqual(["storagedump01@gmail.com", "storagedump02@gmail.com"]);
    expect(d[0].wasted).toBe(4_000_000);
  });

  it("does not call two copies inside one drive a cross-drive duplicate", () => {
    const one: LedgerAccount = { email: "x@gmail.com", inventory: { truncated: false, files: [f("1", { md5: "m" }), f("2", { md5: "m" })] } };
    expect(duplicates(buildLedger([one]))).toEqual([]);
  });

  it("says when a listing was cut short or never read, so 'not found' is not trusted blindly", () => {
    const l = buildLedger([{ email: "a@gmail.com", inventory: { truncated: true, files: [] } }, { email: "b@gmail.com" }]);
    expect(l.partial).toEqual(["a@gmail.com"]);
    expect(l.unread).toEqual(["b@gmail.com"]);
  });

  it("counts files, duplicates and wasted bytes", () => {
    const twin: LedgerAccount = { email: "storagedump02@gmail.com", inventory: { truncated: false, files: [f("b2", { md5: "m-cake", size: 500 })] } };
    expect(totals(buildLedger([full, twin]))).toEqual({ files: 3, duplicates: 1, wasted: 500 });
  });
});
