import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { Conflict, MemoryDb } from "./db";

it("knows a taken value even when another copy of this file raised it", async () => {
  const db = new MemoryDb();
  await db.insert("bp_contacts", { tenant_id: "t", e164: "+19375550110" });
  const e = await db.insert("bp_contacts", { tenant_id: "t", e164: "+19375550110" }).catch((x) => x);
  expect(e instanceof Conflict).toBe(true);
  expect(Object.assign(new Error("x"), { name: "BpConflict" }) instanceof Conflict).toBe(true);
  expect(new Error("x") instanceof Conflict).toBe(false);
});
