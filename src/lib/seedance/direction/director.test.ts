import { describe, expect, it } from "vitest";
import { TECHNIQUES, technique } from "../fx/catalog";
import { BUILT_IN_PRESETS, builtInById } from "../presets/library";
import { direct } from "./director";
import { sourceSec, validateEdl, MAX_FLASHES_PER_SEC } from "./edl";
import { offlineInterpretation } from "./lyrics";
import { enforceFlashBudget, maxFlashesPerSecond, qualityCheck } from "./qc";
import { EDM, POP } from "./director.test.helpers";

const run = (preset = BUILT_IN_PRESETS[0], s = POP, extra: Partial<Parameters<typeof direct>[0]> = {}) =>
  direct({ map: s.map, preset, title: "Test Song", aspectRatio: "16:9", lines: s.lines, interpretation: offlineInterpretation(s.lines), ...extra });

describe("every preset, on a pop song and an EDM track", () => {
  for (const preset of BUILT_IN_PRESETS) {
    for (const [name, s] of [["pop", POP], ["edm", EDM]] as const) {
      it(`${preset.id} × ${name}: valid, in sync, flash-safe, and good`, () => {
        const d = run(preset, s);
        // Coverage the GPU can actually make, and the board can hold.
        expect(d.slots.length).toBeLessThanOrEqual(24);
        for (const slot of d.slots) {
          expect(slot.durSec).toBeGreaterThanOrEqual(4 - 0.001);
          expect(slot.durSec).toBeLessThanOrEqual(15 + 0.001);
        }
        expect(d.slots.reduce((a, x) => a + x.durSec, 0)).toBeCloseTo(s.map.durationSec, 1);
        // The edit tiles the song exactly.
        const problems = validateEdl(d.edl, d.slots).filter((p) => p.kind === "error");
        expect(problems).toEqual([]);
        expect(maxFlashesPerSecond(d.edl)).toBeLessThanOrEqual(MAX_FLASHES_PER_SEC);
        // Every technique used is real and is a post technique.
        for (const ev of d.edl.events) {
          for (const f of ev.fx) expect(technique(f.id)?.realisation, f.id).toBe("post");
          if (ev.transitionIn) expect(technique(ev.transitionIn.id)?.category).toBe("transition");
        }
        const qc = qualityCheck({ edl: d.edl, map: s.map, preset, slots: d.slots, lines: s.lines });
        expect(qc.blocked).toBe(false);
        expect(qc.score, JSON.stringify({ axes: qc.axes, notes: qc.notes.slice(0, 6) })).toBeGreaterThanOrEqual(7.5);
        expect(d.treatment).toContain(preset.name);
      });
    }
  }
});

describe("the director's rules", () => {
  it("is reproducible for one song and different for another", () => {
    const a = run();
    const b = run();
    expect(JSON.stringify(a.edl)).toBe(JSON.stringify(b.edl));
    const c = run(BUILT_IN_PRESETS[0], POP, { title: "A Different Song" });
    expect(JSON.stringify(c.edl.events.map((e) => e.atSec))).not.toBe(JSON.stringify(a.edl.events.map((e) => e.atSec)));
  });

  it("cuts on every section change", () => {
    const d = run(BUILT_IN_PRESETS[2]);
    for (const s of POP.map.sections) expect(d.edl.events.some((e) => Math.abs(e.atSec - s.startSec) < 0.01), `${s.label} at ${s.startSec}`).toBe(true);
  });

  it("cuts the chorus faster than the verse", () => {
    const d = run(BUILT_IN_PRESETS[0]);
    const rate = (label: string) => {
      const secs = POP.map.sections.filter((s) => s.label === label);
      const n = d.edl.events.filter((e) => secs.some((s) => e.atSec >= s.startSec && e.atSec < s.endSec)).length;
      return n / secs.reduce((a, s) => a + s.endSec - s.startSec, 0);
    };
    expect(rate("chorus")).toBeGreaterThan(rate("verse"));
  });

  it("never changes the speed of a lip-synced shot", () => {
    for (const preset of BUILT_IN_PRESETS) {
      const d = run(preset);
      for (const ev of d.edl.events) {
        const s = d.slots[ev.slot];
        if (!s.sings || Math.abs(ev.inSec - (ev.atSec - s.startSec)) > 0.06) continue;
        expect(ev.speed, `${preset.id} ${ev.id}`).toBeUndefined();
        expect(ev.reverse).toBeFalsy();
        expect(ev.stutter).toBeUndefined();
      }
    }
  });

  it("honours the owner switching a technique off", () => {
    const d = run(BUILT_IN_PRESETS[3], EDM, { disabled: ["strobe", "light-burst", "flash-white", "punch-in", "motion-trail"] });
    const used = new Set(d.edl.events.flatMap((e) => [...e.fx.map((f) => f.id), e.transitionIn?.id ?? ""]));
    for (const id of ["strobe", "light-burst", "flash-white", "punch-in", "motion-trail"]) expect(used.has(id)).toBe(false);
  });

  it("follows the performance slider", () => {
    const share = (p: number) => {
      const d = run(BUILT_IN_PRESETS[0], POP, { performanceShare: p });
      return d.slots.filter((s) => s.composition === "performance" || s.composition === "concert").reduce((a, s) => a + s.durSec, 0) / POP.map.durationSec;
    };
    expect(share(0.9)).toBeGreaterThan(share(0.1) + 0.2);
  });

  it("gives every drop a move", () => {
    const d = run(BUILT_IN_PRESETS[3], EDM);
    const drops = EDM.map.events.filter((e) => e.kind === "drop");
    for (const dr of drops) expect(d.decisions.some((x) => Math.abs(x.atSec - dr.atSec) < 0.05)).toBe(true);
  });
});

describe("coverage", () => {
  it("never asks a clip for more footage than it has (a frozen last frame)", () => {
    for (const preset of BUILT_IN_PRESETS) {
      for (const s of [POP, EDM]) {
        const d = run(preset, s);
        d.edl.events.forEach((ev, i) => {
          const slot = d.slots[ev.slot];
          const handle = d.edl.events[i + 1]?.transitionIn?.durSec ?? 0;
          expect(ev.inSec + sourceSec(ev) + handle, `${preset.id} ${ev.id} slot ${ev.slot}`).toBeLessThanOrEqual(slot.durSec + 0.02);
        });
      }
    }
  });
});

describe("flash safety", () => {
  it("strips flashes down to three a second", () => {
    const d = run(BUILT_IN_PRESETS[3], EDM);
    const ev = d.edl.events[5];
    const crowded = { ...d.edl, events: d.edl.events.map((e) => (e.id === ev.id ? { ...e, fx: [...e.fx, ...[0, 0.1, 0.2, 0.3, 0.4].map((t) => ({ id: "flash-frame", intensity: 1, fromSec: t, toSec: t + 0.04 }))] } : e)) };
    expect(maxFlashesPerSecond(crowded)).toBeGreaterThan(3);
    const { edl, removed } = enforceFlashBudget(crowded);
    expect(maxFlashesPerSecond(edl)).toBeLessThanOrEqual(3);
    expect(removed.length).toBeGreaterThan(0);
  });
});

describe("the catalog", () => {
  it("has unique ids", () => {
    expect(new Set(TECHNIQUES.map((t) => t.id)).size).toBe(TECHNIQUES.length);
  });
  it("only asks the generator for things it describes", () => {
    for (const t of TECHNIQUES.filter((x) => x.realisation === "shoot")) expect(t.prompt, t.id).toBeTruthy();
  });
});

describe("the critic has teeth", () => {
  it("scores a cringe edit low: every beat cut, a transition on every cut, effects everywhere", () => {
    const preset = BUILT_IN_PRESETS[0];
    const good = run(preset);
    const beat = 60 / POP.map.bpm;
    const n = Math.floor(POP.map.durationSec / beat);
    const transitions = ["glitch-cut", "zoom-in", "whip-pan"];
    const events = Array.from({ length: n }, (_, i) => ({
      id: `b${i}`,
      atSec: Math.round(i * beat * 1000) / 1000,
      durSec: Math.round((i === n - 1 ? POP.map.durationSec - i * beat : beat) * 1000) / 1000,
      slot: good.slots[Math.min(good.slots.length - 1, Math.floor((i * beat) / 8))].index,
      inSec: 0.5,
      fx: [{ id: "camera-shake", intensity: 1, fromSec: 0, toSec: 0.3 }, { id: "rgb-split", intensity: 1 }, { id: "kaleidoscope", intensity: 1 }, { id: "glitch", intensity: 1 }],
      ...(i ? { transitionIn: { id: transitions[i % 1 === 0 ? 0 : 1], durSec: 0.2 } } : {}),
      composition: "performance" as const,
      reason: "every beat",
    }));
    const bad = { ...good.edl, events, grades: [{ fromSec: 0, toSec: 10, stack: [{ id: "neon", intensity: 1 }] }, ...Array.from({ length: 6 }, (_, i) => ({ fromSec: i * 20, toSec: i * 20 + 20, stack: [{ id: "monochrome", intensity: 1 }] }))] };
    const qc = qualityCheck({ edl: bad, map: POP.map, preset, slots: good.slots, lines: POP.lines });
    const goodQc = qualityCheck({ edl: good.edl, map: POP.map, preset, slots: good.slots, lines: POP.lines });
    expect(qc.score).toBeLessThan(6);
    expect(goodQc.score - qc.score).toBeGreaterThan(3);
    expect(qc.notes.some((x) => x.text.includes("every beat"))).toBe(true);
    expect(qc.axes.performer).toBeLessThan(5);
  });

  it("flags a cliché the song never asks for", () => {
    const preset = builtInById("larger-than-life")!;
    const d = run(preset);
    const slots = d.slots.map((s, i) => (i === 3 ? { ...s, action: "the artist throws stacks of cash at the camera" } : s));
    const qc = qualityCheck({ edl: d.edl, map: POP.map, preset, slots, lines: POP.lines });
    expect(qc.notes.some((x) => x.text.includes("cash"))).toBe(true);
  });

  it("flags a shot that just restates its lyric", () => {
    const preset = BUILT_IN_PRESETS[2];
    const d = run(preset);
    const target = d.slots.find((s) => POP.lines.some((l) => l.text.startsWith("we keep") && l.startSec >= s.startSec && l.startSec < s.startSec + s.durSec))!;
    const slots = d.slots.map((s) => (s.index === target.index ? { ...s, action: "people keep the lights on all night long" } : s));
    const qc = qualityCheck({ edl: d.edl, map: POP.map, preset, slots, lines: POP.lines });
    expect(qc.notes.some((x) => x.text.includes("literally"))).toBe(true);
  });
});
