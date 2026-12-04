import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "../presets/library";
import { publishedPresets, emptyPresetState } from "../presets/registry";
import { cutsPerMinute } from "./styles";
import { describeMix, idOf, isMixId, mixId, mixLabel, mixPresets, parseMixId, resolveMix, specOf } from "./mix";

const byId = (id: string) => BUILT_IN_PRESETS.find((p) => p.id === id)!;
const LTL = byId("larger-than-life");
const RAW = byId("raw-kinetic");

/** Everything that defines the edit. The id/name/description are allowed to differ. */
const editShape = (p: typeof LTL) => ({
  editing: p.editing,
  sync: p.sync,
  transitions: p.transitions,
  vfx: p.vfx,
  overlays: p.overlays,
  grade: p.grade,
  camera: p.camera,
  motion: p.motion,
  typography: p.typography,
  lyrics: p.lyrics,
  composition: p.composition,
});

describe("the ends of the slider are the pure styles", () => {
  // This is the whole contract. If an end is not the style the user previewed,
  // they are confirming something they never saw.
  it("blend 0 is exactly the first style", () => {
    expect(editShape(mixPresets(LTL, RAW, 0))).toEqual(editShape(LTL));
    expect(mixPresets(LTL, RAW, 0).id).toBe(LTL.id);
  });

  it("blend 1 is exactly the second style", () => {
    expect(editShape(mixPresets(LTL, RAW, 1))).toEqual(editShape(RAW));
    expect(mixPresets(LTL, RAW, 1).id).toBe(RAW.id);
  });

  it("holds for every pair of built-in styles, both ways round", () => {
    for (const a of BUILT_IN_PRESETS) {
      for (const b of BUILT_IN_PRESETS) {
        if (a.id === b.id) continue;
        expect(editShape(mixPresets(a, b, 0))).toEqual(editShape(a));
        expect(editShape(mixPresets(a, b, 1))).toEqual(editShape(b));
      }
    }
  });

  it("treats a nonsense blend as an end rather than producing NaN", () => {
    for (const bad of [NaN, -1, 2, Infinity]) {
      const m = mixPresets(LTL, RAW, bad);
      expect(Number.isFinite(m.editing.accentsPerMinute)).toBe(true);
      expect(Number.isFinite(m.vfx.intensity)).toBe(true);
    }
    expect(editShape(mixPresets(LTL, RAW, -1))).toEqual(editShape(LTL));
    expect(editShape(mixPresets(LTL, RAW, 2))).toEqual(editShape(RAW));
  });
});

describe("the middle is genuinely between", () => {
  it("blends the numbers", () => {
    const m = mixPresets(LTL, RAW, 0.5);
    const lo = Math.min(LTL.vfx.intensity, RAW.vfx.intensity);
    const hi = Math.max(LTL.vfx.intensity, RAW.vfx.intensity);
    expect(m.vfx.intensity).toBeGreaterThanOrEqual(lo);
    expect(m.vfx.intensity).toBeLessThanOrEqual(hi);
    expect(m.transitions.share).toBeGreaterThanOrEqual(Math.min(LTL.transitions.share, RAW.transitions.share));
    expect(m.transitions.share).toBeLessThanOrEqual(Math.max(LTL.transitions.share, RAW.transitions.share));
  });

  it("keeps whole counts whole", () => {
    for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const m = mixPresets(LTL, RAW, t);
      expect(Number.isInteger(m.editing.jumpCuts)).toBe(true);
      expect(Number.isInteger(m.editing.flashCuts)).toBe(true);
    }
  });

  it("moves the cut rate steadily from one style to the other", () => {
    const rates = [0, 0.25, 0.5, 0.75, 1].map((t) => cutsPerMinute(mixPresets(LTL, RAW, t), 100));
    const ends = [rates[0], rates[rates.length - 1]];
    for (const r of rates) {
      expect(r).toBeGreaterThanOrEqual(Math.min(...ends) - 1);
      expect(r).toBeLessThanOrEqual(Math.max(...ends) + 1);
    }
    expect(rates[0]).not.toBe(rates[rates.length - 1]); // these two styles do differ
  });

  it("fades in a technique only one style uses, rather than popping it in", () => {
    const only = RAW.vfx.accents.find((x) => !LTL.vfx.accents.some((y) => y.id === x.id));
    if (!only) return; // nothing to prove on this pair
    const at = (t: number) => mixPresets(LTL, RAW, t).vfx.accents.find((x) => x.id === only.id)?.weight ?? 0;
    expect(at(0)).toBe(0);
    expect(at(0.25)).toBeGreaterThan(0);
    expect(at(0.75)).toBeGreaterThan(at(0.25));
  });

  it("keeps a pooled weight list sorted and free of zero entries", () => {
    const m = mixPresets(LTL, RAW, 0.4);
    for (const pool of [m.vfx.accents, m.vfx.treatments, m.transitions.palette, m.camera.post]) {
      expect(pool.every((w) => w.weight > 0)).toBe(true);
      expect([...pool].sort((x, y) => y.weight - x.weight || (x.id < y.id ? -1 : 1))).toEqual(pool);
    }
  });
});

describe("the calls with no middle follow the leader and flip at halfway", () => {
  it("takes the discrete choices from whichever side is ahead", () => {
    expect(mixPresets(LTL, RAW, 0.4).typography.mode).toBe(LTL.typography.mode);
    expect(mixPresets(LTL, RAW, 0.6).typography.mode).toBe(RAW.typography.mode);
    expect(mixPresets(LTL, RAW, 0.4).motion.reverse).toBe(LTL.motion.reverse);
    expect(mixPresets(LTL, RAW, 0.6).motion.reverse).toBe(RAW.motion.reverse);
  });

  it("avoids BOTH styles' clichés, whoever is leading", () => {
    // A mix that drops the quieter style's avoid-list would do the exact thing
    // that style exists to avoid.
    for (const t of [0.2, 0.5, 0.8]) {
      const m = mixPresets(LTL, RAW, t);
      for (const c of [...LTL.guidance.cliches, ...RAW.guidance.cliches]) expect(m.guidance.cliches).toContain(c);
    }
  });
});

describe("a mix is not a back door to an approved preset", () => {
  it("is approved only when both sides already were", () => {
    expect(mixPresets(LTL, RAW, 0.5).status).toBe("approved");
    const candidate = { ...RAW, id: "candidate-x", status: "awaiting-approval" as const };
    expect(mixPresets(LTL, candidate, 0.5).status).toBe("testing");
    expect(mixPresets(candidate, LTL, 0.5).status).toBe("testing");
  });

  it("never appears in the published library just by being made", () => {
    mixPresets(LTL, RAW, 0.5);
    expect(publishedPresets(emptyPresetState()).some((p) => isMixId(p.id))).toBe(false);
  });

  it("carries both styles' references, so credit is not lost in the blend", () => {
    const m = mixPresets(LTL, RAW, 0.5);
    for (const r of [...LTL.references, ...RAW.references]) expect(m.references).toContainEqual(r);
  });
});

describe("a mix has a stable identity", () => {
  it("is the same id for the same two styles at the same blend", () => {
    expect(mixId("a", "b", 0.3)).toBe(mixId("a", "b", 0.3));
    expect(mixId("a", "b", 0.3)).not.toBe(mixId("a", "b", 0.7));
    // A+B at 30% and B+A at 70% are the same edit but the user set them
    // differently; keeping order keeps the slider reading back the way they left it.
    expect(mixId("a", "b", 0.3)).not.toBe(mixId("b", "a", 0.7));
    expect(isMixId(mixId("a", "b", 0.3))).toBe(true);
    expect(isMixId("larger-than-life")).toBe(false);
  });
});

describe("resolving what the user picked", () => {
  it("gives back the single style when only one is chosen", () => {
    expect(resolveMix({ a: LTL.id, b: null, blend: 0.5 }, BUILT_IN_PRESETS)?.id).toBe(LTL.id);
  });

  it("gives back a mix when two are chosen", () => {
    const m = resolveMix({ a: LTL.id, b: RAW.id, blend: 0.5 }, BUILT_IN_PRESETS)!;
    expect(isMixId(m.id)).toBe(true);
  });

  it("does not mix a style with itself", () => {
    expect(resolveMix({ a: LTL.id, b: LTL.id, blend: 0.5 }, BUILT_IN_PRESETS)?.id).toBe(LTL.id);
  });

  it("falls back to the first style rather than breaking when the second is gone", () => {
    expect(resolveMix({ a: LTL.id, b: "deleted-style", blend: 0.5 }, BUILT_IN_PRESETS)?.id).toBe(LTL.id);
  });

  it("returns null when even the first style is gone, so the caller can recover", () => {
    expect(resolveMix({ a: "deleted-style", b: null, blend: 0 }, BUILT_IN_PRESETS)).toBeNull();
  });
});

describe("the user can read the mix back", () => {
  it("names both styles, their shares and a real cut rate", () => {
    const line = describeMix(LTL, RAW, 0.3, 100);
    expect(line).toContain(LTL.name);
    expect(line).toContain(RAW.name);
    expect(line).toContain("70%");
    expect(line).toContain("30%");
    expect(line).toMatch(/\d+ cuts a minute/);
  });

  it("says plainly when the slider is at an end", () => {
    expect(describeMix(LTL, RAW, 0, 100)).toBe(`All ${LTL.name}.`);
    expect(describeMix(LTL, RAW, 1, 100)).toBe(`All ${RAW.name}.`);
  });

  it("moves with the song's tempo rather than being copy", () => {
    expect(describeMix(LTL, RAW, 0.5, 80)).not.toBe(describeMix(LTL, RAW, 0.5, 160));
  });

  it("labels a chip short enough for a phone", () => {
    expect(mixLabel(LTL, null, 0.5)).toBe(LTL.name);
    expect(mixLabel(LTL, RAW, 0)).toBe(LTL.name);
    expect(mixLabel(LTL, RAW, 1)).toBe(RAW.name);
    expect(mixLabel(LTL, RAW, 0.3)).toContain("70/30");
  });
});

describe("the id is the one thing stored", () => {
  // A mix survives a reload because the chosen cut is saved as a plain string
  // either way. That only holds if the id reads back exactly.
  it("round-trips every pair at every whole percentage", () => {
    for (const a of BUILT_IN_PRESETS) {
      for (const b of BUILT_IN_PRESETS) {
        if (a.id === b.id) continue;
        for (const pct of [1, 7, 25, 50, 62, 99]) {
          const spec = { a: a.id, b: b.id, blend: pct / 100 };
          expect(parseMixId(idOf(spec))).toEqual(spec);
        }
      }
    }
  });

  it("reads a single style back as a single style", () => {
    expect(specOf("larger-than-life")).toEqual({ a: "larger-than-life", b: null, blend: 0 });
    expect(parseMixId("larger-than-life")).toBeNull();
  });

  it("reduces an id at either end to the parent style, not a mix", () => {
    // Otherwise the registry would see `mix:a+b@0` where the user chose a.
    expect(idOf({ a: "one", b: "two", blend: 0 })).toBe("one");
    expect(idOf({ a: "one", b: "two", blend: 1 })).toBe("two");
    expect(isMixId(idOf({ a: "one", b: "two", blend: 0 }))).toBe(false);
  });

  it("drops a second style that is the same as the first", () => {
    expect(idOf({ a: "one", b: "one", blend: 0.5 })).toBe("one");
  });

  it("refuses a malformed id rather than guessing at it", () => {
    // A half-read mix would silently re-cut the film, so null is the only
    // honest answer.
    for (const bad of ["mix:", "mix:a", "mix:a+b", "mix:a+b@", "mix:a+b@abc", "mix:a+b@101", "mix:a+b+c@50", "mix:a@50"]) {
      expect(parseMixId(bad)).toBeNull();
    }
  });

  it("keeps order, because A+B at 30% is a different reading of B+A at 70%", () => {
    expect(mixId("a", "b", 0.3)).not.toBe(mixId("b", "a", 0.3));
    expect(parseMixId(mixId("a", "b", 0.3))).toEqual({ a: "a", b: "b", blend: 0.3 });
  });

  it("resolves a stored id to the same preset the slider made", () => {
    const [a, b] = BUILT_IN_PRESETS;
    const spec = { a: a.id, b: b.id, blend: 0.62 };
    const fromSlider = mixPresets(a, b, 0.62);
    const fromId = resolveMix(parseMixId(idOf(spec))!, BUILT_IN_PRESETS);
    expect(fromId).toEqual(fromSlider);
  });
});
