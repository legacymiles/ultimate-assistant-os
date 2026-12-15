// ---------------------------------------------------------------------------
// Profiles, as the Jarvis agent drives them: profiles_find and profiles_save.
//
// "Save this subscription into my profile" used to have nowhere to go. The
// agent had Folders, the Life Record, Bills — and no tool that could write a
// row into Profiles, so the best it could do was offer a note in Folders and
// ask the owner to type the details. This file is that missing tool.
//
// Three rules run through it:
//
//   1. NEVER A SECOND COPY. A row whose label already exists in the section is
//      updated in place, the same rule Bills follows.
//   2. NEVER A GUESS. A profile the words do not match is an error that names
//      the profiles that DO exist, so the model can pick one or ask — not a
//      row filed somewhere plausible.
//   3. SAVED MEANS READ BACK. The store is re-read after the write and each row
//      is checked there, and the account copy is checked separately. The tool
//      says which of those held; the agent is told never to claim more.
//
// The pure half (planSave, findInProfiles, verifyRows) is tested without a
// browser. The store half (runProfilesTool) is the only part that touches
// localStorage and the account.
// ---------------------------------------------------------------------------

import { applyChanges, newId } from "./changes";
import { ROOT, seedProfiles } from "./seed";
import { canon, hueOf, live, pathTo, resolveNode, search, whereLabel } from "./tree";
import type { Change, Item, LogEntry, ProfileNode, ProfilesData } from "./types";

type Args = Record<string, unknown>;

const s = (a: Args, k: string): string => (typeof a[k] === "string" ? (a[k] as string).trim() : "");

export interface SaveRow {
  label: string;
  value: string;
  amount?: number;
  cadence?: string;
  date?: string;
  note?: string;
  secret?: boolean;
}

/** Words for a cadence that the Bills reader (bills/fromProfiles) understands. */
const CADENCE_WORD: Record<string, string> = {
  weekly: "weekly",
  fortnightly: "every 2 weeks",
  biweekly: "every 2 weeks",
  monthly: "monthly",
  quarterly: "quarterly",
  annual: "yearly",
  annually: "yearly",
  yearly: "yearly",
  year: "yearly",
};

const CADENCE_SEEN = /week|fortnight|month|quarter|annual|year|\/\s*(?:mo|wk|yr)\b/i;

function cadenceWord(raw: string | undefined): string {
  const v = (raw ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (!v) return "";
  if (CADENCE_WORD[v]) return CADENCE_WORD[v];
  for (const [k, w] of Object.entries(CADENCE_WORD)) if (v.includes(k)) return w;
  return "";
}

/** The rows as the model sent them, cleaned. Anything without a label is dropped. */
export function cleanRows(raw: unknown): SaveRow[] {
  if (!Array.isArray(raw)) return [];
  const out: SaveRow[] = [];
  for (const r of raw.slice(0, 24)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Args;
    const label = s(o, "label") || s(o, "k");
    const value = s(o, "value") || s(o, "v");
    if (!label) continue;
    const amount = typeof o.amount === "number" ? o.amount : Number(o.amount);
    const date = s(o, "date");
    out.push({
      label: label.slice(0, 120),
      value: value.slice(0, 600),
      ...(Number.isFinite(amount) && amount > 0 ? { amount: Math.round(amount * 100) / 100 } : {}),
      ...(s(o, "cadence") ? { cadence: s(o, "cadence") } : {}),
      ...(/^\d{4}-\d{2}-\d{2}$/.test(date) ? { date } : {}),
      ...(s(o, "note") ? { note: s(o, "note").slice(0, 200) } : {}),
      ...(o.secret === true ? { secret: true } : {}),
    });
  }
  return out;
}

/**
 * The row's value and second line as they will be stored.
 *
 * Bills reads amount and rhythm off the words, so a subscription saved with an
 * amount and a cadence must SAY them: "$15.00" in the value and "yearly" in the
 * row somewhere. Added only when missing, never doubled.
 */
export function storedRow(r: SaveRow): { v: string; meta?: string; money?: number; date?: string } {
  let v = r.value;
  if (r.amount !== undefined && !/\$\s*\d/.test(v)) v = `$${r.amount.toFixed(2)}${v ? ` · ${v}` : ""}`;
  if (!v) v = "—";
  const word = cadenceWord(r.cadence);
  const parts = [r.note ?? ""];
  if (word && !CADENCE_SEEN.test(`${r.label} ${v} ${r.note ?? ""}`)) parts.push(word);
  const meta = parts.filter(Boolean).join(" · ");
  return {
    v,
    ...(meta ? { meta } : {}),
    ...(r.amount !== undefined ? { money: r.amount } : {}),
    ...(r.date ? { date: r.date } : {}),
  };
}

const ME_WORDS = /^(?:me|my(?:self)?|my ?profile|mine|the owner|owner|you|my own profile|my personal profile)$/i;

/** True when the model named the owner rather than another person ("my profile", "me"). */
export function isOwnerWord(profile: unknown): boolean {
  return ME_WORDS.test(String(profile ?? "").trim());
}

function visible(n: ProfileNode | undefined): n is ProfileNode {
  return Boolean(n) && !n!.archived && !n!.hidden && n!.id !== ROOT;
}

/** The owner's own profile, when it is real (not the seeded example). */
function meNode(data: ProfilesData): ProfileNode | null {
  const me = data.nodes.me;
  if (visible(me) && !me.example) return me;
  const named = Object.values(data.nodes).find((n) => visible(n) && !n.example && n.label === "You");
  return named ?? null;
}

/** Top-level and second-level profiles, by path, for an error the model can act on. */
export function profileNames(data: ProfilesData, limit = 40): string[] {
  return Object.values(data.nodes)
    .filter((n) => visible(n) && pathTo(data, n.id).length <= 3)
    .map((n) => pathTo(data, n.id).slice(1).map((id) => data.nodes[id]?.name ?? "").join(" › ") + (n.example ? " (example)" : ""))
    .sort()
    .slice(0, limit);
}

/** Find the profile the words mean. Exact name first, then the Profiles app's own resolver. */
export function resolveProfile(data: ProfilesData, phrase: string): ProfileNode | null {
  const p = phrase.trim().replace(/[’']s\b/g, "").trim();
  if (!p) return null;
  if (ME_WORDS.test(p)) return meNode(data);
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const want = norm(p);
  const nodes = Object.values(data.nodes).filter(visible);
  const exact =
    nodes.find((n) => norm(n.name) === want) ??
    nodes.find((n) => (n.aliases ?? []).some((a) => norm(a) === want)) ??
    nodes.find((n) => want.length >= 4 && norm(n.sub).includes(want));
  if (exact) return exact;
  return resolveNode(data, p);
}

export type SavePlan =
  | {
      ok: true;
      /** Undefined when the profile is created by this plan. */
      nodeId?: string;
      profileName: string;
      section: string;
      changes: Change[];
      rows: { label: string; v: string; action: "add" | "update" }[];
      createdProfile: boolean;
    }
  | { ok: false; error: string };

/**
 * Work out exactly what profiles_save would change, without changing it.
 *
 * Used twice: for the confirm card the owner reads, and for the write itself,
 * so what they agreed to is what happens.
 */
export function planSave(data: ProfilesData, args: Args): SavePlan {
  const rows = cleanRows(args.rows);
  if (!rows.length) return { ok: false, error: "Nothing to save — every row needs a label." };
  const section = (s(args, "section") || "Details").slice(0, 60);
  const phrase = s(args, "profile");
  let node = resolveProfile(data, phrase || "my profile");
  const changes: Change[] = [];
  let createdProfile = false;
  let target = node?.id ?? "";

  if (!node) {
    const isMe = !phrase || ME_WORDS.test(phrase.trim());
    if (isMe || args.create_profile === true) {
      createdProfile = true;
      target = "new:profile";
      changes.push({
        op: "add_node",
        ref: target,
        parent: ROOT,
        name: isMe ? "My Profile" : phrase.slice(0, 60),
        kind: isMe ? "person" : "thing",
        label: isMe ? "You" : "Profile",
        sub: "",
        icon: isMe ? "user" : "folder",
      });
    } else {
      const names = profileNames(data);
      return {
        ok: false,
        error: `No profile matches "${phrase}". Profiles that exist: ${names.join("; ") || "none yet"}. Call again with one of those names, or with create_profile: true if the owner asked for a new one.`,
      };
    }
  }

  const sec = node?.sections.find((x) => x.title.toLowerCase() === section.toLowerCase());
  const planned: { label: string; v: string; action: "add" | "update" }[] = [];
  for (const r of rows) {
    const stored = storedRow(r);
    const key = r.label.toLowerCase().split(/\s+/).map(canon).join(" ");
    const existing = sec?.items.find((i) => i.k.toLowerCase().split(/\s+/).map(canon).join(" ") === key);
    if (existing) {
      changes.push({ op: "set_item", item: existing.id, v: stored.v, date: stored.date, money: stored.money, meta: stored.meta ?? "" });
      planned.push({ label: r.label, v: stored.v, action: "update" });
    } else {
      changes.push({
        op: "add_item",
        node: target,
        section,
        k: r.label,
        v: stored.v,
        ...(r.secret ? { secret: true } : {}),
        ...(stored.date ? { date: stored.date } : {}),
        ...(stored.money !== undefined ? { money: stored.money } : {}),
        ...(stored.meta ? { meta: stored.meta } : {}),
      });
      planned.push({ label: r.label, v: r.secret ? "••••" : stored.v, action: "add" });
    }
  }
  node = node ?? null;
  return {
    ok: true,
    ...(node ? { nodeId: node.id } : {}),
    profileName: node?.name ?? (changes[0] as { name: string }).name,
    section,
    changes,
    rows: planned,
    createdProfile,
  };
}

/** The lines a confirm card shows: where, then each row. */
export function describeSave(data: ProfilesData, args: Args): { summary: string; detail: string } {
  const plan = planSave(data, args);
  if (!plan.ok) return { summary: `Save to Profiles: ${s(args, "profile") || "your profile"}.`, detail: plan.error };
  const where = plan.nodeId ? whereLabel(data, plan.nodeId, false) : plan.profileName;
  const lines = plan.rows.map((r) => `${r.action === "update" ? "Update" : "Add"} · ${r.label}: ${r.v}`);
  const missing = s(args, "missing");
  const source = s(args, "source");
  return {
    summary: `Save ${plan.rows.length} row${plan.rows.length === 1 ? "" : "s"} to ${where} › ${plan.section}${plan.createdProfile ? " (new profile)" : ""}.`,
    detail: [...lines, missing ? `Not found, left blank: ${missing}` : "", source ? `From: ${source}` : ""].filter(Boolean).join("\n"),
  };
}

/** Which rows are really in the store, by label and value. */
export function verifyRows(data: ProfilesData, nodeId: string, section: string, rows: { label: string; v: string }[]): { label: string; ok: boolean }[] {
  const node = data.nodes[nodeId];
  const sec = node?.sections.find((x) => x.title.toLowerCase() === section.toLowerCase());
  return rows.map((r) => ({
    label: r.label,
    ok: Boolean(sec?.items.some((i) => i.k === r.label && (r.v === "••••" || i.v === r.v))),
  }));
}

/** profiles_find, pure. */
export function findInProfiles(data: ProfilesData, query: string): Record<string, unknown> {
  const mask = (i: Item) => (i.noAi ? null : i.secret ? "•••• (hidden)" : i.v);
  if (!query.trim()) {
    const nodes = Object.values(data.nodes).filter(visible).filter((n) => pathTo(data, n.id).length <= 3);
    return {
      profiles: nodes.slice(0, 40).map((n) => ({
        name: n.name,
        path: pathTo(data, n.id).slice(1).map((id) => data.nodes[id]?.name ?? "").join(" › "),
        kind: n.label,
        ...(n.sub ? { about: n.sub } : {}),
        sections: n.sections.map((x) => `${x.title} (${x.items.length})`),
        ...(n.example ? { example: true } : {}),
      })),
      examples: data.examples ? "Some profiles are the seeded examples, not the owner's own." : undefined,
    };
  }
  const hits = search(data, query).slice(0, 15);
  return {
    matches: hits.map((h) =>
      h.type === "item"
        ? { profile: whereLabel(data, h.node.id, false), section: h.section.title, label: h.item.k, value: mask(h.item) ?? "(private — never shown to AI)", ...(h.item.meta ? { note: h.item.meta } : {}) }
        : h.type === "node"
          ? { profile: whereLabel(data, h.node.id, false), sections: h.node.sections.map((x) => x.title) }
          : { profile: whereLabel(data, h.node.id, false), remembered: `${h.note.k}: ${h.note.v}` },
    ),
    ...(hits.length ? {} : { none: `Nothing in Profiles matches "${query}".`, profiles: profileNames(data) }),
  };
}

// --- the store half ---------------------------------------------------------

/** The Profiles blob, settled against the account first so a stale device never writes over newer data. */
async function readSettled(): Promise<ProfilesData> {
  const { loadLocal, reconcile } = await import("@/lib/sync/appState");
  const { STORE_KEY } = await import("./useProfiles");
  await reconcile(STORE_KEY).catch(() => undefined);
  const got = loadLocal<ProfilesData | null>(STORE_KEY, null);
  return got && got.version === 1 && got.nodes?.root ? got : seedProfiles();
}

export async function runProfilesTool(name: string, args: Args): Promise<Record<string, unknown>> {
  const data = await readSettled();

  if (name === "profiles_find") return findInProfiles(data, s(args, "query"));

  if (name !== "profiles_save") throw new Error(`Unknown Profiles action ${name}.`);

  const plan = planSave(data, args);
  if (!plan.ok) throw new Error(plan.error);

  const applied = applyChanges(data, plan.changes);
  if (applied.skipped.length && !applied.done.length) throw new Error(applied.skipped.join(" "));
  const nodeId = plan.nodeId ?? applied.created["new:profile"] ?? "";
  const entry: LogEntry = {
    id: newId("log"),
    at: Date.now(),
    text: `Jarvis: ${applied.done.join(" · ")}`,
    where: applied.data.nodes[nodeId] ? whereLabel(applied.data, nodeId) : "",
    hue: applied.data.nodes[nodeId] ? hueOf(applied.data, nodeId) : 208,
    undo: applied.undo,
  };
  const next: ProfilesData = { ...applied.data, log: [entry, ...applied.data.log].slice(0, 80) };

  const { loadLocal, saveLocal, stampLocal, pushRemote, pullRemote } = await import("@/lib/sync/appState");
  const { STORE_KEY } = await import("./useProfiles");
  saveLocal(STORE_KEY, next);
  stampLocal(STORE_KEY);
  // An open Profiles page reloads instead of saving its older copy over this.
  if (typeof window !== "undefined") window.dispatchEvent(new Event("profiles:external-change"));

  // Read it back — locally, then from the account — and report each honestly.
  const local = loadLocal<ProfilesData | null>(STORE_KEY, null);
  const here = local ? verifyRows(local, nodeId, plan.section, plan.rows) : plan.rows.map((r) => ({ label: r.label, ok: false }));
  const pushed = await pushRemote(STORE_KEY, next);
  const remote = pushed ? await pullRemote<ProfilesData>(STORE_KEY) : null;
  const inAccount = remote?.data ? verifyRows(remote.data, nodeId, plan.section, plan.rows).every((r) => r.ok) : false;
  const verified = here.every((r) => r.ok);

  const where = live(next, nodeId) ? whereLabel(next, nodeId, false) : plan.profileName;
  return {
    saved: plan.rows.map((r) => `${r.action === "update" ? "updated" : "added"} ${r.label}: ${r.v}`),
    where: `${where} › ${plan.section}`,
    verified,
    synced_to_account: inAccount,
    ...(verified ? {} : { not_found_after_save: here.filter((r) => !r.ok).map((r) => r.label) }),
    ...(s(args, "missing") ? { still_missing: s(args, "missing") } : {}),
    note: verified
      ? `Read back from Profiles and confirmed${inAccount ? ", and in their account" : " on this device (the account copy could not be confirmed — say so)"}.${applied.skipped.length ? ` Skipped: ${applied.skipped.join(" ")}` : ""} Rows with an amount and a schedule also show on the Bills tab. Undo is in Profiles › Changed today.`
      : "The write did NOT read back. Tell the owner it was not saved; do not say it was.",
  };
}
