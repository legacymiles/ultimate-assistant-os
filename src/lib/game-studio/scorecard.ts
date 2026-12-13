// ---------------------------------------------------------------------------
// The 100-point game scorecard — the owner's release bar for every game Game
// Studio, Jarvis or Claude Code makes (owner, 2026-12-12).
//
// It is genre-shaped, never theme-shaped: nothing here knows about angels,
// industrial maps or any colour. A genre profile says which categories weigh
// what and which CRITICAL tests must pass on their own.
//
// Three rules make a high average unable to hide a broken game:
//   1. Every critical test must pass, each on its own evidence.
//   2. No category may sit under CATEGORY_FLOOR of its points.
//   3. A score with no evidence counts as zero.
// Release-ready = total >= RELEASE_BAR and all three hold.
// ---------------------------------------------------------------------------

import type { PlaytestRun } from "./types";

export type GenreId = "shooter";

export type CategoryId =
  | "gameplay"
  | "characters"
  | "environment"
  | "graphics"
  | "audio"
  | "ui"
  | "multiplayer"
  | "performance";

export interface Category {
  id: CategoryId;
  label: string;
  /** Points out of 100. */
  max: number;
  /** The universal criteria this category is judged on. */
  criteria: string[];
  /** What full marks looks like, in plain words — the judge scores against this. */
  fullMarks: string;
}

export type TestHow = "playtest" | "derived" | "unit" | "two-clients" | "look";

export interface CriticalTest {
  id: string;
  label: string;
  category: CategoryId;
  how: TestHow;
  /** Playtest check ids; any one passing satisfies the test. */
  checks?: string[];
  /** Only for games with more than one human. */
  multiplayerOnly?: boolean;
}

export type TestStatus = "pass" | "fail" | "not-run";

export interface Scorecard {
  id: string;
  at: string;
  genre: GenreId;
  /** Who scored: "claude-code", a vision model id, "owner". */
  judge: string;
  /** The playtest run it was scored from, when there was one. */
  runId?: string;
  multiplayer: boolean;
  categories: { id: CategoryId; score: number; evidence: string; problems: string[] }[];
  tests: { id: string; status: TestStatus; evidence: string }[];
}

export const RELEASE_BAR = 90;
export const CATEGORY_FLOOR = 0.6;
/** Frame-rate floor a shooter must hold in the playtest, on the owner's laptop. */
export const FPS_FLOOR = { avg: 50, p5: 30 };

const SHOOTER_CATEGORIES: Category[] = [
  {
    id: "gameplay",
    label: "Gameplay and controls",
    max: 15,
    criteria: ["Gameplay completeness", "Controls", "Shooting responsiveness", "Weapon handling", "Hit detection"],
    fullMarks:
      "Every mode starts, plays and ends. Move, look, turn around, sprint, crouch, jump, vault and reload all answer within a frame. Weapons differ in recoil, spread and range; switching works; headshots count; what you see hit is what hit.",
  },
  {
    id: "characters",
    label: "Characters and animation",
    max: 15,
    criteria: ["Character quality", "Animation quality"],
    fullMarks:
      "Characters match the concept art in silhouette and detail, read at 40 m, hold their weapon in both hands, keep their feet on the ground, and have their own idle, walk, run, sprint, shoot, reload, hit and death moves blended without foot sliding.",
  },
  {
    id: "environment",
    label: "Environment and level design",
    max: 15,
    criteria: ["Level design", "Environment quality", "Tactical cover and navigation"],
    fullMarks:
      "Several floors, indoors and outdoors, with waist-high and full-height cover, choke points, flanking routes and sniper spots. Nothing you can walk through, nothing you get stuck in, every object has a purpose.",
  },
  {
    id: "graphics",
    label: "Graphics and presentation",
    max: 10,
    criteria: ["Menus and presentation", "Polish"],
    fullMarks:
      "Real materials, lighting, shadows and fog in one art direction. Menu, lobby, match intro and match end are all real screens a player uses.",
  },
  {
    id: "audio",
    label: "Audio and effects",
    max: 10,
    criteria: ["Audio quality", "Combat feedback"],
    fullMarks:
      "Distinct sound per weapon, reload, impact and footstep, placed in 3D. Muzzle flash, tracers, impacts and hit markers that read without hiding the target.",
  },
  {
    id: "ui",
    label: "UI and UX",
    max: 10,
    criteria: ["UI and HUD"],
    fullMarks:
      "A HUD you read at a glance — health, ammo, objective, score, minimap or pings — nothing hidden, nothing overlapping, works on a phone.",
  },
  {
    id: "multiplayer",
    label: "Multiplayer and networking",
    max: 15,
    criteria: ["Multiplayer functionality", "Team communication"],
    fullMarks:
      "One authority decides every hit. Movement, shots, health and eliminations agree on every screen. Join, leave and rejoin work. Team chat and pings work; voice is shown only when it is really connected.",
  },
  {
    id: "performance",
    label: "Performance and stability",
    max: 10,
    criteria: ["Performance", "Stability", "Testing"],
    fullMarks: `Holds ${FPS_FLOOR.avg} fps average and ${FPS_FLOOR.p5} at the 5th percentile with a full lobby, no console errors, no missing assets, automated tests for the sim.`,
  },
];

const SHOOTER_TESTS: CriticalTest[] = [
  { id: "launch", label: "Launches into a match", category: "performance", how: "playtest", checks: ["launched"] },
  { id: "move", label: "Player moves", category: "gameplay", how: "playtest", checks: ["moved"] },
  { id: "turn", label: "Camera turns all the way round", category: "gameplay", how: "playtest", checks: ["turned"] },
  { id: "jump", label: "Jumps and lands", category: "gameplay", how: "playtest", checks: ["jumped"] },
  { id: "fire", label: "Weapon fires", category: "gameplay", how: "playtest", checks: ["fired"] },
  { id: "reload", label: "Reload empties and refills", category: "gameplay", how: "playtest", checks: ["reloaded"] },
  { id: "damage", label: "Hits do damage", category: "gameplay", how: "playtest", checks: ["bots-damage", "you-hit"] },
  { id: "elimination", label: "Eliminations register", category: "gameplay", how: "playtest", checks: ["killfeed"] },
  { id: "rigged", label: "Every character rigged and animated", category: "characters", how: "playtest", checks: ["rigs"] },
  { id: "assets", label: "No missing assets", category: "performance", how: "playtest", checks: ["assets"] },
  { id: "no-walk-through", label: "Nobody walks through walls", category: "environment", how: "unit" },
  { id: "fps", label: `Holds ${FPS_FLOOR.avg} fps (p5 ${FPS_FLOOR.p5})`, category: "performance", how: "derived" },
  { id: "no-errors", label: "No console errors", category: "performance", how: "derived" },
  { id: "match-ends", label: "A match ends with a result", category: "gameplay", how: "playtest", checks: ["round-ended", "match-ended"] },
  { id: "no-stand-ins", label: "No placeholder final assets", category: "characters", how: "look" },
  { id: "sync", label: "Two clients agree on movement, hits and eliminations", category: "multiplayer", how: "two-clients", multiplayerOnly: true },
  { id: "no-fake-voice", label: "Nothing shown that is not wired (voice, rooms)", category: "multiplayer", how: "look" },
];

export const GENRES: Record<GenreId, { label: string; categories: Category[]; tests: CriticalTest[] }> = {
  shooter: { label: "Shooter", categories: SHOOTER_CATEGORIES, tests: SHOOTER_TESTS },
};

export function testsFor(genre: GenreId, multiplayer: boolean): CriticalTest[] {
  return GENRES[genre].tests.filter((t) => multiplayer || !t.multiplayerOnly);
}

/**
 * Fill every test a playtest run can prove. Tests the run cannot speak to stay
 * "not-run" — a gap is never filled with a guess.
 */
export function testsFromRun(genre: GenreId, multiplayer: boolean, run: PlaytestRun | undefined): Scorecard["tests"] {
  return testsFor(genre, multiplayer).map((t) => {
    if (!run) return { id: t.id, status: "not-run" as const, evidence: "no playtest yet" };
    if (t.id === "fps") {
      if (!run.fps) return { id: t.id, status: "not-run" as const, evidence: "run has no fps sample" };
      const ok = run.fps.avg >= FPS_FLOOR.avg && run.fps.p5 >= FPS_FLOOR.p5;
      return { id: t.id, status: ok ? "pass" : "fail", evidence: `avg ${run.fps.avg}, p5 ${run.fps.p5}` };
    }
    if (t.id === "no-errors") {
      const n = run.consoleErrors.length;
      return { id: t.id, status: n === 0 ? "pass" : "fail", evidence: n === 0 ? "0 console errors" : `${n}: ${run.consoleErrors[0]}` };
    }
    if (t.how !== "playtest" || !t.checks) return { id: t.id, status: "not-run" as const, evidence: `needs a ${t.how} check` };
    const found = run.checks.filter((c) => t.checks!.includes(c.id));
    if (!found.length) return { id: t.id, status: "not-run" as const, evidence: `run did not check ${t.checks.join(" / ")}` };
    const hit = found.find((c) => c.pass);
    return hit
      ? { id: t.id, status: "pass" as const, evidence: `${hit.id}: ${hit.detail}` }
      : { id: t.id, status: "fail" as const, evidence: found.map((c) => `${c.id}: ${c.detail}`).join("; ") };
  });
}

export interface Verdict {
  total: number;
  max: number;
  releaseReady: boolean;
  /** Everything stopping release, worst first. Empty when release-ready. */
  blockers: string[];
  byCategory: { id: CategoryId; label: string; score: number; max: number; pct: number; counted: boolean }[];
  tests: { id: string; label: string; status: TestStatus; evidence: string }[];
}

export function evaluate(card: Scorecard): Verdict {
  const g = GENRES[card.genre];
  const blockers: string[] = [];
  const byCategory = g.categories.map((c) => {
    const s = card.categories.find((x) => x.id === c.id);
    const counted = !!s && s.evidence.trim().length > 0;
    const score = counted ? Math.max(0, Math.min(c.max, s!.score)) : 0;
    if (!s) blockers.push(`${c.label}: not scored.`);
    else if (!counted) blockers.push(`${c.label}: scored with no evidence, counted as 0.`);
    return { id: c.id, label: c.label, score, max: c.max, pct: score / c.max, counted };
  });

  const tests = testsFor(card.genre, card.multiplayer).map((t) => {
    const r = card.tests.find((x) => x.id === t.id);
    return { id: t.id, label: t.label, status: r?.status ?? ("not-run" as TestStatus), evidence: r?.evidence ?? "" };
  });
  // Critical first: a broken game is the first thing to fix.
  for (const t of tests) if (t.status === "fail") blockers.unshift(`Critical failing: ${t.label} (${t.evidence}).`);
  for (const t of tests) if (t.status === "not-run") blockers.push(`Critical not tested: ${t.label}.`);
  for (const c of byCategory) if (c.counted && c.pct < CATEGORY_FLOOR) blockers.push(`${c.label} is ${c.score}/${c.max}, under the ${Math.round(CATEGORY_FLOOR * 100)}% floor.`);

  const total = Math.round(byCategory.reduce((a, c) => a + c.score, 0) * 10) / 10;
  if (total < RELEASE_BAR) blockers.push(`${total}/100 is under the ${RELEASE_BAR} release bar.`);
  return { total, max: 100, releaseReady: blockers.length === 0, blockers, byCategory, tests };
}

/** The scorecard as plain text, for chat replies, queue notes and agent briefs. */
export function scorecardText(card: Scorecard): string {
  const v = evaluate(card);
  const lines = [
    `Scorecard (${GENRES[card.genre].label}, judge ${card.judge}): ${v.total}/100 — ${v.releaseReady ? "release-ready" : "not release-ready"}`,
    ...v.byCategory.map((c) => `- ${c.label}: ${c.score}/${c.max}${c.counted ? "" : " (no evidence)"}`),
    "Critical tests:",
    ...v.tests.map((t) => `- ${t.status === "pass" ? "PASS" : t.status === "fail" ? "FAIL" : "NOT RUN"} ${t.label}${t.evidence ? ` — ${t.evidence}` : ""}`),
  ];
  if (v.blockers.length) lines.push("Blocking release:", ...v.blockers.map((b) => `- ${b}`));
  return lines.join("\n");
}
