// ---------------------------------------------------------------------------
// Soundprint — reading what the listener said.
//
// The listener answers on the CLIP's clock; the song's clock is the clip's
// start plus that. A time it gives past the end of the clip is something it
// could not have heard, and is dropped here rather than shown.
// ---------------------------------------------------------------------------

import { scrubNames, scrubQuotedLyrics } from "./spec";
import { TECHNIQUE_KINDS, type HearingNotes, type HeardObservation, type TechniqueKind } from "./types";

const str = (v: unknown, max = 1200) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const num01 = (v: unknown, d = 0.5) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : d);

export function readHearing(
  raw: Record<string, unknown>,
  o: { model: string; clipFrom: number; clipTo: number; question?: string; names: string[] },
): HearingNotes {
  const clean = (s: string) => scrubQuotedLyrics(scrubNames(s, o.names));
  const len = o.clipTo - o.clipFrom;
  const obs: HeardObservation[] = [];
  for (const x of Array.isArray(raw.observations) ? raw.observations : []) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    const what = clean(str(r.what, 300));
    if (!what) continue;
    const kind = (TECHNIQUE_KINDS as readonly string[]).includes(String(r.kind)) ? (r.kind as TechniqueKind) : "production";
    const at = Number(r.atSec);
    const end = Number(r.endSec);
    const placed = Number.isFinite(at) && at >= 0 && at <= len + 1;
    obs.push({
      what,
      kind,
      ...(placed ? { atSec: Math.round((o.clipFrom + at) * 10) / 10 } : {}),
      ...(placed && Number.isFinite(end) && end > at && end <= len + 1 ? { endSec: Math.round((o.clipFrom + end) * 10) / 10 } : {}),
      confidence: num01(r.confidence),
    });
  }
  const vocals = raw.vocals && typeof raw.vocals === "object" ? (raw.vocals as Record<string, unknown>) : {};
  return {
    model: o.model,
    heardFrom: o.clipFrom,
    heardTo: o.clipTo,
    summary: clean(str(raw.summary)),
    genres: (Array.isArray(raw.genres) ? raw.genres : []).map((g) => str(g, 40)).filter(Boolean).slice(0, 6),
    vocals: {
      performers: clean(str(vocals.performers, 200)) || "not described",
      performersConfidence: num01(vocals.performersConfidence, 0.4),
      description: clean(str(vocals.description, 800)),
    },
    chorus: clean(str(raw.chorus, 800)),
    observations: obs.slice(0, 24),
    theme: clean(str(raw.theme, 120)),
    unsure: (Array.isArray(raw.unsure) ? raw.unsure : []).map((u) => clean(str(u, 200))).filter(Boolean).slice(0, 8),
    ...(o.question ? { question: o.question, answer: clean(str(raw.answer, 1200)) } : {}),
  };
}
