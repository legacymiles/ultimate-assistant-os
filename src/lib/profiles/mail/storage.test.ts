import { describe, expect, it } from "vitest";
import { applyChanges, describeChanges, sanitizeChanges } from "../changes";
import { emptyProfiles } from "../seed";
import type { Change, ProfilesData } from "../types";
import { mailBlock, mailMarkdown } from "./forAgent";
import { mailOffline } from "./offline";
import { storageDesk, type DriveFacts } from "./storage";

const GB = 1024 ** 3;
const TODAY = "2026-12-30";

function desk(): ProfilesData {
  const d = emptyProfiles();
  return applyChanges(d, [
    { op: "add_mail", ref: "new:a", address: "storagedump01@gmail.com", purpose: "storage" },
    { op: "add_mail", ref: "new:b", address: "storagedump02@gmail.com", purpose: "storage" },
    { op: "add_mail", ref: "new:c", address: "joshua@gmail.com", purpose: "personal" },
  ] as Change[]).data;
}
const id = (d: ProfilesData, address: string) => d.mail!.find((b) => b.address === address)!.id;

function named(): ProfilesData {
  let d = desk();
  d = applyChanges(d, [
    { op: "set_drive", mail: id(d, "storagedump01@gmail.com"), drive: { name: "Overflow 01 · Photos", category: "photos", state: "full", order: 1, holds: ["phone photos 2019–2023"], usedGb: 15, limitGb: 15, lastBackupAt: "2025-08-02" } },
    { op: "set_drive", mail: id(d, "storagedump02@gmail.com"), drive: { name: "Overflow 02 · Videos", category: "videos", state: "filling", order: 2, site: true } },
  ]).data;
  return d;
}

describe("the drive card on a storage email", () => {
  it("names and categorises a drive, and undoes exactly", () => {
    const d = desk();
    const r = applyChanges(d, [{ op: "set_drive", mail: id(d, "storagedump01@gmail.com"), drive: { name: "Overflow 01 · Photos", category: "photos", state: "full" } }]);
    const box = r.data.mail!.find((b) => b.address === "storagedump01@gmail.com")!;
    expect(box.drive).toMatchObject({ name: "Overflow 01 · Photos", category: "photos", state: "full", holds: [] });
    expect(applyChanges(r.data, r.undo).data.mail!.find((b) => b.id === box.id)!.drive).toBeUndefined();
  });

  it("lets only one drive take new backups — marking a new one filling marks the old one full, and undo puts both back", () => {
    const d = named();
    const r = applyChanges(d, [{ op: "set_drive", mail: id(d, "storagedump01@gmail.com"), drive: { state: "filling" } }]);
    const get = (x: ProfilesData, a: string) => x.mail!.find((b) => b.address === a)!.drive!.state;
    expect(get(r.data, "storagedump01@gmail.com")).toBe("filling");
    expect(get(r.data, "storagedump02@gmail.com")).toBe("full");
    expect(r.done.join(" ")).toMatch(/now marked full/);
    const back = applyChanges(r.data, r.undo).data;
    expect(get(back, "storagedump01@gmail.com")).toBe("full");
    expect(get(back, "storagedump02@gmail.com")).toBe("filling");
  });

  it("adds to what a drive holds without repeating a line", () => {
    const d = named();
    const r = applyChanges(d, [{ op: "set_drive", mail: id(d, "storagedump01@gmail.com"), drive: { holds: ["Phone photos 2019–2023", "wedding video"] } }]);
    expect(r.data.mail!.find((b) => b.address === "storagedump01@gmail.com")!.drive!.holds).toEqual(["phone photos 2019–2023", "wedding video"]);
  });

  it("takes a chat's set_drive and drops anything malformed", () => {
    const [c] = sanitizeChanges([{ op: "set_drive", mail: "x", drive: { name: "Overflow 03", category: "videos", state: "standby", usedGb: "4.5 GB", lastBackupAt: "2026-12-01", bogus: 1 } }]);
    expect(c).toEqual({ op: "set_drive", mail: "x", drive: { name: "Overflow 03", category: "videos", state: "standby", usedGb: 4.5, lastBackupAt: "2026-12-01" } });
    expect(sanitizeChanges([{ op: "set_drive", mail: "x", drive: { category: "nonsense", lastBackupAt: "last tuesday" } }])).toEqual([]);
    expect(sanitizeChanges([{ op: "restore_drive", mail: "x", drive: null }])).toEqual([]);
  });

  it("shows the owner a readable card before Save", () => {
    const d = desk();
    const [card] = describeChanges(d, [{ op: "set_drive", mail: id(d, "storagedump02@gmail.com"), drive: { name: "Overflow 02", state: "filling", lastBackupAt: "2026-12-20" } }]);
    expect(card.title).toContain("storagedump02@gmail.com");
    expect(card.detail).toContain("last backup 2026-12-20");
    expect(card.where).toBe("EMAIL DESK › STORAGE");
  });
});

describe("the storage view — what is full, what is next, when it was backed up", () => {
  it("lists storage emails in fill order with typed numbers when Google is not connected", () => {
    const s = storageDesk(named().mail!, [], null, TODAY);
    expect(s.rows.map((r) => r.drive.name)).toEqual(["Overflow 01 · Photos", "Overflow 02 · Videos"]);
    expect(s.rows[0]).toMatchObject({ pct: 100, numbers: "typed", lastBackup: "2025-08-02", lastBackupFrom: "typed" });
  });

  it("prefers Google's real numbers and the backup's own date when the account is connected", () => {
    const acct: DriveFacts = {
      email: "StorageDump02@gmail.com",
      quota: { limit: 15 * GB, usage: 9 * GB },
      lastSuccessAt: "2026-12-28T10:00:00Z",
      inventory: { truncated: false, files: [{ id: "f", name: "clip.mp4", path: "x", mime: "video/mp4" }] },
    };
    const s = storageDesk(named().mail!, [acct], "storagedump02@gmail.com", TODAY);
    const r = s.rows[1];
    expect(r).toMatchObject({ pct: 60, numbers: "google", lastBackupFrom: "backup", isTarget: true, files: 1 });
    expect(r.lastBackup).toBe("2026-12-28T10:00:00Z");
  });

  it("warns when a full drive is still the backup target", () => {
    const s = storageDesk(named().mail!, [], "storagedump01@gmail.com", TODAY);
    expect(s.issues.find((i) => i.issue.code === "S1")?.issue.level).toBe("risk");
  });

  it("names the drive to switch to when the filling one is nearly full", () => {
    let d = named();
    d = applyChanges(d, [
      { op: "add_mail", ref: "new:z", address: "storagedump03@gmail.com", purpose: "storage" },
    ] as Change[]).data;
    d = applyChanges(d, [
      { op: "set_drive", mail: id(d, "storagedump03@gmail.com"), drive: { name: "Overflow 03", state: "standby", order: 3 } },
      { op: "set_drive", mail: id(d, "storagedump02@gmail.com"), drive: { usedGb: 14.6, limitGb: 15, lastBackupAt: "2026-12-29" } },
    ]).data;
    const s2 = storageDesk(d.mail!, [], null, TODAY).issues.find((i) => i.issue.code === "S2")!;
    expect(s2.issue.text).toMatch(/Overflow 03 is next in line/);
  });

  it("flags a filling drive with an old backup, and a storage email nobody named", () => {
    let d = named();
    d = applyChanges(d, [{ op: "add_mail", address: "storagedump04@gmail.com", purpose: "storage" }]).data;
    const codes = storageDesk(d.mail!, [], null, TODAY).issues.map((i) => i.issue.code);
    expect(codes).toContain("S3"); // Overflow 02 is filling and has never recorded a backup
    expect(codes).toContain("S4"); // storagedump04 has no card
  });

  it("counts files that sit in two drives", () => {
    const a: DriveFacts = { email: "storagedump01@gmail.com", inventory: { truncated: false, files: [{ id: "1", name: "beach.jpg", path: "p", mime: "image/jpeg", md5: "m", size: 3 * GB }] } };
    const b: DriveFacts = { email: "storagedump02@gmail.com", inventory: { truncated: false, files: [{ id: "2", name: "beach (1).jpg", path: "p", mime: "image/jpeg", md5: "m", size: 3 * GB }] } };
    const s = storageDesk(named().mail!, [a, b], null, TODAY);
    expect(s.duplicates).toHaveLength(1);
    expect(s.wastedBytes).toBe(3 * GB);
    expect(s.rows.every((r) => r.dupes === 1)).toBe(true);
  });
});

describe("agents and the offline chat read the drives", () => {
  it("puts the drives and the one-file-one-drive rule in every brain's block", () => {
    const text = mailBlock(named().mail!);
    expect(text).toContain("STORAGE DRIVES");
    expect(text).toContain('"Overflow 02 · Videos"');
    expect(text).toMatch(/ONE FILE, ONE DRIVE/);
    expect(text).toMatch(/New files go ONLY to the drive marked FILLING/);
  });

  it("writes a Storage drives table into the AGENTS.md section", () => {
    const md = mailMarkdown(named().mail!);
    expect(md).toContain("## Storage drives");
    expect(md).toMatch(/\| 1 \| Overflow 01 · Photos \(Photos\) \| `storagedump01@gmail.com` \| phone photos 2019–2023 \| Full/);
  });

  it("answers 'which drive is full' with no PC and no key", () => {
    const r = mailOffline(named(), "which drive is full and when was the last backup?")!;
    expect(r.text).toMatch(/2 storage emails, in fill order/);
    expect(r.text).toMatch(/New backups go to Overflow 02 · Videos only/);
  });

  it("tells an empty desk how to add a storage email", () => {
    expect(mailOffline(emptyProfiles(), "show my google drives")!.text).toMatch(/No storage emails on the desk yet/);
  });

  it("leaves 'storage' alone on the early pass — it could be a storage unit in the record", () => {
    expect(mailOffline(named(), "where is my storage unit")).toBeNull();
    expect(mailOffline(named(), "where is my storage unit", { late: true })).not.toBeNull();
  });
});
