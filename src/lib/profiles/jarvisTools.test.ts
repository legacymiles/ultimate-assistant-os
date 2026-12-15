import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyChanges } from "./changes";
import { emptyProfiles, seedProfiles } from "./seed";
import { cleanRows, describeSave, findInProfiles, planSave, resolveProfile, storedRow, verifyRows } from "./jarvisTools";
import { billsFromProfiles } from "@/lib/bills/fromProfiles";
import type { ProfilesData } from "./types";

/** A real owner's world: My Profile, a business with a website under it. */
function world(): ProfilesData {
  const data = emptyProfiles();
  const add = (id: string, parent: string, name: string, label: string, extra: Partial<ProfilesData["nodes"][string]> = {}) => {
    data.nodes[id] = { id, name, kind: label === "You" ? "person" : "thing", label, sub: "", children: [], links: [], sections: [], media: [], ...extra };
    data.nodes[parent].children.push(id);
  };
  add("me", "root", "My Profile", "You");
  add("biz", "root", "Honey Suite Studios", "Business", { aliases: ["the studio"] });
  add("site", "biz", "bighomieai.com", "Website", { sub: "The Jarvis website" });
  data.nodes.biz.sections.push({ id: "s1", title: "Subscriptions", items: [{ id: "i1", k: "Shopify plan", v: "$39.00 - Monthly" }] });
  data.nodes.me.sections.push({ id: "s2", title: "Accounts", items: [{ id: "i2", k: "Bank PIN", v: "4821", secret: true }, { id: "i3", k: "SSN", v: "000-00-0000", noAi: true }] });
  data.examples = false;
  return data;
}

const SIMPLEFIN = {
  profile: "bighomieai.com",
  section: "Subscriptions",
  rows: [{ label: "SimpleFIN Bridge", value: "bank connections for the website", amount: 15, cadence: "annual", note: "beta-bridge.simplefin.org" }],
  missing: "renewal date",
  source: "https://beta-bridge.simplefin.org/my-account/billing",
};

describe("profiles_save planning", () => {
  it("files a subscription in the named profile's Subscriptions section", () => {
    const plan = planSave(world(), SIMPLEFIN);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.nodeId).toBe("site");
    expect(plan.section).toBe("Subscriptions");
    expect(plan.rows).toEqual([{ label: "SimpleFIN Bridge", v: "$15.00 · bank connections for the website", action: "add" }]);
  });

  it("writes the amount and the rhythm into the row so Bills can read it", () => {
    const data = world();
    const plan = planSave(data, SIMPLEFIN);
    if (!plan.ok) throw new Error(plan.error);
    const after = applyChanges(data, plan.changes).data;
    const bill = billsFromProfiles(after, { today: "2026-12-08" }).find((b) => b.name.includes("SimpleFIN"));
    expect(bill).toBeTruthy();
    expect(bill?.amount).toBe(15);
    expect(bill?.cadence).toBe("annual");
  });

  it("updates a row with the same label instead of adding a second copy", () => {
    const data = world();
    const plan = planSave(data, { profile: "the studio", section: "subscriptions", rows: [{ label: "Shopify Plan", value: "$42.00 monthly" }] });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.rows[0].action).toBe("update");
    const after = applyChanges(data, plan.changes).data;
    const items = after.nodes.biz.sections[0].items;
    expect(items).toHaveLength(1);
    expect(items[0].v).toBe("$42.00 monthly");
  });

  it("refuses to guess a profile, and names the ones that exist", () => {
    const plan = planSave(world(), { profile: "Grandma's bakery", section: "Details", rows: [{ label: "Hours", value: "9-5" }] });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.error).toContain("No profile matches");
    expect(plan.error).toContain("Honey Suite Studios");
  });

  it("creates the profile only when asked to", () => {
    const plan = planSave(world(), { profile: "Grandma's bakery", section: "Details", rows: [{ label: "Hours", value: "9-5" }], create_profile: true });
    expect(plan.ok && plan.createdProfile).toBe(true);
  });

  it("'my profile' means the owner, and makes one when the owner has none yet", () => {
    expect(resolveProfile(world(), "my profile")?.id).toBe("me");
    const plan = planSave(seedProfiles(), { profile: "my profile", section: "Subscriptions", rows: [{ label: "Netflix", value: "$15.49 monthly" }] });
    expect(plan.ok && plan.createdProfile).toBe(true);
  });

  it("keeps a secret row masked on the card", () => {
    const d = describeSave(world(), { profile: "me", section: "Accounts", rows: [{ label: "Card PIN", value: "1234", secret: true }] });
    expect(d.detail).not.toContain("1234");
  });

  it("puts what was NOT found and where the facts came from on the card", () => {
    const d = describeSave(world(), SIMPLEFIN);
    expect(d.summary).toContain("bighomieai.com");
    expect(d.detail).toContain("renewal date");
    expect(d.detail).toContain("simplefin.org");
  });

  it("does not double the dollar sign or the rhythm", () => {
    expect(storedRow({ label: "Gym", value: "$30 / month", amount: 30, cadence: "monthly" })).toEqual({ v: "$30 / month", money: 30 });
    expect(cleanRows([{ value: "no label" }, { label: "ok", value: "x" }])).toHaveLength(1);
  });
});

describe("verifyRows", () => {
  it("only calls a row saved when it is really in the store", () => {
    const data = world();
    expect(verifyRows(data, "biz", "Subscriptions", [{ label: "Shopify plan", v: "$39.00 - Monthly" }])[0].ok).toBe(true);
    expect(verifyRows(data, "biz", "Subscriptions", [{ label: "Shopify plan", v: "$1" }])[0].ok).toBe(false);
    expect(verifyRows(data, "site", "Subscriptions", [{ label: "SimpleFIN Bridge", v: "x" }])[0].ok).toBe(false);
  });
});

describe("profiles_find", () => {
  it("lists profiles and their sections with no query", () => {
    const out = findInProfiles(world(), "") as { profiles: { name: string; sections: string[] }[] };
    expect(out.profiles.map((p) => p.name)).toEqual(expect.arrayContaining(["My Profile", "Honey Suite Studios", "bighomieai.com"]));
  });

  it("masks secrets and never shows a private value", () => {
    const pin = JSON.stringify(findInProfiles(world(), "bank pin"));
    expect(pin).not.toContain("4821");
    const ssn = JSON.stringify(findInProfiles(world(), "ssn"));
    expect(ssn).not.toContain("000-00-0000");
  });
});

// ---------------------------------------------------------------------------
// The store half, end to end: the write, the read-back, the account check.
// localStorage and the account are faked; everything else is the real code.
// ---------------------------------------------------------------------------

const store = new Map<string, unknown>();
let remote: unknown = null;
let accountUp = true;

vi.mock("@/lib/sync/appState", () => ({
  loadLocal: (k: string, fallback: unknown) => (store.has(k) ? structuredClone(store.get(k)) : fallback),
  saveLocal: (k: string, v: unknown) => store.set(k, structuredClone(v)),
  stampLocal: () => undefined,
  reconcile: async () => undefined,
  pushRemote: async (_k: string, v: unknown) => {
    if (!accountUp) return false;
    remote = structuredClone(v);
    return true;
  },
  pullRemote: async () => (remote ? { data: structuredClone(remote), updatedAt: "now" } : null),
}));
vi.mock("./useProfiles", () => ({ STORE_KEY: "profiles:v1" }));

describe("runProfilesTool (store round trip)", () => {
  beforeEach(() => {
    store.clear();
    remote = null;
    accountUp = true;
    store.set("profiles:v1", world());
  });

  it("saves, reads back, and confirms the account copy", async () => {
    const { runProfilesTool } = await import("./jarvisTools");
    const out = await runProfilesTool("profiles_save", SIMPLEFIN);
    expect(out.verified).toBe(true);
    expect(out.synced_to_account).toBe(true);
    expect(String(out.where)).toContain("Subscriptions");
    const saved = store.get("profiles:v1") as ProfilesData;
    expect(saved.nodes.site.sections[0].items[0].k).toBe("SimpleFIN Bridge");
    // Undo is real: the log entry holds the inverse.
    expect(saved.log[0].undo.length).toBeGreaterThan(0);
  });

  it("says plainly when the account copy could not be confirmed", async () => {
    accountUp = false;
    const { runProfilesTool } = await import("./jarvisTools");
    const out = await runProfilesTool("profiles_save", SIMPLEFIN);
    expect(out.verified).toBe(true);
    expect(out.synced_to_account).toBe(false);
    expect(String(out.note)).toContain("could not be confirmed");
  });

  it("saving the same thing twice leaves one row", async () => {
    const { runProfilesTool } = await import("./jarvisTools");
    await runProfilesTool("profiles_save", SIMPLEFIN);
    await runProfilesTool("profiles_save", SIMPLEFIN);
    const saved = store.get("profiles:v1") as ProfilesData;
    expect(saved.nodes.site.sections[0].items).toHaveLength(1);
  });

  it("throws a usable error for a profile that does not exist", async () => {
    const { runProfilesTool } = await import("./jarvisTools");
    await expect(runProfilesTool("profiles_save", { ...SIMPLEFIN, profile: "nowhere at all" })).rejects.toThrow(/Profiles that exist/);
  });
});
