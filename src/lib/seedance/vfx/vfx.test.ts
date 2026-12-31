import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { direct } from "../direction/director";
import { maxFlashesPerSecond } from "../direction/qc";
import { EDM, POP } from "../direction/director.test.helpers";
import { mixPresets } from "../create/mix";
import { BUILT_IN_PRESETS, RETIRED_PRESETS, builtInById } from "../presets/library";
import { DIRECTOR_STYLES } from "../presets/directors";
import { lookAt, missingCoverage, reportClip, type ClipLook, type ShotLook } from "./look";
import { countTechniques, levelAt, planVfx, recipeFromWords, tierOf } from "./plan";
import { specOf } from "./recipe";
import { VFX_STYLES, vfxStyleById } from "./styles";
import { TECHNIQUES, canRender, capabilityGaps, techniqueById, techniquesFromWords } from "./techniques";

const registry = JSON.parse(readFileSync(join(process.cwd(), "tools/studio-bridge/vfx/registry.json"), "utf8")) as { effects: { id: string; fallback: string | null }[]; transitions: { id: string }[] };
const EFFECTS = new Set(registry.effects.map((e) => e.id));
const JOINS = new Set(registry.transitions.map((e) => e.id));

const cut = (id: string, s = POP, title = "Night Drive") => {
  const preset = vfxStyleById(id)!;
  return { preset, d: direct({ map: s.map, preset, title, aspectRatio: "16:9", lines: s.lines }) };
};
const plan = (id: string, s = POP, extra: Partial<Parameters<typeof planVfx>[0]> = {}, title = "Night Drive") => {
  const { preset, d } = cut(id, s, title);
  return planVfx({ edl: d.edl, map: s.map, recipe: preset.vfxStyle!.recipe, words: { title, hook: "Night" }, ...extra });
};
const LOOK: ShotLook = { person: 0.9, size: "medium", faces: 1, steady: true, dark: true, shine: true, move: 0.4, role: "performance", warm: 0 };

describe("the collection", () => {
  it("is the owner's 30 styles, with the first eight gone from every list", () => {
    expect(VFX_STYLES).toHaveLength(30);
    const names = ["Riot Frame", "Out of Frame", "Chrome Havoc", "Phantom Pressure", "Detonation Theory", "Signal Damage", "Iced Out Illusions", "Floating Assets", "Neon Velocity", "Clone Theory", "Cashfall Cinema", "Wallbreak Typography", "Nightwatch Protocol", "Concrete Atmosphere", "Laser Grid Lock", "Streetframe Collage", "Urban Reality Shift", "Emberstorm", "Velvet Suspension", "Liquid Reverie", "Memory in Motion", "Halo Drift", "Frozen in Motion", "Afterglow Film", "Scribble Warfare", "Dimension Type", "Prism Collision", "Reality Rip", "Particle Invasion", "Meltdown Morph"];
    expect(VFX_STYLES.map((s) => s.name)).toEqual(names);
    expect(RETIRED_PRESETS).toHaveLength(8);
    const listed = new Set(BUILT_IN_PRESETS.map((p) => p.id));
    for (const p of RETIRED_PRESETS) {
      expect(listed.has(p.id)).toBe(false);
      expect(builtInById(p.id)?.name).toBe(p.name); // saved work still opens
    }
  });

  it("leaves the music video director styles alone", () => {
    expect(DIRECTOR_STYLES).toHaveLength(32);
    expect(BUILT_IN_PRESETS.slice(30)).toEqual(DIRECTOR_STYLES);
    for (const p of DIRECTOR_STYLES) expect(p.vfxStyle).toBeUndefined();
  });

  it("says what is on screen, in its own words, with every part of the specification filled in", () => {
    const seen = new Set<string>();
    for (const p of VFX_STYLES) {
      const v = p.vfxStyle!;
      expect(v.sees.length, p.id).toBeGreaterThan(70);
      expect(v.sees, p.id).not.toMatch(/immersive|stunning|atmosphere|cinematic experience|next level/i);
      expect(seen.has(v.sees)).toBe(false);
      seen.add(v.sees);
      expect(v.signature.length, p.id).toBeGreaterThan(0);
      const spec = specOf(v.recipe);
      expect(spec.length).toBeGreaterThanOrEqual(24);
      for (const row of spec) expect(row.value.trim().length, `${p.id} ${row.label}`).toBeGreaterThan(8);
    }
  });

  it("covers rap, trap, drill and slow R&B, and does not put every style in the glitch corner", () => {
    const with_ = (re: RegExp) => VFX_STYLES.filter((p) => p.genres.some((g) => re.test(g))).length;
    expect(with_(/hardcore rap/)).toBeGreaterThanOrEqual(5);
    expect(with_(/trap/)).toBeGreaterThanOrEqual(6);
    expect(with_(/drill/)).toBeGreaterThanOrEqual(5);
    expect(with_(/r&b/)).toBeGreaterThanOrEqual(6);
    const signatures = VFX_STYLES.map((p) => p.vfxStyle!.signature.join("+"));
    expect(new Set(signatures).size).toBe(30);
  });
});

describe("the technique system", () => {
  it("only promises effects the PC's compositor really has", () => {
    expect(new Set(TECHNIQUES.map((t) => t.id)).size).toBe(TECHNIQUES.length);
    for (const t of TECHNIQUES) {
      for (const e of t.effects) expect(EFFECTS.has(e.id), `${t.id} → ${e.id}`).toBe(true);
      for (const j of t.joins ?? []) expect(JOINS.has(j), `${t.id} → ${j}`).toBe(true);
      if (t.instead) expect(canRender(techniqueById(t.instead)!), `${t.id} falls back to ${t.instead}`).toBe(true);
      for (const p of t.pairs) expect(techniqueById(p), `${t.id} pairs with ${p}`).toBeTruthy();
      if (t.status !== "works") expect(t.limit?.length, t.id).toBeGreaterThan(10);
    }
    // And nothing the compositor can do is unknown to the studio.
    const known = new Set(TECHNIQUES.flatMap((t) => [...t.effects.map((e) => e.id), ...(t.joins ?? [])]));
    const fallbacks = new Set(registry.effects.map((e) => e.fallback).filter(Boolean));
    for (const id of [...EFFECTS, ...JOINS]) expect(known.has(id) || fallbacks.has(id), `${id} has no technique`).toBe(true);
  });

  it("names what is not built yet, and no recipe uses it", () => {
    const gaps = capabilityGaps().map((g) => g.name).join(" ");
    expect(gaps).toMatch(/Seamless Set Extension/);
    expect(gaps).toMatch(/Object Removal/);
    for (const p of VFX_STYLES) {
      const r = p.vfxStyle!.recipe;
      for (const id of [...r.steps.map((s) => s.technique), ...r.joins]) expect(canRender(techniqueById(id)!), `${p.id} → ${id}`).toBe(true);
      for (const id of r.joins) expect(techniqueById(id)!.joins?.length, `${p.id} joins with ${id}`).toBeTruthy();
    }
  });

  it("understands a request in plain words, and a no", () => {
    const ids = (t: string) => techniquesFromWords(t).map((x) => x.id);
    expect(ids("put lightning on me and sparks when the snare hits")).toEqual(["voltage-skin-wrap", "spark-shower"]);
    expect(ids("make my chain sparkle, no glitch please")).toEqual(["jewelry-sparkle"]);
    expect(ids("just cut it on the beat")).toEqual([]);
    expect(recipeFromWords("make it nice")).toBeNull();
    expect(recipeFromWords("smoke and rain")!.steps.map((s) => s.technique)).toEqual(["smoke-pass", "weather-rain"]);
  });
});

describe("planning effects onto a cut", () => {
  for (const s of VFX_STYLES) {
    it(`${s.name}: recognisable, restrained, in time and flash-safe`, () => {
      for (const song of [POP, EDM]) {
        const { preset, d } = cut(s.id, song);
        const p = planVfx({ edl: d.edl, map: song.map, recipe: preset.vfxStyle!.recipe, look: () => LOOK, words: { title: "Night Drive", hook: "Night" } });
        const used = new Set(countTechniques(p.edl).map((x) => x.id));
        for (const sig of preset.vfxStyle!.recipe.steps.filter((x) => x.role === "signature")) expect(used.has(sig.technique), `${s.id} never used ${sig.technique}`).toBe(true);
        expect(maxFlashesPerSecond(p.edl)).toBeLessThanOrEqual(3);
        // The cut itself is untouched.
        expect(p.edl.events.map((e) => [e.atSec, e.durSec, e.slot, e.inSec])).toEqual(d.edl.events.map((e) => [e.atSec, e.durSec, e.slot, e.inSec]));
        for (const e of p.edl.events) {
          const own = new Set((e.vfx ?? []).map((u) => u.technique));
          const loud = [...own].filter((id) => techniqueById(id)!.id !== "analog-finish" && techniqueById(id)!.layer !== "film");
          expect(loud.length, `${s.id} ${e.id}`).toBeLessThanOrEqual(preset.vfxStyle!.recipe.maxPerShot);
          for (const u of e.vfx ?? []) {
            expect(u.fromSec).toBeGreaterThanOrEqual(0);
            expect(u.toSec).toBeLessThanOrEqual(e.durSec + 0.001);
            expect(u.toSec).toBeGreaterThan(u.fromSec);
          }
          if (e.vfxIn) expect(e.transitionIn!.durSec).toBeLessThanOrEqual(e.durSec);
        }
      }
    });
  }

  it("casts by the shot: a hit from the body needs a body that moves, a moving lamp wants a held face", () => {
    const on = (look: ShotLook) => new Set(VFX_STYLES.flatMap((s) => countTechniques(plan(s.id, EDM, { look: () => look }).edl).map((x) => x.id)));
    const still = on({ ...LOOK, move: 0.1 });
    const dance = on({ ...LOOK, move: 0.8 });
    expect(still.has("body-impact")).toBe(false);
    expect(dance.has("body-impact")).toBe(true);
    expect(still.has("relight-sweep")).toBe(true);
  });

  it("keeps its strongest tricks rare, counts one idea once, and plans nothing this PC has no model for", () => {
    for (const s of VFX_STYLES) {
      const p = plan(s.id, EDM, { look: () => ({ ...LOOK, move: 0.5 }) });
      const n = (id: string) => countTechniques(p.edl).find((x) => x.id === id)?.times ?? 0;
      const songs = Math.max(1, EDM.map.durationSec / 90);
      expect(n("dolly-zoom"), s.id).toBeLessThanOrEqual(Math.round(songs));
      expect(n("body-impact"), s.id).toBeLessThanOrEqual(Math.round(3 * songs));
      const without = plan(s.id, EDM, { look: () => LOOK, cannot: ["depth-map", "joint-track"] });
      for (const id of ["relight-sweep", "rack-focus", "depth-haze", "dolly-zoom", "hand-light"]) expect(countTechniques(without.edl).some((x) => x.id === id), `${s.id} ${id}`).toBe(false);
    }
  });

  it("hides a cut inside the move when two cameras already travel the same way, and never claims it when they do not", () => {
    const go = (t?: [number, number, number]) => countTechniques(plan("afterglow-film", POP, { look: () => ({ ...LOOK, ...(t ? { travel: t } : {}) }) }).edl).find((x) => x.id === "camera-matched-cut")?.times ?? 0;
    expect(go([0.3, 0, 0])).toBeGreaterThan(0);
    expect(go([0.01, 0, 0])).toBe(0);
    expect(go()).toBe(0);
  });

  it("leaves shots alone on purpose", () => {
    const p = plan("detonation-theory", POP, { look: () => LOOK });
    expect(p.clean).toBeGreaterThan(p.edl.events.length * 0.2);
  });

  it("gives the same plan for the same song, and a different one for another", () => {
    expect(plan("riot-frame").decisions).toEqual(plan("riot-frame").decisions);
    expect(plan("riot-frame").decisions).not.toEqual(plan("riot-frame", EDM).decisions);
  });

  it("never freezes or covers a lip-synced line", () => {
    for (const s of ["frozen-in-motion", "riot-frame", "chrome-havoc", "streetframe-collage"]) {
      const used = countTechniques(plan(s, POP, { sings: () => true }).edl).map((x) => x.id);
      for (const bad of ["time-freeze", "ghostframe-stutter", "chrome-body", "cutout-collage", "shatterframe-detonation"]) expect(used).not.toContain(bad);
    }
  });

  it("says so when the footage cannot carry a signature", () => {
    const empty: ShotLook = { ...LOOK, person: 0, size: "none", role: "establishing", shine: false };
    const p = plan("iced-out-illusions", POP, { look: () => empty });
    expect(p.couldNot.find((c) => c.technique === "jewelry-sparkle")).toMatchObject({ why: "nothing in it shines", instead: "lens-sweep" });
    expect(countTechniques(p.edl).some((x) => x.id === "jewelry-sparkle")).toBe(false);
  });

  it("builds no lettering without words to build", () => {
    const p = plan("dimension-type", POP, { words: {} });
    expect(countTechniques(p.edl).some((x) => x.id === "scene-locked-type")).toBe(false);
    expect(p.couldNot[0].why).toMatch(/title or hook/);
    const q = plan("dimension-type", POP, { look: () => LOOK });
    expect(q.edl.events.flatMap((e) => e.vfx ?? []).find((u) => u.id === "scene-type")!.params!.text).toBe("NIGHT DRIVE");
  });

  it("never folds a face in half, and keeps every glitchy filter out when they said no glitches", () => {
    const folds = (faces: number) => plan("chrome-havoc", POP, { look: () => ({ ...LOOK, faces }) }).edl.events.flatMap((e) => e.fx).filter((f) => f.id === "mirror").length;
    expect(folds(1)).toBe(0);
    expect(folds(0)).toBeGreaterThan(0);
    const p = plan("signal-damage", POP, { look: () => LOOK, banned: ["signal-corruption"] });
    expect(p.edl.events.flatMap((e) => e.fx).some((f) => ["glitch", "rgb-split", "pixelate"].includes(f.id))).toBe(false);
  });

  it("puts what the person asked for first, and what they refused nowhere", () => {
    const p = plan("velvet-suspension", POP, { look: () => LOOK, asked: ["weather-rain"], banned: ["silk-drift"] });
    const used = countTechniques(p.edl);
    expect(used.find((x) => x.id === "weather-rain")!.times).toBeGreaterThan(2);
    expect(used.some((x) => x.id === "silk-drift")).toBe(false);
  });

  it("mixes two recipes with exact ends", () => {
    const [a, b] = [vfxStyleById("detonation-theory")!, vfxStyleById("velvet-suspension")!];
    expect(mixPresets(a, b, 0).vfxStyle).toEqual(a.vfxStyle);
    expect(mixPresets(a, b, 1).vfxStyle).toEqual(b.vfxStyle);
    const ids = mixPresets(a, b, 0.5).vfxStyle!.recipe.steps.map((s) => s.technique);
    expect(ids).toContain("shockwave-punch-in");
    expect(ids).toContain("silk-drift");
  });
});

describe("reading the footage", () => {
  const n = 8;
  const row = (v: number) => Array(n).fill(v) as number[];
  const clip = (o: Partial<Record<Exclude<keyof ClipLook, "id" | "cuts">, number>> & { id: string }): ClipLook => ({
    id: o.id, durationSec: 4, step: 0.5, person: row((o.person as number) ?? 0), height: row((o.height as number) ?? 0), face: row((o.face as number) ?? 0), faces: row((o.faces as number) ?? 0), camera: row((o.camera as number) ?? 0.05), track: row((o.track as number) ?? 0.9),
    move: row((o.move as number) ?? 0.3), light: row((o.light as number) ?? 0.4), shine: row((o.shine as number) ?? 0), focus: row((o.focus as number) ?? 1), warm: row(0), cuts: [],
  });
  it("tells a close-up from a place from a detail", () => {
    expect(lookAt(clip({ id: "a", person: 0.9, height: 0.95, face: 0.4 }), 0, 2)).toMatchObject({ size: "close", role: "performance", steady: true });
    expect(lookAt(clip({ id: "b" }), 0, 2)).toMatchObject({ size: "none", role: "establishing" });
    expect(lookAt(clip({ id: "c", focus: 2.4, shine: 0.01 }), 0, 2)).toMatchObject({ role: "detail", shine: true });
    expect(lookAt(clip({ id: "d", person: 0.8, height: 0.7, move: 0.8, camera: 0.6 }), 0, 2)).toMatchObject({ role: "action", steady: false });
  });
  it("suggests only what a clip can carry and names what is missing", () => {
    const r = reportClip(clip({ id: "b", camera: 0.9 }));
    expect(r.suits).not.toContain("scene-locked-type");
    expect(r.avoid.join(" ")).toMatch(/camera moves too much/);
    const m = missingCoverage([clip({ id: "a", person: 0.9, height: 0.95, face: 0.2, faces: 1 })]);
    expect(m.map((x) => x.need).join(" ")).toMatch(/wide shot of the place.*close details/);
    expect(missingCoverage([])).toEqual([]);
  });
});

it("ships the compositor's own list", () => {
  expect(existsSync(join(process.cwd(), "tools/studio-bridge/vfx/compositor.py"))).toBe(true);
  expect(EFFECTS.size).toBeGreaterThanOrEqual(79);
});

describe("the signature carries the style", () => {
  const styles = VFX_STYLES.map((p) => p.id);
  // Owner, 2026-12-31: the effects were used too much and the quiet parts must stay calm. A signature that takes
  // over the picture is owed only where the song is loud enough to carry it.
  it("lands at least every fifteen seconds of the song that can carry it", () => {
    for (const id of styles) {
      const p = plan(id, POP, { look: () => LOOK });
      const lead = techniqueById(vfxStyleById(id)!.vfxStyle!.recipe.steps.find((s) => s.role === "signature")!.technique)!;
      const at = p.edl.events.filter((e) => e.vfx?.some((u) => u.technique === lead.id)).map((e) => e.atSec);
      const roomFor = POP.map.sections.filter((s) => { const t = tierOf(s.arousal); return lead.force <= (t === "quiet" ? 0.5 : t === "mid" ? 0.8 : 1); }).reduce((n, s) => n + s.endSec - s.startSec, 0);
      expect(at.length, id).toBeGreaterThanOrEqual(Math.max(2, Math.floor(roomFor / 15)));
    }
  });
  it("goes to the clear shot, not the one where the person is half seen", () => {
    const half: ShotLook = { ...LOOK, person: 0.45, faces: 0, size: "wide" };
    // Whatever the song is called: its name seeds the small choices, and must never decide this one.
    for (const title of ["Night Drive", "Weekend", "Go", "Blue", "Song", "a"]) {
      let clear = 0, dim = 0;
      const p = plan("out-of-frame", POP, { look: (e) => (e.slot % 2 === 0 ? LOOK : half) }, title);
      for (const e of p.edl.events) if (e.vfx?.some((u) => u.technique === "out-of-frame")) e.slot % 2 === 0 ? clear++ : dim++;
      expect(clear, title).toBeGreaterThan(dim * 3);
    }
  });
});

describe("black and white, asked for in words", () => {
  const said = "Fire circling me in the hook, glass breaking on the drop, everything else black and white";
  it("is a look over the whole film, with the effects still on top", () => {
    expect(techniquesFromWords(said).map((t) => t.id)).toContain("black-white-world");
    const r = recipeFromWords(said)!;
    const d = cut("emberstorm").d;
    const p = planVfx({ edl: d.edl, map: POP.map, recipe: r, look: () => LOOK, words: {} });
    const main = p.edl.events.filter((e) => !e.layer);
    expect(main.every((e) => e.vfx?.some((u) => u.technique === "black-white-world" && u.intensity >= 0.9))).toBe(true);
    expect(p.edl.events.some((e) => e.vfx?.some((u) => u.technique === "fireline-orbit"))).toBe(true);
  });
  it("keeps the performer in colour when that is what was said, and the room only where nobody is", () => {
    expect(techniquesFromWords("only the singer in colour").map((t) => t.id)).toEqual(["colour-isolate"]);
    expect(techniquesFromWords("no black and white")).toEqual([]);
  });
  it("asking for it takes nothing away from the style it is added to", () => {
    const base = plan("emberstorm", POP, { look: () => LOOK });
    const with_ = plan("emberstorm", POP, { look: () => LOOK, asked: ["black-white-world"] });
    const n = (p: typeof base) => p.edl.events.reduce((a, e) => a + (e.vfx ?? []).filter((u) => u.technique !== "black-white-world").length, 0);
    expect(n(with_)).toBeGreaterThanOrEqual(n(base) - 1);
  });
});

describe("the edit follows the song", () => {
  const quietAt = (map: typeof POP.map, sec: number) => tierOf(levelAt(map, sec)) === "quiet";
  it("keeps quiet parts slow and calm, and saves what hits for the loud ones, in every style", () => {
    for (const s of VFX_STYLES) for (const song of [POP, EDM]) {
      const { edl } = plan(s.id, song, { look: () => LOOK });
      for (const e of edl.events) {
        if (!quietAt(song.map, e.atSec + Math.min(0.5, e.durSec / 2)) || song.map.events.some((d) => d.kind === "drop" && Math.abs(d.atSec - e.atSec) < 0.5)) continue;
        if (e.vfxIn) expect(techniqueById(e.vfxIn.technique)!.force, `${s.id} joins at ${e.atSec}`).toBeLessThanOrEqual(0.3);
        for (const u of e.vfx ?? []) expect(techniqueById(u.technique)!.force, `${s.id} ${u.technique} at ${e.atSec}`).toBeLessThanOrEqual(0.7);
        for (const f of e.fx) expect(["slow-push", "handheld-drift", "optical-flow-slowmo", "frame-blend"], `${s.id} at ${e.atSec}`).toContain(f.id);
      }
    }
  });
  it("uses at least four kinds of transition in a song, and never the same one twice running", () => {
    for (const s of VFX_STYLES) {
      const used = plan(s.id, POP, { look: () => LOOK }).edl.events.flatMap((e) => (e.vfxIn ? [e.vfxIn.technique] : []));
      expect(new Set(used).size, s.id).toBeGreaterThanOrEqual(4);
      for (let i = 1; i < used.length; i++) expect(used[i], `${s.id}: ${used.join(", ")}`).not.toBe(used[i - 1]);
    }
  });
  it("hears a verse that climbs: quiet at its start, loud at its end", () => {
    const map = { ...POP.map, energyCurve: POP.map.bars.map((_, i) => i / POP.map.bars.length) };
    const v = map.sections.find((x) => x.label === "verse")!;
    const flat = map.sections.map((x) => ({ ...x, arousal: 0.6 }));
    expect(levelAt({ ...map, sections: flat }, map.durationSec - 3)).toBeGreaterThan(levelAt({ ...map, sections: flat }, v.startSec + 1) + 0.3);
    expect(levelAt(POP.map, v.startSec + 1)).toBe(v.arousal); // no curve to read: the section speaks for itself
  });
  it("understands the collage glitch by name", () => {
    expect(techniquesFromWords("pieces of the next shot glitch together").map((t) => t.id)).toContain("collage-glitch");
    expect(techniquesFromWords("a paper collage").map((t) => t.id)).toEqual(["cutout-collage"]);
  });
});
