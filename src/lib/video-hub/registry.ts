// ---------------------------------------------------------------------------
// The registry's rules. Pure, because these are the rules the owner is trusting
// when a menu says "Approved".
//
//   Experimental  nothing proven yet
//   Testing       a test is running, or one has been run and it isn't proven
//   Verified      the automatic checks pass AND a real clip was rendered with it
//   Approved      Verified, and the owner said yes after that proof
//   Disabled      the owner switched it off
//
// The status is worked out from the evidence every time; it is never stored.
// That is what stops an entry being "verified" because something wrote the
// word. A failed test newer than the approval takes the approval with it.
// ---------------------------------------------------------------------------

import { allItems, type HubItem, type System } from "./catalog";
import type { ImportedItem, ItemId, Recipe, RegEntry, RegistryDoc, RegStatus, RegTest } from "./types";

export const STATUS_NAME: Record<RegStatus, string> = {
  experimental: "Experimental",
  testing: "Testing",
  verified: "Verified",
  approved: "Approved",
  disabled: "Disabled",
};

const newest = (tests: RegTest[], kind: RegTest["kind"]): RegTest | undefined =>
  tests.filter((t) => t.kind === kind).sort((a, b) => b.at.localeCompare(a.at))[0];

/** A test "running" longer than this was abandoned with its tab. */
export const TEST_STALE_MS = 3 * 3_600_000;

export function isTesting(e: RegEntry | undefined, now = Date.now()): boolean {
  return Boolean(e?.testingSince && now - Date.parse(e.testingSince) < TEST_STALE_MS);
}

/** Checks pass, and the latest render test passed with a clip to show for it. */
export function isVerified(e: RegEntry): boolean {
  const checks = newest(e.tests, "checks");
  const render = newest(e.tests, "render");
  return Boolean(checks?.ok && render?.ok && render.videoId);
}

/** The approval was given after the proof it rests on, and nothing has failed since. */
function approvalStands(e: RegEntry): boolean {
  if (!e.approvedAt) return false;
  const at = e.approvedAt;
  const proof = e.tests.some((t) => t.kind === "render" && t.ok && t.videoId && t.at <= at);
  return proof && !e.tests.some((t) => !t.ok && t.at > at);
}

export function statusOf(e: RegEntry | undefined, now = Date.now()): RegStatus {
  if (!e) return "experimental";
  if (e.disabled) return "disabled";
  if (isVerified(e) && approvalStands(e)) return "approved";
  if (isTesting(e, now)) return "testing";
  if (isVerified(e)) return "verified";
  return e.tests.length ? "testing" : "experimental";
}

export function canApprove(e: RegEntry | undefined, now = Date.now()): { ok: boolean; why: string } {
  const s = statusOf(e, now);
  if (s === "approved") return { ok: false, why: "Already approved." };
  if (s === "disabled") return { ok: false, why: "Switch it back on first." };
  if (!e || !newest(e.tests, "checks")) return { ok: false, why: "Run its checks and a test render first." };
  if (!newest(e.tests, "checks")!.ok) return { ok: false, why: "Its checks don't pass yet." };
  if (!isVerified(e)) return { ok: false, why: "It needs a test render that worked." };
  if (isTesting(e, now)) return { ok: false, why: "A test is running." };
  return { ok: true, why: "" };
}

export type RegAction =
  | { type: "test"; id: ItemId; test: RegTest }
  | { type: "start"; id: ItemId; at: string }
  | { type: "stop"; id: ItemId }
  | { type: "approve"; id: ItemId; at: string }
  | { type: "unapprove"; id: ItemId }
  | { type: "disable"; id: ItemId; on: boolean }
  | { type: "note"; id: ItemId; note: string }
  | { type: "import"; item: ImportedItem }
  | { type: "forget"; id: ItemId };

/** Apply one action. Throws a plain-English Error when the rules refuse it. */
export function applyReg(doc: RegistryDoc, a: RegAction, now = Date.now()): RegistryDoc {
  if (a.type === "import") {
    if (!a.item.name.trim() || a.item.prompt.trim().length < 24) throw new Error("Give it a name and describe what the camera should see.");
    const clash = allItems(doc.imported).find((i) => i.system === a.item.system && i.name.trim().toLowerCase() === a.item.name.trim().toLowerCase());
    if (clash) throw new Error(`There is already a ${a.item.system} called "${clash.name}".`);
    if (allItems(doc.imported).some((i) => i.id === a.item.id)) throw new Error("There is already one with that name.");
    return { ...doc, imported: [a.item, ...doc.imported] };
  }
  if (a.type === "forget") {
    if (!doc.imported.some((i) => i.id === a.id)) throw new Error("Only imported entries can be removed. Disable this one instead.");
    const entries = { ...doc.entries };
    delete entries[a.id];
    return { entries, imported: doc.imported.filter((i) => i.id !== a.id) };
  }
  if (!allItems(doc.imported).some((i) => i.id === a.id)) throw new Error("That isn't in the registry.");
  const e: RegEntry = doc.entries[a.id] ?? { id: a.id, tests: [] };
  let next: RegEntry = e;
  if (a.type === "test") next = { ...e, testingSince: a.test.kind === "render" ? null : e.testingSince, tests: [a.test, ...e.tests].slice(0, 20) };
  if (a.type === "start") next = { ...e, testingSince: a.at };
  if (a.type === "stop") next = { ...e, testingSince: null };
  if (a.type === "approve") {
    const gate = canApprove(e, now);
    if (!gate.ok) throw new Error(gate.why);
    next = { ...e, approvedAt: a.at };
  }
  if (a.type === "unapprove") next = { ...e, approvedAt: null };
  if (a.type === "disable") next = { ...e, disabled: a.on || undefined };
  if (a.type === "note") next = { ...e, note: a.note.slice(0, 600) };
  return { ...doc, entries: { ...doc.entries, [a.id]: next } };
}

/** What the production menus may offer. */
export function approvedItems(doc: RegistryDoc, system?: System, now = Date.now()): HubItem[] {
  return allItems(doc.imported).filter((i) => (!system || i.system === system) && statusOf(doc.entries[i.id], now) === "approved");
}

export function countByStatus(doc: RegistryDoc, now = Date.now()): Record<RegStatus, number> {
  const out: Record<RegStatus, number> = { experimental: 0, testing: 0, verified: 0, approved: 0, disabled: 0 };
  for (const i of allItems(doc.imported)) out[statusOf(doc.entries[i.id], now)] += 1;
  return out;
}

// --- compatibility -------------------------------------------------------------

export interface Clash {
  level: "block" | "warn";
  text: string;
  ids: ItemId[];
}

/** Workflows whose own screen builds the picture, so the style rail never reaches the render. */
const ownScreen = (i: HubItem) => i.engine === "pc-code" || i.engine === "pc-swap";

/**
 * What goes wrong when these are picked together.
 *
 * From the real limits: one clip is 4–15 s, a one-shot skill owns one cut, a
 * join needs two shots, and the workflows with their own PC screen don't read
 * the style rail or the skills at all.
 */
export function clashes(recipe: Recipe, imported: ImportedItem[] = []): Clash[] {
  const pool = new Map(allItems(imported).map((i) => [i.id, i]));
  const wf = recipe.workflow ? pool.get(recipe.workflow) : undefined;
  const style = recipe.style ? pool.get(recipe.style) : undefined;
  const skills = recipe.skills.map((id) => pool.get(id)).filter((x): x is HubItem => Boolean(x));
  const out: Clash[] = [];
  if (wf && ownScreen(wf)) {
    if (style) out.push({ level: "block", text: `${wf.name} draws its own look on your PC, so the ${style.name} style won't reach it.`, ids: [wf.id, style.id] });
    if (skills.length) out.push({ level: "block", text: `${wf.name} opens its own screen and doesn't take video skills.`, ids: [wf.id, ...skills.map((s) => s.id)] });
  }
  const oneShots = skills.filter((s) => s.shape === "one-shot");
  if (oneShots.length > 1) {
    out.push({ level: "warn", text: `${oneShots.map((s) => s.name).join(" and ")} each need a shot of their own, so this becomes a multi-shot film.`, ids: oneShots.map((s) => s.id) });
  }
  const runs = skills.filter((s) => s.shape === "run");
  if (runs.length > 1) out.push({ level: "warn", text: `${runs.map((s) => s.name).join(" and ")} are both unbroken sequences; plan them as two stretches.`, ids: runs.map((s) => s.id) });
  const moves = skills.filter((s) => s.id.startsWith("mv:"));
  if (moves.length > 2) out.push({ level: "warn", text: "More than two camera moves in one clip usually blur into a push-in.", ids: moves.map((s) => s.id) });
  const joins = skills.filter((s) => s.shape === "join");
  if (joins.length && !wf) out.push({ level: "warn", text: `${joins.map((s) => s.name).join(", ")} needs two shots to sit between.`, ids: joins.map((s) => s.id) });
  const lens = skills.filter((s) => s.id === "fx:film-grain" || s.id === "fx:anamorphic-flare");
  if (style && lens.length && style.group !== "Live action" && style.group !== "Film movement") {
    out.push({ level: "warn", text: `Lens and film finishes rarely read on ${style.name}.`, ids: [style.id, ...lens.map((s) => s.id)] });
  }
  return out;
}

export interface Compat {
  models: string[];
  tools: string[];
  works: HubItem[];
  avoid: { item: HubItem; why: string }[];
}

/** What one entry works with, from the same rules. */
export function compatOf(item: HubItem, imported: ImportedItem[] = []): Compat {
  const others = allItems(imported).filter((o) => o.id !== item.id && (o.system !== item.system || item.system === "skill"));
  const works: HubItem[] = [];
  const avoid: { item: HubItem; why: string }[] = [];
  for (const o of others) {
    const r: Recipe = { skills: [] };
    for (const x of [item, o]) {
      if (x.system === "workflow") r.workflow = x.id;
      else if (x.system === "style") r.style = x.id;
      else r.skills.push(x.id);
    }
    const c = clashes(r, imported).find((k) => k.ids.includes(item.id) && k.ids.includes(o.id));
    if (c) avoid.push({ item: o, why: c.text });
    else works.push(o);
  }
  const h3 = ["MiniMax H3 (your PC, free)", "MiniMax H3 (RunPod, paid)"];
  const models = item.engine === "pc-swap" ? ["Viggle + MiniMax H3 (your PC)"] : item.engine === "pc-code" ? ["Rendered in code (your PC)"] : h3;
  const tools = ownScreen(item) ? ["In Queue, then Claude Code"] : item.shape === "run" || item.shape === "join" ? ["Shot plan"] : ["Single clip", "Shot plan"];
  return { models, tools, works, avoid };
}

/** Pairings a director would reach for first. Only ever re-orders what is approved and compatible. */
const AFFINITY: Record<string, string[]> = {
  "wf:short-drama": ["wf:micro-expressions", "mv:slow-zoom-in", "mv:rack-focus", "fx:rain-storm"],
  "wf:sitcom-scene": ["mv:static", "mv:crash-zoom", "mv:whip-pan"],
  "wf:film-trailer": ["fx:light-flash", "mv:crane-up", "fx:embers", "wf:bullet-time"],
  "wf:music-video": ["mv:orbit-360", "fx:whip-transition", "fx:speed-ramp"],
  "wf:ugc-ad": ["mv:handheld", "mv:static"],
  "wf:action-sequence": ["wf:crisis-evasion", "wf:fight-choreography", "fx:drone-chase", "fx:debris-burst", "wf:bullet-time"],
  "wf:scary-story": ["fx:ground-fog", "mv:slow-zoom-in", "mv:dutch-angle"],
  "wf:outfit-try-on": ["fx:body-wipe", "fx:match-cut"],
};

export function recommend(recipe: Recipe, doc: RegistryDoc, limit = 4, now = Date.now()): HubItem[] {
  const have = new Set([recipe.workflow, recipe.style, ...recipe.skills].filter((x): x is string => Boolean(x)));
  const liked = recipe.workflow ? (AFFINITY[recipe.workflow] ?? []) : [];
  return approvedItems(doc, "skill", now)
    .filter((i) => !have.has(i.id))
    .filter((i) => !clashes({ ...recipe, skills: [...recipe.skills, i.id] }, doc.imported).some((c) => c.ids.includes(i.id)))
    .sort((a, b) => Number(liked.includes(b.id)) - Number(liked.includes(a.id)))
    .slice(0, limit);
}

/** Drop anything that isn't a real entry of the right system. Used on every recipe a model writes. */
export function cleanRecipe(raw: unknown, imported: ImportedItem[] = [], allowed?: Set<ItemId>): Recipe {
  const o = (raw ?? {}) as Record<string, unknown>;
  const pool = new Map(allItems(imported).map((i) => [i.id, i]));
  const take = (v: unknown, system: System): ItemId | undefined => {
    if (typeof v !== "string") return undefined;
    const hit = pool.get(v.trim());
    return hit && hit.system === system && (!allowed || allowed.has(hit.id)) ? hit.id : undefined;
  };
  const skills = (Array.isArray(o.skills) ? o.skills : []).map((s) => take(s, "skill")).filter((x): x is ItemId => Boolean(x));
  const workflow = take(o.workflow, "workflow");
  const style = take(o.style, "style");
  return { ...(workflow ? { workflow } : {}), ...(style ? { style } : {}), skills: [...new Set(skills)].slice(0, 6) };
}
