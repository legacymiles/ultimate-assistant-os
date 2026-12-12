// ---------------------------------------------------------------------------
// Where a fact is about to be written — the whole point of this app.
//
// The owner's ask (2026-12-11): "showing the user on this app where u will be
// saving information into the which profile, or folder it can be multiple and
// a combination of both."
//
// The capture pipeline already decides ONE home per fact: a `CapturedFact`
// carries a single `target`. That is right for a popup that interrupts you —
// one fact, one place, tick it and move on. It is wrong for an interview,
// because the true answer is often two places at once: a business address
// belongs to the business profile AND to the Work folder, and a child's
// school belongs to that person AND to the family folder.
//
// So this module sits on top of the fact and models the thing the owner
// actually sees: a Placement — one piece of information, and the list of homes
// it is heading into. A home is added or dropped with a click; at save time a
// placement with three homes expands back into three ordinary CapturedFacts
// and goes through the SAME `writeFacts` path as the capture popup. There is
// no second write path, and nothing here can write on its own.
//
// Everything in this file is pure. No React, no storage, no model.
// ---------------------------------------------------------------------------

import type { CapturedFact, CaptureTarget } from "../capture/types";
import type { FieldKind } from "../profile/types";
import type { RecordNames } from "../interview/coverage";

/** The folder roots the owner's record actually has (src/lib/profile/packs.ts). */
export const ROOTS = ["Me", "People", "Money", "Work", "Business", "Home", "Legal & Docs"] as const;

export type HomeKind = "profile" | "person" | "folder";

export interface Home {
  /** Stable within a placement, so React keys and toggles behave. */
  id: string;
  kind: HomeKind;
  /** Breadcrumb, deepest last. */
  path: string[];
  /** What the owner reads on the card, e.g. "Profiles › Honey Suite Studios". */
  label: string;
  /**
   * Why this home is offered, in plain words. A suggested home has to justify
   * itself or it is just clutter the owner has to audit.
   */
  why: string;
  /**
   * Ticked? The home the pipeline chose is on; a suggestion is off until the
   * owner turns it on. Nothing is ever written from a suggestion alone.
   */
  on: boolean;
  /** True for the home that came from the fact itself, not from a rule here. */
  primary: boolean;
}

export interface Placement {
  /**
   * The CARD's identity, stable for as long as the card is on screen.
   *
   * Deliberately not `factId`. A merge swaps in the newer fact, so `factId`
   * changes under a card that the owner sees as the same one - and React,
   * keyed on it, tore the card down and built a new one. Inside
   * <AnimatePresence> the old node stayed up while it animated out, so the
   * panel showed BOTH: five cards for three answers. The state was right the
   * whole time; only the keys lied.
   */
  cardId: string;
  factId: string;
  /** "Name" — the field. */
  label: string;
  /** "Joshua" — what would be written. */
  value: string;
  kind: FieldKind;
  /** The owner's own words that produced it. */
  quote: string;
  /** What is stored now, when this would replace something. */
  current?: string;
  homes: Home[];
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

function homeId(kind: HomeKind, path: string[]): string {
  return `${kind}:${path.map(slug).join("/")}`;
}

/** The label the owner reads. The prefix names the APP the thing lives in. */
export function homeLabel(kind: HomeKind, path: string[]): string {
  const where = kind === "person" ? "Profiles" : kind === "folder" ? "Folders" : "Your record";
  return `${where} › ${path.join(" › ")}`;
}

/** The one home the capture pipeline already picked, from the fact's target. */
export function primaryHome(target: CaptureTarget): Home {
  if (target.surface === "person") {
    const name = target.displayName.trim();
    // A fact can arrive before its subject is named — "they charge $40 a month"
    // said before the company's name. Writing that creates a profile with a
    // blank title that the owner then has to find and fix, so the home is
    // shown, explained, and left OFF: no name, nothing written.
    if (!name) {
      return {
        id: homeId("person", ["unnamed"]),
        kind: "person",
        path: ["someone you haven't named yet"],
        label: "Profiles › someone you haven't named yet",
        why: "Tell me whose this is and it has somewhere to go. Nothing is saved until then.",
        on: false,
        primary: true,
      };
    }
    const path = [name];
    return {
      id: homeId("person", path),
      kind: "person",
      path,
      label: homeLabel("person", path),
      why: target.profileId ? "Already on your Profiles board." : "A new profile, created when you save.",
      on: true,
      primary: true,
    };
  }
  if (target.surface === "folder") {
    return {
      id: homeId("folder", target.path),
      kind: "folder",
      path: target.path,
      label: homeLabel("folder", target.path),
      why: "A folder in your Dashboard.",
      on: true,
      primary: true,
    };
  }
  return {
    id: homeId("profile", target.path),
    kind: "profile",
    path: target.path,
    label: homeLabel("profile", target.path),
    why: "Your own record — the one AutoFill reads first.",
    on: true,
    primary: true,
  };
}

/**
 * The extra homes worth OFFERING for a fact, never writing to.
 *
 * Deliberately a short, readable table rather than anything clever. Each rule
 * has to earn its place by being a home the owner would otherwise have to go
 * and add by hand; a rule that fires on everything would turn every card into
 * a checklist and the feature into noise.
 */
interface Rule {
  id: string;
  /** Does this fact belong somewhere else as well? */
  when: (p: { label: string; value: string; kind: FieldKind; target: CaptureTarget }) => boolean;
  /** The folder it also belongs in. `name` is the subject's own name. */
  path: (name: string) => string[];
  why: string;
}

const money = /(account|renewal|price|cost|rate|salary|invoice|bank|card|subscription|per month|per year)/i;
const docs = /(licen[cs]e|passport|insurance|policy|registration|deed|title|certificate|tax|ein|llc|contract)/i;
const reach = /(address|phone|mobile|email|website|site|domain|handle)/i;
const vehicle = /(vehicle|car|truck|van|plate|vin|mileage|make|model)/i;

const RULES: Rule[] = [
  {
    id: "business-work",
    when: (p) => p.target.surface === "person" && p.target.kind === "business" && reach.test(p.label),
    path: (name) => ["Business", name],
    why: "How to reach the business — you'll want it in the Business folder too.",
  },
  {
    id: "person-people",
    when: (p) => p.target.surface === "person" && p.target.kind !== "business",
    path: (name) => ["People", name],
    why: "Keeps a page for this person alongside the profile.",
  },
  {
    id: "money",
    when: (p) => money.test(p.label) || money.test(p.value),
    path: () => ["Money"],
    why: "Anything with a cost or a renewal date belongs in Money as well.",
  },
  {
    id: "docs",
    when: (p) => docs.test(p.label) || docs.test(p.value),
    path: () => ["Legal & Docs"],
    why: "A document or registration — Legal & Docs is where you look for it later.",
  },
  {
    id: "vehicle",
    when: (p) => vehicle.test(p.label),
    path: () => ["Home", "Vehicles"],
    why: "Your vehicles live under Home.",
  },
];

/** The subject's own name, for a rule that files under it. */
function subjectName(target: CaptureTarget): string {
  if (target.surface === "person") return target.displayName.trim();
  return (target.path[target.path.length - 1] ?? "").trim();
}

/**
 * Every home a fact could go to: the one it already has, then the suggestions.
 *
 * A suggestion is dropped when it would duplicate the primary home, and when
 * the record already has that exact path there is no point offering to create
 * it — so the `why` says "already there" instead and it still has to be ticked.
 */
export function homesFor(fact: Pick<CapturedFact, "label" | "value" | "kind" | "target">, names?: RecordNames): Home[] {
  const primary = primaryHome(fact.target);
  const out: Home[] = [primary];
  const name = subjectName(fact.target);
  const known = new Set((names?.paths ?? []).map((p) => p.toLowerCase()));

  for (const rule of RULES) {
    if (!rule.when({ label: fact.label, value: fact.value, kind: fact.kind, target: fact.target })) continue;
    const path = rule.path(name).filter(Boolean);
    if (!path.length) continue;
    const id = homeId("folder", path);
    if (id === primary.id || out.some((h) => h.id === id)) continue;
    const exists = known.has(path.join(" › ").toLowerCase());
    out.push({
      id,
      kind: "folder",
      path,
      label: homeLabel("folder", path),
      why: exists ? `${rule.why} That folder already exists.` : rule.why,
      on: false,
      primary: false,
    });
  }
  return out;
}

/** One card per fact, with every home it could go to. */
export function placementsFor(facts: CapturedFact[], names?: RecordNames): Placement[] {
  return facts.map((f) => ({
    // Starts as the fact's id and then stays put, even when a merge swaps the
    // fact underneath it. See the comment on Placement.cardId.
    cardId: f.id,
    factId: f.id,
    label: f.label,
    value: f.value,
    kind: f.kind,
    quote: f.quote,
    ...(f.current ? { current: f.current } : {}),
    homes: homesFor(f, names),
  }));
}

/**
 * Turn a home on or off.
 *
 * The primary home can be turned off like any other — a fact the owner wants
 * only in a folder is a real answer, and refusing it would mean the card lies
 * about what it is going to do.
 */
export function toggleHome(p: Placement, homeId_: string): Placement {
  return { ...p, homes: p.homes.map((h) => (h.id === homeId_ ? { ...h, on: !h.on } : h)) };
}

/** Is anything going to be written for this card at all? */
export function isLive(p: Placement): boolean {
  return p.homes.some((h) => h.on);
}

/**
 * Expand a placement back into ordinary facts — one per ticked home.
 *
 * This is the join back onto the existing write path: `writeFacts` takes
 * CapturedFacts and nothing else, so a placement with three homes becomes
 * three facts and the save behaves exactly like three capture ticks. The ids
 * are suffixed per home so two homes of one fact cannot collide.
 */
export function factsFrom(p: Placement, original: CapturedFact): CapturedFact[] {
  return p.homes
    .filter((h) => h.on)
    .map((h, i) => {
      const target: CaptureTarget =
        h.kind === "person" && original.target.surface === "person"
          ? original.target
          : h.kind === "profile"
            ? { surface: "profile", path: h.path, pack: original.target.surface === "profile" ? original.target.pack : "" }
            : { surface: "folder", path: h.path };
      return { ...original, id: i === 0 ? original.id : `${original.id}~${h.id}`, target };
    });
}

/** Every fact a save would write, across every card. */
export function factsToWrite(placements: Placement[], byId: Map<string, CapturedFact>): CapturedFact[] {
  const out: CapturedFact[] = [];
  for (const p of placements) {
    const original = byId.get(p.factId);
    if (!original) continue;
    out.push(...factsFrom(p, original));
  }
  return out;
}

/** "Name → your record and the Business folder" — the card's one-line summary. */
export function placementLine(p: Placement): string {
  const on = p.homes.filter((h) => h.on);
  if (!on.length) return `${p.label} — not being saved`;
  const names = on.map((h) => h.path.join(" › "));
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${p.label} → ${list}`;
}

/** How many places this save touches, for the button. */
export function saveCount(placements: Placement[]): { facts: number; homes: number } {
  const live = placements.filter(isLive);
  return { facts: live.length, homes: live.reduce((n, p) => n + p.homes.filter((h) => h.on).length, 0) };
}

// ---------------------------------------------------------------------------
// Merging what a new turn proposes into what is already waiting.
//
// The model re-reads the WHOLE conversation every turn, so the second turn
// happily proposes the first turn's facts again, in whatever words it reaches
// for that time: "Name / josh" comes back as "Name / Josh", and "Pet / lucky"
// as "Cat / Lucky". Deduping on the generated factId cannot see that - the ids
// are fresh every time - so the panel filled up with the same answer twice and
// offered to write Lucky to Home > Pets twice. That is the owner's own "no
// duplicates" rule, broken in the one app whose entire job is filing.
//
// Two placements are the same ANSWER when they would write to a destination
// they share and either their label or their value matches once case and
// spacing are taken out. The newer one wins, because later phrasing is usually
// the better one ("Lucky" rather than "lucky") - but the owner's own ticks are
// carried across, so a home they switched on or off does not quietly flip back
// when the model mentions the fact again.
// ---------------------------------------------------------------------------

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Do these two proposals say the same thing about the same place? */
export function sameAnswer(a: Placement, b: Placement): boolean {
  const homes = new Set(a.homes.map((h) => h.id));
  if (!b.homes.some((h) => homes.has(h.id))) return false;
  return norm(a.label) === norm(b.label) || norm(a.value) === norm(b.value);
}

/** Add this turn's proposals to the ones already on screen, without repeats. */
export function mergePlacements(prev: Placement[], incoming: Placement[]): Placement[] {
  const out = [...prev];
  for (const inc of incoming) {
    const i = out.findIndex((p) => sameAnswer(p, inc));
    if (i === -1) {
      out.push(inc);
      continue;
    }
    const was = new Map(out[i].homes.map((h) => [h.id, h.on]));
    out[i] = {
      ...inc,
      // The card keeps its identity; only what it says is replaced.
      cardId: out[i].cardId,
      homes: inc.homes.map((h) => (was.has(h.id) ? { ...h, on: was.get(h.id)! } : h)),
    };
  }
  return out;
}
