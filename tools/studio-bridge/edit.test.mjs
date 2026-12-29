// The edit renderer's arithmetic, without ffmpeg. edit-smoke.mjs is the real
// render; this is what makes sure a refactor cannot quietly move a cut off the
// beat, let a fourth flash into a second, or drop a technique the catalog
// promises.

import { describe, expect, it } from "vitest";
import { TECHNIQUES } from "../../src/lib/seedance/fx/catalog.ts";
import {
  barrelZoom,
  eventFilters,
  FLASH,
  flashBudget,
  FPS,
  finishGraph,
  joinGraph,
  joinPlan,
  startSooner,
  strobePulses,
  SUPPORTED,
  timeline,
  TRANSITIONS,
  withinBudget,
} from "./edit.mjs";

const ev = (id, atSec, durSec, extra = {}) => ({
  id,
  atSec,
  durSec,
  slot: 0,
  inSec: 0,
  fx: [],
  composition: "medium",
  reason: "test",
  ...extra,
});

const edlOf = (events, extra = {}) => ({
  version: 1,
  title: "t",
  durationSec: events.at(-1).atSec + events.at(-1).durSec,
  aspectRatio: "16:9",
  fps: 24,
  presetId: "p",
  presetVersion: 1,
  renderingStyle: "cinematic",
  seed: 1,
  events,
  grades: [],
  overlays: [],
  text: [],
  ...extra,
});

/**
 * Structural check of a filter graph: quotes close, brackets balance, and every
 * stream label is made before it is used and used exactly once — the mistakes
 * that ffmpeg reports only as "Invalid argument" or a graph that never ends.
 */
function wellFormed(graph, sources = /^\d+:v$/) {
  expect((graph.match(/'/g) ?? []).length % 2, "unclosed quote").toBe(0);
  const made = new Map();
  // Statements end at any ';' outside quotes. Lyrics never reach a graph (they
  // travel in files), so a ';' in a lyric cannot confuse this.
  const statements = graph.replace(/'[^']*'/g, (m) => m.replaceAll(";", ",")).split(";").map((x) => x.trim());
  for (const stmt of statements) {
    const bare = stmt.replace(/'[^']*'/g, "''");
    let depth = 0;
    for (const ch of stmt) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      expect(depth).toBeGreaterThanOrEqual(0);
    }
    expect(depth, `unbalanced parentheses in: ${stmt}`).toBe(0);
    const ins = [...(/^((?:\[[^\]]+\])*)/.exec(bare)?.[1] ?? "").matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    const outs = [...(/((?:\[[^\]]+\])+)$/.exec(bare)?.[1] ?? "").matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    for (const l of ins) {
      if (sources.test(l)) continue;
      expect(made.has(l), `label [${l}] used before it is made`).toBe(true);
      expect(made.get(l), `label [${l}] used twice`).toBe(false);
      made.set(l, true);
    }
    for (const l of outs) {
      expect(made.has(l), `label [${l}] made twice`).toBe(false);
      made.set(l, false);
    }
  }
  // Exactly the declared outputs are left unconsumed.
  return [...made].filter(([, used]) => !used).map(([l]) => l);
}

describe("SUPPORTED covers the catalog", () => {
  const post = TECHNIQUES.filter((t) => t.realisation === "post").map((t) => t.id);

  it("implements every post technique in the catalog", () => {
    const missing = post.filter((id) => !SUPPORTED.includes(id));
    expect(missing).toEqual([]);
  });

  it("claims nothing the catalog does not list as post", () => {
    expect(SUPPORTED.filter((id) => !post.includes(id))).toEqual([]);
  });

  it("every post transition has a recipe and every recipe is a transition", () => {
    const transitions = TECHNIQUES.filter((t) => t.category === "transition" && t.realisation === "post").map((t) => t.id);
    expect(Object.keys(TRANSITIONS).sort()).toEqual(transitions.sort());
  });

  it("the flash table matches the catalog's flash numbers", () => {
    const flashing = Object.fromEntries(TECHNIQUES.filter((t) => t.flash > 0).map((t) => [t.id, t.flash]));
    expect(FLASH).toEqual(flashing);
  });
});

describe("the join keeps every cut on the song clock", () => {
  // Deliberately awkward times: fractions of a frame, a transition straight
  // after another, and hard cuts mixed in.
  const events = [
    ev("a", 0, 1.23),
    ev("b", 1.23, 2.01, { transitionIn: { id: "dissolve", durSec: 0.5 } }),
    ev("c", 3.24, 0.75, { transitionIn: { id: "whip-pan", durSec: 0.3 } }),
    ev("d", 3.99, 2.5),
    ev("e", 6.49, 1.51, { transitionIn: { id: "film-burn", durSec: 2 } }),
    ev("f", 8, 2),
  ];
  const edl = edlOf(events);
  const tl = timeline(edl);

  it("event lengths tile the film exactly, in whole frames", () => {
    expect(tl.frames).toBe(240);
    expect(tl.events.reduce((t, e) => t + e.frames, 0)).toBe(tl.frames);
    tl.events.forEach((e, i) => expect(e.start).toBe(i === 0 ? 0 : Math.round(events[i].atSec * FPS)));
  });

  it("each xfade starts at the incoming event's start on the song", () => {
    const plan = joinPlan(tl).filter((g) => g.xfade);
    // 1.23 s is frame 29.52 → 30; 3.24 → 77.76 → 78; 6.49 → 155.76 → 156.
    expect(plan.map((g) => g.xfade.offsetSec)).toEqual([30 / 24, 78 / 24, 156 / 24]);
    for (const g of plan) expect(Math.abs(g.xfade.offsetSec - events[g.events[0]].atSec)).toBeLessThanOrEqual(0.5 / FPS);
  });

  it("the outgoing event carries exactly the transition as its handle, clamped to the incoming event", () => {
    expect(tl.events.map((e) => e.handle)).toEqual([12, 7, 0, 36, 0, 0]);
    // film-burn asked for 2 s on a 1.51 s event: it must finish before the next cut.
    expect(tl.events[4].transIn).toEqual({ id: "film-burn", frames: 36 });
  });

  it("the join graph is well formed and trims to the song's length", () => {
    const g = joinGraph(tl);
    expect(wellFormed(g)).toEqual(["vout"]);
    expect(g).toContain("xfade=transition=fade:duration=0.5:offset=1.25");
    expect(g).toContain("xfade=transition=slideleft:duration=0.2917:offset=3.25");
    expect(g).toContain(`trim=end_frame=240`);
  });

  it("an unknown transition becomes a hard cut with a warning, never a crash", () => {
    const t = timeline(edlOf([ev("a", 0, 1), ev("b", 1, 1, { transitionIn: { id: "true-morph", durSec: 0.5 } })]));
    expect(t.events[1].transIn).toBeNull();
    expect(t.warnings.join(" ")).toMatch(/true-morph/);
  });
});

describe("flash safety", () => {
  it("drops the fourth flash inside one second", () => {
    const events = [
      ev("a", 0, 2, {
        fx: [
          { id: "flash-frame", intensity: 1, fromSec: 0.1 },
          { id: "invert-flash", intensity: 1, fromSec: 0.3 },
          { id: "light-burst", intensity: 1, fromSec: 0.4, toSec: 0.6 },
          { id: "flash-frame", intensity: 1, fromSec: 0.7 },
        ],
      }),
      // Outside the second: must survive.
      ev("b", 2, 1, { fx: [{ id: "flash-frame", intensity: 1, fromSec: 0.5 }] }),
    ];
    const { edl, warnings, flashes } = flashBudget(edlOf(events));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/flash-frame.*dropped/);
    expect(edl.events[0].fx.map((f) => f.id)).toEqual(["flash-frame", "invert-flash", "light-burst"]);
    expect(edl.events[1].fx).toHaveLength(1);
    expect(withinBudget(flashes)).toBe(true);
  });

  it("an over-budget flash transition becomes a dissolve of the same length", () => {
    const events = [
      ev("a", 0, 0.5, { fx: [{ id: "strobe", intensity: 1, fromSec: 0, toSec: 0.5 }] }),
      ev("b", 0.5, 0.25, { fx: [{ id: "flash-frame", intensity: 1 }] }),
      ev("c", 0.75, 1.25, { transitionIn: { id: "flash-white", durSec: 0.25 } }),
    ];
    const { edl, warnings } = flashBudget(edlOf(events));
    // Strobe pulses on frames 0 and 8, the flash frame on 12: three in the first
    // second already. flash-white peaks on frame 21 and would be the fourth.
    expect(edl.events[2].transitionIn).toEqual({ id: "dissolve", durSec: 0.25 });
    expect(warnings[0]).toMatch(/flash-white.*dissolve/);
  });

  it("a strobe never pulses faster than 3 Hz and counts every pulse", () => {
    const pulses = strobePulses(0, 4, 1);
    expect(pulses.length).toBe(12);
    for (let i = 1; i < pulses.length; i++) expect(pulses[i] - pulses[i - 1]).toBeGreaterThanOrEqual(FPS / 3);
    expect(withinBudget(pulses)).toBe(true);
    expect(withinBudget([...pulses, 30])).toBe(false);
  });
});

describe("event graphs", () => {
  const ctx = { W: 832, H: 480, frames: 48, handle: 0, uid: "e1" };

  it("a ramp is one exact setpts curve", () => {
    const out = eventFilters(ev("r", 0, 2, { speed: { kind: "ramp", from: 0.5, to: 2 } }), ctx);
    expect(wellFormed(out.graph)).toEqual(["out"]);
    // r(τ) = 0.5 + 0.75τ over 2 s: the inverse of S(τ) = 0.5τ + 0.375τ².
    expect(out.graph).toContain("setpts='(sqrt(max(0,0.25+2*0.75*T))-0.5)/0.75/TB'");
    // Average rate 1.25 over 2 s = 2.5 s of source (+1 frame of margin).
    expect(out.timing.sourceFrames).toBe(61);
    expect(out.inputs[0].needSec).toBeCloseTo(61 / 24);
  });

  it("a lens bend is made first and its black rim cropped after, never the other way round", () => {
    for (const id of ["fisheye", "lens-distortion"]) {
      const g = eventFilters(ev("b", 0, 2, { fx: [{ id, intensity: 0.7 }] }), ctx).graph;
      const bend = g.indexOf("lenscorrection");
      expect(bend).toBeGreaterThan(-1);
      expect(g.indexOf("perspective", bend)).toBeGreaterThan(bend);
    }
    for (const [k1, k2] of [[0.14, 0], [0.52, 0.12]]) {
      const s = 1 / barrelZoom(k1, k2);
      expect(s * (1 + k1 * s * s + k2 * s ** 4)).toBeLessThanOrEqual(1);
    }
  });

  it("a stutter loops its slice and then plays on from where the slice ended", () => {
    const out = eventFilters(ev("s", 0, 2, { stutter: { sliceSec: 0.125, repeats: 3 } }), ctx);
    expect(wellFormed(out.graph)).toEqual(["out"]);
    expect(out.graph).toContain("loop=loop=2:size=3:start=0");
    expect(out.graph).toContain("trim=start_frame=3:end_frame=");
    expect(out.timing).toMatchObject({ stutterFrames: 9, movingFrames: 39, freezeFrames: 0, frames: 48 });
  });

  it("a freeze holds the last frame, and absorbs the transition handle", () => {
    const out = eventFilters(ev("f", 0, 2, { freezeSec: 0.5 }), { ...ctx, handle: 6, transOut: { id: "dissolve", frames: 6 } });
    expect(wellFormed(out.graph)).toEqual(["out"]);
    expect(out.graph).toContain("tpad=stop_mode=clone:stop=18");
    expect(out.timing).toMatchObject({ movingFrames: 36, freezeFrames: 18, frames: 54 });
  });

  it("a take cut from a longer video starts sooner instead of freezing; a generated take never moves", () => {
    expect(startSooner(0.7, 0, 2.6)).toBe(0.7);
    expect(startSooner(0.7, 0.4, 0.3)).toBe(0.7);
    expect(startSooner(0.7, 0, 0.5)).toBe(0);
    expect(startSooner(0.7, 3, 0)).toBe(0);
    expect(startSooner(-0.2, 0, 2)).toBe(0);
  });

  it("plain playback extends into the handle instead of freezing", () => {
    const out = eventFilters(ev("p", 0, 2), { ...ctx, handle: 6 });
    expect(out.timing).toMatchObject({ movingFrames: 54, freezeFrames: 0, frames: 54 });
  });

  it("reverse, speed, layers and every fx produce well-formed graphs", () => {
    const fxIds = SUPPORTED.filter((id) => !TRANSITIONS[id]);
    const e = ev("x", 0, 2, {
      reverse: true,
      speed: { kind: "constant", rate: 0.5 },
      layer: { mode: "triptych", slots: [{ slot: 1, inSec: 0 }, { slot: 2, inSec: 1 }] },
      fx: fxIds.map((id) => ({ id, intensity: 0.7, fromSec: 0.2, toSec: 1.5 })),
    });
    const out = eventFilters(e, { ...ctx, transIn: { id: "whip-pan", frames: 7 } });
    expect(wellFormed(out.graph)).toEqual(["out"]);
    expect(out.graph).toContain("reverse");
    expect(out.graph).toContain("hstack=inputs=3");
    expect(out.inputs.map((i) => i.slot)).toEqual([0, 1, 2]);
    // Grades and overlays work inside an event too; text and layers say where they belong.
    expect(out.warnings.join(" ")).toMatch(/lyric-line.*edl\.text/);
  });

  it("split screen stacks vertically on a vertical film, panels summing to the frame", () => {
    const out = eventFilters(ev("v", 0, 1, { layer: { mode: "split-screen", slots: [{ slot: 1, inSec: 0 }] } }), { ...ctx, W: 480, H: 832, frames: 24 });
    expect(out.graph).toContain("vstack=inputs=2");
    expect(out.graph).toContain("scale=480:416");
  });
});

describe("finishing", () => {
  it("grades, overlays and all four text styles make one well-formed graph", () => {
    const edl = edlOf([ev("a", 0, 10)], {
      grades: [
        { fromSec: 0, toSec: 10, stack: [{ id: "cinematic-contrast", intensity: 0.5 }, { id: "bloom", intensity: 0.5 }] },
        { fromSec: 4, toSec: 6, stack: [{ id: "halation", intensity: 1 }, { id: "analog-video", intensity: 1 }] },
      ],
      overlays: [
        { id: "letterbox", intensity: 1, fromSec: 0, toSec: 10 },
        { id: "light-leak", intensity: 0.5, fromSec: 2, toSec: 5 },
        { id: "film-grain", intensity: 0.5, fromSec: 0, toSec: 10 },
      ],
      text: [
        { id: "1", style: "title-card", text: "Title: with 'quotes', commas; and 100%", fromSec: 0, toSec: 2, position: "center" },
        { id: "2", style: "lyric-line", text: "a lyric", fromSec: 2, toSec: 4, position: "lower" },
        { id: "3", style: "word-pop", text: "a b c", fromSec: 4, toSec: 6, position: "center", words: [{ atSec: 4, text: "a" }, { atSec: 4.5, text: "b" }, { atSec: 5, text: "c" }] },
        { id: "4", style: "kinetic-slide", text: "slide", fromSec: 6, toSec: 8, position: "upper" },
      ],
    });
    const fin = finishGraph(edl, { W: 832, H: 480, frames: 240, font: "font.ttf", hasAudio: true });
    expect(wellFormed(fin.graph, /^\d+:[va]$/).sort()).toEqual(["aout", "vout"]);
    // Text travels in files, so nothing in it can break the graph.
    expect(fin.graph).not.toContain("quotes");
    // (Wrapped to fit the frame, so compare with line breaks as spaces.)
    expect(Object.values(fin.files).join("|").replace(/\s+/g, " ")).toContain("Title: with 'quotes', commas; and 100%");
    expect(fin.graph.match(/drawtext=/g)).toHaveLength(6); // 3 lines + 3 popped words
    // Bars sit on top of the grain: letterbox is last in the overlay stack.
    expect(fin.graph.lastIndexOf("drawbox")).toBeGreaterThan(fin.graph.indexOf("noise="));
  });
});
