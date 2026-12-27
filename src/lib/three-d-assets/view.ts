// ---------------------------------------------------------------------------
// What the drafting table shows, worked out from the library. Pure, tested.
// ---------------------------------------------------------------------------

import { BUILD_STEPS, partCount, progress, STAGE_LABEL, stepDone, type Asset, type BuildStep, type Part } from "./engine";

/** The six stamps on the butcher paper, in the order the owner described the pipeline. */
export const STAMPS = [
  { id: "concept", label: "Concept" },
  { id: "views", label: "Views" },
  { id: "parts", label: "Parts list" },
  { id: "cad", label: "CAD" },
  { id: "threejs", label: "Three.js" },
  { id: "loop", label: "Loop" },
] as const;
export type StampId = BuildStep;
export type StampState = "done" | "now" | "todo";

/** Is this step really finished? A concept also needs the owner's yes. */
export function stampDone(a: Asset, id: StampId): boolean {
  return id === "concept" ? Boolean(a.files.concept) && a.stage !== "concept" : stepDone(a, id);
}

/** The PC's builder, as it last reported. */
export type Pc = { at: string; signedIn: boolean; slug?: string; note?: string } | null;

/** It reports every 30 s; three missed in a row and a bit means the PC is off or asleep. */
export const pcOnline = (pc: Pc, now = Date.now()): boolean => Boolean(pc && now - Date.parse(pc.at) < 2 * 60_000);

export type BuildLine = {
  tone: "work" | "wait" | "bad";
  title: string;
  text: string;
  /** What the person can do about it. */
  action?: "start" | "retry" | "signin";
};

/** One machine's build in plain words, always with a way out when it is stuck. Null when there is nothing to say. */
export function buildLine(a: Asset, pc: Pc, now = Date.now()): BuildLine | null {
  const b = a.build;
  if (!b) {
    if (a.stage === "concept" || a.stage === "done" || BUILD_STEPS.every((s) => stepDone(a, s))) return null;
    return a.files.glb
      ? { tone: "wait", title: "Its film isn't made yet", text: "Your PC can film a looping 720p clip of it, free.", action: "start" }
      : { tone: "wait", title: "This build hasn't started", text: "Your PC carries on from the last finished stamp.", action: "start" };
  }
  const label = STAMPS.find((s) => s.id === b.step)?.label ?? b.step;
  if (b.state === "failed") return { tone: "bad", title: `${label} stopped`, text: b.note || "It didn't say why.", action: "retry" };
  if (b.signin && !(pcOnline(pc, now) && pc?.signedIn)) return { tone: "wait", title: `${label} needs Claude signed in on your PC`, text: "Sign it in once and this build carries on by itself.", action: "signin" };
  if (!pcOnline(pc, now)) return { tone: "wait", title: `${label} waits for your PC`, text: "Your PC is off or asleep. The build carries on by itself when it's back." };
  if (b.state === "running") return { tone: "work", title: `${label}, on your PC now`, text: (pc?.slug === a.slug && pc.note) || b.note };
  if (b.state === "waiting") return { tone: "wait", title: `${label} is paused`, text: `${b.note} It tries again by itself.`, action: "retry" };
  return { tone: "wait", title: "In line on your PC", text: `Next stamp: ${label}.` };
}

/** Each stamp's state: done, the one being worked on now, or still to do. */
export function stamps(a: Asset): { id: StampId; label: string; state: StampState; note: string }[] {
  let nowGiven = false;
  return STAMPS.map((s) => {
    const done = stampDone(a, s.id);
    let state: StampState = done ? "done" : "todo";
    if (!done && !nowGiven) {
      state = "now";
      nowGiven = true;
    }
    return { ...s, state, note: noteFor(a, s.id, state) };
  });
}

function noteFor(a: Asset, id: StampId, state: StampState): string {
  if (id === "concept" && a.stage === "concept") return a.files.concept ? "your call" : "drawing";
  if (state === "todo") return "next";
  if (state === "now") return a.build?.state === "failed" ? "stopped" : a.build?.state === "running" ? "on your PC" : a.build ? "waiting" : "not started";
  if (id === "views") return "5 angles ✓";
  if (id === "parts") return `${partCount(a)} ✓`;
  if (id === "concept") return a.source === "uploaded" ? "your photo ✓" : "drawn ✓";
  return "✓";
}

/** Which machine is taped down as the big sheet: the picked one, else the newest past concept, else the newest. */
export function leadAsset<T extends Asset>(assets: T[], picked?: string | null): T | null {
  if (picked) {
    const p = assets.find((a) => a.slug === picked);
    if (p) return p;
  }
  const live = assets.filter((a) => !a.passedAt);
  return live.find((a) => a.stage !== "concept") ?? live[0] ?? null;
}

/** The three biggest parts, for the callouts on the sheet. */
export function topParts(a: Asset, n = 3): (Part & { id: string })[] {
  if (!a.parts) return [];
  const vol = (p: Part) => Object.values(p.size_mm ?? {}).reduce((m, v) => m * (Number(v) || 1), 1);
  return Object.entries(a.parts)
    .map(([id, p]) => ({ ...p, id }))
    .sort((x, y) => vol(y) - vol(x))
    .slice(0, n);
}

/** "640 × 210 × 180 mm" from whatever dimensions a part has. */
export function sizeLine(p: Part): string {
  const s = p.size_mm ?? {};
  if (s.d && !s.l) return `Ø ${s.d}${s.h ? ` × ${s.h}` : ""} mm`;
  const dims = [s.l, s.w, s.h].filter((v) => Number(v) > 0);
  return dims.length ? `${dims.map((v) => Number(v).toLocaleString("en-US")).join(" × ")} mm` : "size to come";
}

/** What the status island says. */
export function islandLine(assets: Asset[], pc: Pc = null, now = Date.now()): { text: string; bold: string; pct: number | null; slug: string | null; idle: boolean } {
  const building = assets.filter((a) => a.stage !== "concept" && a.stage !== "done" && !a.passedAt);
  if (building.length) {
    // The one being worked on, else one that needs the owner, else the newest.
    const a = building.find((x) => x.build?.state === "running") ?? building.find((x) => x.build?.state === "failed" || x.build?.signin) ?? building[0];
    const next = stamps(a).find((s) => s.state === "now");
    const online = pcOnline(pc, now);
    const stuck = a.build?.state === "failed" || (a.build?.signin && !pc?.signedIn);
    return {
      bold: stuck ? "A build needs you" : !online ? "Your PC is offline" : a.build?.state === "running" ? "Your PC is building" : `${building.length} unfinished`,
      text: `${a.title} · ${next ? next.label : STAGE_LABEL[a.stage]}`,
      pct: Math.round(progress(a) * 100),
      slug: a.slug,
      idle: false,
    };
  }
  const waiting = assets.filter((a) => a.stage === "concept" && !a.passedAt).length;
  if (waiting) return { bold: `${waiting} concept${waiting === 1 ? "" : "s"} waiting`, text: "for Build it or Pass", pct: null, slug: null, idle: true };
  return { bold: "All built", text: assets.length ? `${assets.length} machines on the table` : "Drop a photo or describe a machine", pct: null, slug: null, idle: true };
}

/** A stable tilt for a print, from its slug, so the table looks placed by hand and stays put. */
export function tiltFor(slug: string): number {
  let h = 0;
  for (const c of slug) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 90) - 45) / 10;
}

/** "1,840 × 960 × 720" */
export function overallLine(a: Asset): string {
  return a.overall_mm ? a.overall_mm.map((v) => v.toLocaleString("en-US")).join("×") : "—";
}
