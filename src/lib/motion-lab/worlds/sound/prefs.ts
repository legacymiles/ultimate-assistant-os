// ---------------------------------------------------------------------------
// The mix the owner picked — Song + ASMR, ASMR only, Song only — and the
// ASMR level. Remembered on this device, read by the stage for playback and
// by the export, so the file sounds like what was just heard.
// ---------------------------------------------------------------------------

export type MixMode = "both" | "asmr" | "song";

export interface MixPrefs {
  mode: MixMode;
  /** ASMR layer level, 0 … 1.5. */
  level: number;
}

export const MIX_MODES: { id: MixMode; label: string; line: string }[] = [
  { id: "both", label: "Song + ASMR", line: "Your song, with every landing's contact sound on its note" },
  { id: "asmr", label: "ASMR only", line: "Just the contacts — glass, water, felt, fire — no song" },
  { id: "song", label: "Song only", line: "Your song exactly as uploaded" },
];

export const DEFAULT_MIX: MixPrefs = { mode: "both", level: 0.75 };
export const MIX_EVENT = "motion-lab:mix";
const KEY = "motion-lab:mix:v1";

export function cleanMix(x: unknown): MixPrefs {
  const o = (x && typeof x === "object" ? x : {}) as Partial<MixPrefs>;
  const mode: MixMode = o.mode === "asmr" || o.mode === "song" || o.mode === "both" ? o.mode : DEFAULT_MIX.mode;
  const level = typeof o.level === "number" && Number.isFinite(o.level) ? Math.max(0, Math.min(1.5, o.level)) : DEFAULT_MIX.level;
  return { mode, level };
}

export function loadMix(): MixPrefs {
  try {
    if (typeof localStorage === "undefined") return DEFAULT_MIX;
    const raw = localStorage.getItem(KEY);
    return raw ? cleanMix(JSON.parse(raw)) : DEFAULT_MIX;
  } catch {
    return DEFAULT_MIX;
  }
}

/** Save and tell every listener on the page (another Sound ▾ stays in step). */
export function saveMix(m: MixPrefs) {
  const clean = cleanMix(m);
  try {
    localStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    /* private mode — the choice still applies to this page */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<MixPrefs>(MIX_EVENT, { detail: clean }));
}

export function mixLabel(m: MixPrefs): string {
  return MIX_MODES.find((x) => x.id === m.mode)?.label ?? "Song + ASMR";
}
