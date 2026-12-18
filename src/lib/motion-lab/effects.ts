// ---------------------------------------------------------------------------
// The effects director — every instrument with its own visual identity.
//
// The brief is specific about this and it is the right instinct: "Different
// musical instruments should have their own visual identities." A flash on
// every hit is a strobe. A flash whose colour, size, shape and decay say WHICH
// instrument just played is information, and the eye reads it in one frame
// without being told.
//
//   bass    a slow shockwave ring across the floor and a deep bloom pulse —
//           the thing you feel rather than see
//   kick    a hard flash plus a dust burst at the impact point
//   snare   a sharp, short, bright crack with a thin ring
//   hat     small sparks, almost no light — texture only
//   note    a coloured ripple from the struck chime, tinted to the pitch, and
//           a trail that stays lit for the note's own length
//   chord   the environment's colour shifts to the new chord
//   drop    everything at once, plus a colour shift and a long shockwave
//   silence time dilates and the bloom falls away
//
// Cues are planned against the SAME timestamps the impacts were solved for, so
// an effect cannot be off by a frame: it shares its number with the arc that
// caused it.
//
// Pure.
// ---------------------------------------------------------------------------

import { genreProfile } from "./genres";
import { pitchColor } from "./scenes";
import { resolveLook } from "./presets";
import { rng, between } from "./solver";
import type { EffectCue, EffectKind, MotionEventKind, MotionFilm, MusicAnalysis } from "./types";

export interface EffectOptions {
  /** 0–1 how violent everything is. */
  power: number;
  seed: number;
  /**
   * The ceiling on simultaneous cues.
   *
   * Not a performance guard — a taste one. Twenty overlapping bursts is a
   * white screen, which hides the choreography the whole app exists to show.
   */
  maxAtOnce: number;
}

/** What each lane looks like. The identity table, in code. */
const IDENTITY: Record<string, { kinds: EffectKind[]; life: number; power: number }> = {
  bass: { kinds: ["shockwave", "bloom-pulse"], life: 0.85, power: 1.1 },
  kick: { kinds: ["flash", "burst"], life: 0.35, power: 1 },
  snare: { kinds: ["flash", "ring"], life: 0.18, power: 0.72 },
  hat: { kinds: ["sparks"], life: 0.12, power: 0.3 },
  note: { kinds: ["ripple", "trail"], life: 0.6, power: 0.55 },
  chord: { kinds: ["color-shift"], life: 1.4, power: 0.4 },
  accent: { kinds: ["flash", "sparks"], life: 0.25, power: 0.6 },
  drop: { kinds: ["burst", "shockwave", "color-shift", "smoke"], life: 1.6, power: 1.3 },
  build: { kinds: ["bloom-pulse"], life: 2.4, power: 0.5 },
  silence: { kinds: ["slowmo"], life: 1, power: 0.3 },
  vocal: { kinds: ["bloom-pulse"], life: 0.9, power: 0.35 },
  section: { kinds: [], life: 0, power: 0 },
};

/**
 * The cue sheet for a whole film.
 *
 * Driven by the film's own solved impacts — not by the analysis — so an effect
 * exists only where something actually happens on screen. A kick the
 * choreographer did not spend its budget on gets no flash, because nothing
 * was struck.
 */
export function directEffects(film: MotionFilm, a: MusicAnalysis, opts?: Partial<EffectOptions>): EffectCue[] {
  const g = genreProfile(film.genre);
  const o: EffectOptions = {
    power: opts?.power ?? g.effectPower,
    seed: opts?.seed ?? film.seed,
    maxAtOnce: opts?.maxAtOnce ?? 10,
  };
  const r = rng(o.seed + 7723);
  const look = resolveLook(film.style);
  const signature = new Set(look.signature);
  const out: EffectCue[] = [];
  let n = 0;
  const id = () => `fx-${(n += 1)}`;

  for (const scene of film.scenes) {
    const tint = scene.palette;

    // --- one cue set per solved impact --------------------------------------
    for (const flight of scene.flights) {
      const isHero = flight.actorId.endsWith("-hero");
      for (const arc of flight.arcs) {
        const hit = arc.hit;
        if (!hit) continue;
        const ident = IDENTITY[hit.kind] ?? IDENTITY.accent;
        // Satellites get one small cue each; a row of forty hi-hats each
        // throwing a full burst is the white screen described above.
        const kinds = isHero ? ident.kinds : ident.kinds.slice(0, 1);
        for (const kind of kinds) {
          // A look's signature effects hit harder, so Explosive Energy really
          // is explosive and Minimal Luxury really is restrained.
          const boost = signature.has(kind) ? 1.25 : 1;
          const power = Math.min(1, ident.power * o.power * boost * (0.45 + hit.strength * 0.75) * (isHero ? 1 : 0.45));
          if (power < 0.06) continue;
          out.push({
            id: id(),
            atSec: hit.atSec,
            durationSec: Math.round(ident.life * (0.7 + hit.strength * 0.6) * 1000) / 1000,
            kind,
            power: Math.round(power * 1000) / 1000,
            color: colorFor(hit.kind, hit.midi, tint, look),
            p: arc.p1,
            lane: hit.kind,
            sceneId: scene.id,
          });
        }
      }
    }

    // --- scene-level cues ----------------------------------------------------
    // A scene arriving is itself a visual event: the palette lands.
    out.push({
      id: id(),
      atSec: scene.startSec,
      durationSec: Math.min(1.8, (scene.endSec - scene.startSec) * 0.3),
      kind: "color-shift",
      power: Math.min(1, 0.35 * o.power + 0.2),
      color: tint.accent,
      lane: "section",
      sceneId: scene.id,
    });
  }

  // --- events that are not impacts -----------------------------------------
  for (const e of a.events) {
    const scene = film.scenes.find((s) => e.atSec >= s.startSec && e.atSec < s.endSec);
    if (!scene) continue;
    if (e.kind === "silence" && (e.durationSec ?? 0) > 0.35) {
      out.push({ id: id(), atSec: e.atSec, durationSec: e.durationSec ?? 1, kind: "slowmo", power: 0.6, lane: "silence", sceneId: scene.id });
    }
    if (e.kind === "build" && (e.durationSec ?? 0) > 1.5) {
      out.push({ id: id(), atSec: e.atSec, durationSec: e.durationSec ?? 2, kind: "bloom-pulse", power: Math.min(1, 0.4 * o.power + e.strength * 0.4), color: scene.palette.accent2, lane: "build", sceneId: scene.id });
    }
    if (e.kind === "chord" && e.chord && e.confidence > 0.4) {
      out.push({
        id: id(),
        atSec: e.atSec,
        durationSec: Math.min(3, e.durationSec ?? 1),
        kind: "color-shift",
        power: Math.min(0.7, 0.25 * o.power + e.confidence * 0.3),
        color: pitchColor(60 + e.chord.root, look),
        lane: "chord",
        sceneId: scene.id,
      });
    }
    if (e.kind === "drop") {
      out.push({ id: id(), atSec: e.atSec, durationSec: 1.6, kind: "smoke", power: Math.min(1, o.power), color: scene.palette.haze, lane: "drop", sceneId: scene.id });
    }
  }

  void r;
  void between;
  return thin(out.sort((x, y) => x.atSec - y.atSec), o.maxAtOnce);
}

function colorFor(
  kind: MotionEventKind,
  midi: number | undefined,
  tint: { accent: string; accent2: string; hero: string },
  look: ReturnType<typeof resolveLook>,
): string {
  if (kind === "note" && typeof midi === "number") return pitchColor(midi, look);
  switch (kind) {
    case "bass":
      return tint.accent2;
    case "kick":
      return tint.accent;
    case "snare":
      return tint.hero;
    case "hat":
      return tint.accent2;
    case "drop":
      return tint.accent;
    default:
      return tint.accent;
  }
}

/**
 * Keep the cue sheet legible.
 *
 * Within any 100 ms window only the strongest `maxAtOnce` cues survive. The
 * weak ones were never going to be visible under the strong ones anyway, and
 * dropping them is the difference between a readable impact and a white flash.
 */
export function thin(cues: EffectCue[], maxAtOnce: number): EffectCue[] {
  const out: EffectCue[] = [];
  let window: EffectCue[] = [];
  let windowStart = -1;
  const flush = () => {
    if (!window.length) return;
    out.push(...[...window].sort((a, b) => b.power - a.power).slice(0, maxAtOnce));
    window = [];
  };
  for (const c of cues) {
    if (windowStart < 0 || c.atSec - windowStart > 0.1) {
      flush();
      windowStart = c.atSec;
    }
    window.push(c);
  }
  flush();
  return out.sort((a, b) => a.atSec - b.atSec);
}

/** Cues alive at a moment, with how far through each one is (0–1). */
export function activeAt(cues: EffectCue[], t: number): { cue: EffectCue; k: number }[] {
  const out: { cue: EffectCue; k: number }[] = [];
  for (const c of cues) {
    if (t < c.atSec) break;
    const k = (t - c.atSec) / Math.max(0.0001, c.durationSec);
    if (k >= 0 && k <= 1) out.push({ cue: c, k });
  }
  return out;
}

/**
 * The time multiplier at a moment: slow motion, from the cue sheet.
 *
 * Kept separate from the camera's own `timeScale` so a silence dilates time
 * even when the shot did not ask for it — the music wins.
 */
export function timeScaleAt(cues: EffectCue[], t: number): number {
  let scale = 1;
  for (const { cue, k } of activeAt(cues, t)) {
    if (cue.kind !== "slowmo") continue;
    // Ease in and out so the dilation does not snap.
    const shape = Math.sin(Math.PI * k);
    scale = Math.min(scale, 1 - cue.power * 0.7 * shape);
  }
  return Math.max(0.2, scale);
}
