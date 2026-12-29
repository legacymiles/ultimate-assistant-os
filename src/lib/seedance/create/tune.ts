// ---------------------------------------------------------------------------
// "Tell it what to change about the editing style, and it tries again."
//
// The owner's ask: on the confirmation page, if they do not like the mix they
// should be able to say what is wrong in their own words and have it adjust.
//
// This is the offline brain for that. It reads a sentence and returns a NEW
// choice plus a line saying what it did — and it works with no key set, which
// is the rule for every app here. When a key IS set the route may ask a model
// instead, but it falls back to this, so the chat is never a dead box.
//
// Two things it deliberately does NOT do:
//
//  - It never invents a style that is not in the library. "make it more like a
//    Hype Williams video" moves the blend toward whichever of the two picked
//    styles is closer to that, or says it cannot, rather than inventing a
//    ninth director nobody approved.
//  - It never silently does nothing. A request it cannot read comes back as a
//    plain "I could not tell what to change" with the two or three things it
//    CAN change, because a chat that swallows a message is worse than one that
//    admits it did not understand.
//
// Pure, so the reading of each phrase is tested rather than hoped for.
// ---------------------------------------------------------------------------

import type { DirectorPreset } from "../presets/types";
import { cutsPerMinute } from "./styles";
import { type MixSpec, mixLabel, resolveMix } from "./mix";
import { techniqueById, techniquesFromWords } from "../vfx/techniques";
import { refused } from "./vfxEdit";

export interface TuneResult {
  /** The new choice. Unchanged when nothing could be read. */
  spec: MixSpec;
  /** What it did, in plain words, for the chat to say back. */
  said: string;
  /** False when the sentence could not be read — the UI keeps the old preview. */
  changed: boolean;
}

/** One step of the blend slider when a sentence asks for "a bit more" of something. */
const STEP = 0.18;
const BIG = 0.38;

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** Words that mean "more cuts" and "fewer cuts". Plain speech, not jargon. */
const FASTER = /\b(faster|quicker|snappier|punchier|more cuts|cut more|choppier|busier|more energy|energetic|hype|aggressive|frantic|relentless)\b/i;
const SLOWER = /\b(slower|calmer|smoother|fewer cuts|cut less|less cuts|let it breathe|breathe|hold longer|longer shots|steadier|gentler|chill|relaxed|patient)\b/i;
const MORE_A = /\b(more of the first|more first|less of the second|lean(?: more)? (?:to|toward|towards) the (?:first|left)|toward the first)\b/i;
const MORE_B = /\b(more of the second|more second|less of the first|lean(?: more)? (?:to|toward|towards) the (?:second|right)|toward the second)\b/i;
const HALF = /\b(half and half|50\/50|even(?:ly)? (?:split|mixed)|right in the middle|dead cent(?:re|er)|balanced)\b/i;
const ONLY_A = /\b(just the first|only the first|drop the second|lose the second|first one on its own|scrap the second)\b/i;
const ONLY_B = /\b(just the second|only the second|drop the first|lose the first|second one on its own|scrap the first)\b/i;
const SWAP = /\b(swap|switch them|other way round|flip them|reverse them)\b/i;
const A_LOT = /\b(a lot|much|way|far|loads|heaps|significantly|properly)\b/i;
const A_BIT = /\b(a bit|slightly|a little|a touch|a hair|marginally)\b/i;

/** A percentage the user named outright: "make it 70% the first one". */
const PERCENT = /(\d{1,3})\s*%/;

/**
 * Read a sentence against the current choice.
 *
 * `a` and `b` are the two picked styles; `b` may be null, in which case only
 * the requests that make sense for one style are honoured and the rest say so.
 */
export function interpretTune(
  text: string,
  spec: MixSpec,
  presets: DirectorPreset[],
  bpm = 120,
): TuneResult {
  const a = presets.find((p) => p.id === spec.a);
  if (!a) return { spec, said: "That style is no longer in the library, so there is nothing to adjust.", changed: false };
  const b = spec.b ? presets.find((p) => p.id === spec.b) ?? null : null;
  const t = clamp01(spec.blend);
  const amount = A_LOT.test(text) ? BIG : A_BIT.test(text) ? STEP * 0.55 : STEP;

  const named = (next: MixSpec, what: string): TuneResult => {
    const resolved = resolveMix(next, presets);
    const rate = resolved ? cutsPerMinute(resolved, bpm) : 0;
    return { spec: next, said: `${what} That is ${mixLabel(a, b, next.blend)} — about ${rate} cuts a minute. Have a look.`, changed: true };
  };

  // --- things that need two styles -----------------------------------------
  if (b) {
    if (SWAP.test(text)) {
      return named({ a: spec.b!, b: spec.a, blend: 1 - t }, "Swapped them over.");
    }
    if (ONLY_A.test(text)) return named({ a: spec.a, b: null, blend: 0 }, `Dropped ${b.name} — ${a.name} on its own.`);
    if (ONLY_B.test(text)) return named({ a: spec.b!, b: null, blend: 0 }, `Dropped ${a.name} — ${b.name} on its own.`);
    if (HALF.test(text)) return named({ ...spec, blend: 0.5 }, "Split it evenly.");

    const pct = PERCENT.exec(text);
    if (pct) {
      const n = clamp01(Number(pct[1]) / 100);
      // "70% the first" means 70% of a, which is a blend of 0.30 toward b.
      const towardA = /\b(first|left)\b/i.test(text) || new RegExp(a.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(text);
      return named({ ...spec, blend: towardA ? 1 - n : n }, `Set it to ${pct[1]}% ${towardA ? a.name : b.name}.`);
    }

    if (MORE_A.test(text)) return named({ ...spec, blend: clamp01(t - amount) }, `More ${a.name}.`);
    if (MORE_B.test(text)) return named({ ...spec, blend: clamp01(t + amount) }, `More ${b.name}.`);

    // A style named outright: lean toward whichever of the two it is.
    for (const [side, p] of [["a", a] as const, ["b", b] as const]) {
      if (new RegExp(`\\b${p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) {
        const wantsLess = /\b(less|fewer|drop|lose|away from|not so much)\b/i.test(text);
        const toward = side === "b" ? !wantsLess : wantsLess;
        return named({ ...spec, blend: clamp01(toward ? t + amount : t - amount) }, `${wantsLess ? "Less" : "More"} ${p.name}.`);
      }
    }

    // Faster / slower, with two styles, is a blend move toward whichever of
    // the two actually cuts faster — that is the honest way to make a mix
    // quicker without editing a style the owner approved.
    const [ra, rb] = [cutsPerMinute(a, bpm), cutsPerMinute(b, bpm)];
    if (FASTER.test(text) || SLOWER.test(text)) {
      const wantFaster = FASTER.test(text);
      if (ra === rb) {
        return { spec, said: `${a.name} and ${b.name} cut at the same rate, so sliding between them will not change the pace. Pick a different second style and I can make it ${wantFaster ? "quicker" : "calmer"}.`, changed: false };
      }
      const bIsFaster = rb > ra;
      const toward = wantFaster === bIsFaster;
      const next = clamp01(toward ? t + amount : t - amount);
      if (next === t) {
        const end = toward ? b : a;
        const endRate = toward ? rb : ra;
        return { spec, said: `It is already all ${end.name}, the ${wantFaster ? "quickest" : "calmest"} of the two at about ${endRate} cuts a minute. To go further, swap in a ${wantFaster ? "faster" : "slower"} style.`, changed: false };
      }
      return named({ ...spec, blend: next }, `${wantFaster ? "Quicker" : "Calmer"} — leaning toward ${toward ? b.name : a.name}.`);
    }
  }

  // --- one style only -------------------------------------------------------
  if (!b) {
    if (FASTER.test(text) || SLOWER.test(text)) {
      const wantFaster = FASTER.test(text);
      const rate = cutsPerMinute(a, bpm);
      const pool = presets
        .filter((p) => p.id !== a.id)
        .map((p) => ({ p, r: cutsPerMinute(p, bpm) }))
        .filter(({ r }) => (wantFaster ? r > rate : r < rate && r > 0));
      if (!pool.length) {
        return { spec, said: `${a.name} is already the ${wantFaster ? "quickest" : "calmest"} style in the library at about ${rate} cuts a minute, so there is nothing to blend toward.`, changed: false };
      }
      // The nearest one in that direction, so one request is one step rather
      // than a jump to the extreme.
      pool.sort((x, y) => Math.abs(x.r - rate) - Math.abs(y.r - rate));
      // Then blend it in far enough that the pace VISIBLY changes. The nearest
      // style can sit only a cut or two away, and a gentle blend of it rounds
      // back to the rate we started on — which reads as a button that did
      // nothing. So walk the slider out until the number the user is shown
      // actually moves, and step to the next style along if it never does.
      for (const { p } of pool) {
        for (let blend = amount * 2; blend <= 1.0001; blend += 0.1) {
          const next: MixSpec = { a: a.id, b: p.id, blend: Math.min(1, blend) };
          const got = resolveMix(next, presets);
          if (got && cutsPerMinute(got, bpm) !== rate) {
            return named(next, `Blended in ${p.name} to make it ${wantFaster ? "quicker" : "calmer"}.`);
          }
        }
      }
      return { spec, said: `Nothing in the library would make ${a.name} noticeably ${wantFaster ? "quicker" : "calmer"} than its ${rate} cuts a minute.`, changed: false };
    }
    if (SWAP.test(text) || HALF.test(text) || MORE_A.test(text) || MORE_B.test(text) || ONLY_A.test(text) || ONLY_B.test(text)) {
      return { spec, said: `Only ${a.name} is picked, so there is nothing to slide between yet. Add a second style and I can mix them.`, changed: false };
    }
    for (const p of presets) {
      if (p.id !== a.id && new RegExp(`\\b${p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) {
        return named({ a: a.id, b: p.id, blend: 0.5 }, `Mixed in ${p.name}, half and half.`);
      }
    }
  }

  // An effect named in plain words: bring in the style that is built on it.
  const want = techniquesFromWords(text)[0];
  const unwanted = techniqueById(refused(text)[0] ?? "");
  if (!want && unwanted) {
    return { spec, said: `This page only mixes styles. To leave ${unwanted.name} out, say the same thing in the main chat, or open a shot in Director and clear its effects.`, changed: false };
  }
  if (want) {
    const has = (p: DirectorPreset | null) => !!p?.vfxStyle && [...p.vfxStyle.recipe.steps.map((s) => s.technique), ...p.vfxStyle.recipe.joins].includes(want.id);
    if (has(resolveMix(spec, presets))) return { spec, said: `${want.name} is already part of ${mixLabel(a, b, spec.blend)}. It lands where the audio and the shot can carry it.`, changed: false };
    const known = presets.filter((p) => p.id !== a.id && has(p)).sort((x, y) => Number(y.vfxStyle!.recipe.steps.some((s) => s.role === "signature" && s.technique === want.id)) - Number(x.vfxStyle!.recipe.steps.some((s) => s.role === "signature" && s.technique === want.id)))[0];
    if (known) return named({ a: a.id, b: known.id, blend: 0.4 }, `Mixed in ${known.name}, which uses ${want.name}.`);
    return { spec, said: `No style here is built on ${want.name}, but you can still have it: say it in the main chat, or open a shot in Director and add it under Effects.`, changed: false };
  }

  const can = b
    ? `I can make it quicker or calmer, lean it toward ${a.name} or ${b.name}, set an exact split, swap them over, or drop one.`
    : `I can make it quicker or calmer by blending in a second style, or mix in one you name.`;
  return { spec, said: `I could not tell what to change from that. ${can}`, changed: false };
}
