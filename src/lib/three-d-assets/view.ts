// ---------------------------------------------------------------------------
// What the drafting table shows, worked out from the library. Pure, tested.
// ---------------------------------------------------------------------------

import { partCount, progress, STAGE_LABEL, type Asset, type Part } from "./engine";

/** The six stamps on the butcher paper, in the order the owner described the pipeline. */
export const STAMPS = [
  { id: "concept", label: "Concept" },
  { id: "views", label: "Views" },
  { id: "parts", label: "Parts list" },
  { id: "cad", label: "CAD" },
  { id: "threejs", label: "Three.js" },
  { id: "loop", label: "Loop" },
] as const;
export type StampId = (typeof STAMPS)[number]["id"];
export type StampState = "done" | "now" | "todo";

const VIEW_FILES = ["plain", "left", "front", "top", "exploded"] as const;

/** Is this step really finished? Read from the files, never from a stored flag. */
export function stampDone(a: Asset, id: StampId): boolean {
  switch (id) {
    case "concept": return Boolean(a.files.concept) && a.stage !== "concept";
    case "views": return VIEW_FILES.every((v) => a.files[v]);
    case "parts": return partCount(a) > 0;
    case "cad": return Boolean(a.cadUrl);
    case "threejs": return Boolean(a.files.glb);
    case "loop": return Boolean(a.files.loop);
  }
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
  if (id === "concept" && a.stage === "concept") return "your call";
  if (state === "todo") return "next";
  if (state === "now") return "on your PC";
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
export function islandLine(assets: Asset[]): { text: string; bold: string; pct: number | null; slug: string | null; idle: boolean } {
  const building = assets.filter((a) => a.stage !== "concept" && a.stage !== "done" && !a.passedAt);
  if (building.length) {
    const a = building[0];
    const next = stamps(a).find((s) => s.state === "now");
    return {
      bold: building.length > 1 ? `Your PC has ${building.length} builds` : "Your PC is building",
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
