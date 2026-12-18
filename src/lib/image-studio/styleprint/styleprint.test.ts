import { describe, expect, it } from "vitest";

import { FACET_IDS, type MixPart, type StyleSpec, type Styleprint } from "./types";
import { ANTI_COPY, applyEdit, clip, cleanSpec, diffSpec, emptySpec, restoreVersion, scrubSubject, specIsUsable, summarise, traits } from "./spec";
import { MODELS, availableModels, modelById, pickModel, sizeFor } from "./models";
import { PROOF_SUBJECTS, render } from "./render";
import { draftMix, draftMixName, explainMix, normaliseInfluence, planMix, setInfluence } from "./mix";

function spec(partial: Partial<Record<string, string>> = {}): StyleSpec {
  const s = emptySpec();
  for (const [k, v] of Object.entries(partial)) s.facets[k as keyof typeof s.facets] = v!;
  return s;
}

function style(id: string, name: string, facets: Record<string, string>, extra: Partial<Styleprint> = {}): Styleprint {
  return {
    id,
    ownerId: "u1",
    creator: "someone",
    name,
    description: "",
    category: "Photography",
    spec: spec(facets),
    version: 1,
    history: [],
    visibility: "public",
    origin: "analyzed",
    parents: [],
    previews: [],
    examples: [],
    uses: 0,
    favorites: 0,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...extra,
  };
}

// ----- the spec ------------------------------------------------------------

describe("cleanSpec", () => {
  it("keeps only the fourteen known facets", () => {
    const { spec: out } = cleanSpec({ facets: { lighting: "hard flash", nonsense: "ignored" } });
    expect(Object.keys(out.facets).sort()).toEqual([...FACET_IDS].sort());
    expect(out.facets.lighting).toBe("hard flash");
  });

  it("always carries the anti-copy negatives, even when they were edited away", () => {
    const { spec: out } = cleanSpec({ facets: {}, negative: ["text", "watermark"] });
    for (const rule of ANTI_COPY) expect(out.negative).toContain(rule);
    expect(out.negative).toContain("watermark");
  });

  it("does not duplicate an anti-copy rule the caller also sent", () => {
    const { spec: out } = cleanSpec({ negative: [ANTI_COPY[0], "text"] });
    expect(out.negative.filter((n) => n === ANTI_COPY[0])).toHaveLength(1);
  });

  it("caps a runaway facet and collapses whitespace", () => {
    const { spec: out } = cleanSpec({ facets: { mood: `a${"b".repeat(900)}` } });
    expect(out.facets.mood.length).toBeLessThanOrEqual(420);
    const { spec: two } = cleanSpec({ facets: { mood: "  tense\n\n  and   quiet " } });
    expect(two.facets.mood).toBe("tense and quiet");
  });

  it("never throws on rubbish", () => {
    expect(() => cleanSpec(null)).not.toThrow();
    expect(() => cleanSpec("a string")).not.toThrow();
    expect(cleanSpec(undefined).spec.facets.lighting).toBe("");
  });

  it("drops duplicate phrases case-insensitively", () => {
    const { spec: out } = cleanSpec({ positive: ["Film grain", "film grain", "vignette"] });
    expect(out.positive).toEqual(["Film grain", "vignette"]);
  });
});

describe("scrubSubject — the rule the app rests on", () => {
  it("removes the reference's wardrobe", () => {
    const r = scrubSubject("A woman in a red dress, lit by one hard flash");
    expect(r.text.toLowerCase()).not.toContain("dress");
    expect(r.text).toContain("hard flash");
    expect(r.removed.length).toBeGreaterThan(0);
  });

  it("removes the reference's location", () => {
    const r = scrubSubject("Shot at the red carpet, harsh frontal flash");
    expect(r.text.toLowerCase()).not.toContain("red carpet");
    expect(r.text.toLowerCase()).toContain("flash");
  });

  it("leaves a pure description of a look completely alone", () => {
    const look = "Single hard on-camera flash, abrupt falloff past two metres, clipped highlights";
    expect(scrubSubject(look).text).toBe(look);
    expect(scrubSubject(look).removed).toEqual([]);
  });

  it("tidies the punctuation a removal leaves behind", () => {
    const r = scrubSubject("Harsh flash, wearing a leather jacket, deep shadows");
    expect(r.text).not.toMatch(/,\s*,/);
    expect(r.text).not.toMatch(/^[,\s]/);
    expect(r.text).not.toMatch(/[,\s]$/);
  });

  it("is applied by cleanSpec, so a stored spec can never hold a subject", () => {
    const { spec: out, scrubbed } = cleanSpec({ facets: { subject: "A man in a tailored suit, caught mid-step" } });
    expect(out.facets.subject.toLowerCase()).not.toContain("suit");
    expect(out.facets.subject).toContain("mid-step");
    expect(scrubbed.length).toBeGreaterThan(0);
  });
});

describe("specIsUsable", () => {
  it("refuses a spec that barely read anything", () => {
    expect(specIsUsable(spec({ lighting: "hard flash" }))).toBe(false);
  });
  it("accepts four filled facets", () => {
    expect(specIsUsable(spec({ lighting: "hard flash", color: "cold", texture: "coarse grain", mood: "intrusive" }))).toBe(true);
  });
  it("does not count a facet of one or two characters as filled", () => {
    expect(specIsUsable(spec({ lighting: "a", color: "b", texture: "c", mood: "d", camera: "e" }))).toBe(false);
  });
});

describe("diffSpec and versioning", () => {
  const before = spec({ lighting: "soft window light", color: "warm", mood: "calm" });

  it("names only the facets that moved", () => {
    const after = spec({ lighting: "hard flash", color: "warm", mood: "calm" });
    expect(diffSpec(before, after).map((d) => d.facet)).toEqual(["lighting"]);
    expect(diffSpec(before, after)[0].before).toBe("soft window light");
  });

  it("applyEdit keeps the old version and bumps the number", () => {
    const after = spec({ lighting: "hard flash", color: "warm", mood: "calm" });
    const out = applyEdit({ spec: before, version: 1, history: [] }, after, "harder flash");
    expect(out.version).toBe(2);
    expect(out.history[0].v).toBe(1);
    expect(out.history[0].spec.facets.lighting).toBe("soft window light");
    expect(out.changed).toEqual(["lighting"]);
  });

  it("does not mint a version when nothing changed", () => {
    const out = applyEdit({ spec: before, version: 3, history: [] }, spec({ lighting: "soft window light", color: "warm", mood: "calm" }), "no-op");
    expect(out.version).toBe(3);
    expect(out.history).toHaveLength(0);
    expect(out.changed).toEqual([]);
  });

  it("restoreVersion brings an old spec back as a NEW version, losing nothing", () => {
    const v2 = applyEdit({ spec: before, version: 1, history: [] }, spec({ lighting: "hard flash", color: "warm", mood: "calm" }), "harder");
    const back = restoreVersion(v2, 1)!;
    expect(back.spec.facets.lighting).toBe("soft window light");
    expect(back.version).toBe(3);
    expect(back.history.find((h) => h.v === 2)?.spec.facets.lighting).toBe("hard flash");
  });

  it("restoreVersion returns null for a version that never existed", () => {
    expect(restoreVersion({ spec: before, version: 1, history: [] }, 99)).toBeNull();
  });
});

describe("summarise and traits", () => {
  it("summarise reads the defining facets in order", () => {
    const s = summarise(spec({ lighting: "hard flash", color: "cold cast", mood: "intrusive" }));
    expect(s.indexOf("hard flash")).toBeLessThan(s.indexOf("cold cast"));
  });
  it("traits takes the first clause of each facet", () => {
    const t = traits(spec({ lighting: "Harsh direct flash, unmodified, 1m away", color: "Cold shadows" }));
    expect(t[0].text).toBe("Harsh direct flash");
    expect(t).toHaveLength(2);
  });
});

// ----- models --------------------------------------------------------------

describe("the model registry", () => {
  it("every model declares its lane, dialect and limits", () => {
    for (const m of MODELS) {
      expect(m.ratios.length).toBeGreaterThan(0);
      expect(m.maxSide).toBeGreaterThan(255);
      expect(m.maxCount).toBeGreaterThan(0);
      expect(["local", "paid"]).toContain(m.lane);
      expect(["prose", "layered"]).toContain(m.dialect);
    }
  });

  // This asserted the opposite until 17 Dec 2026, locking in a belief that was
  // never measured: the free lane DOES carry references. The owner attached a
  // photo of himself, the route answered "Flux 2 Klein can't take a reference
  // image", and the picture came back as a stranger. tools/wangp-image resolves
  // each reference to a file for Flux and reports `refs: true`; the same prompt
  // and seed give a different picture with one than without.
  it("the free local lane carries reference images, because WanGP does", () => {
    const local = MODELS.filter((x) => x.lane === "local");
    expect(local.length).toBeGreaterThan(0);
    for (const m of local) expect(m.references).toBe(true);
  });

  it("every lane that is offered says whether it takes a reference", () => {
    for (const m of MODELS) expect(typeof m.references).toBe("boolean");
  });

  it("marks a lane not ready, with a reason, instead of hiding it", () => {
    const list = availableModels({ localUp: false, paidKeyed: true, paidAllowed: true });
    const local = list.find((m) => m.lane === "local")!;
    expect(local.ready).toBe(false);
    expect(local.why).toMatch(/WanGP/);
    expect(list).toHaveLength(MODELS.length);
  });

  // The owner's rule, 16 Dec 2026: a key is not permission to spend it. Every
  // paid model stays visible and stays off until ALLOW_PAID_IMAGES says so, and
  // the reason it gives names the switch rather than blaming a missing key.
  it("a paid model is off even with a key, until paid images are allowed", () => {
    const list = availableModels({ localUp: true, paidKeyed: true });
    const paid = list.filter((m) => m.lane === "paid");
    expect(paid.length).toBeGreaterThan(0);
    for (const m of paid) {
      expect(m.ready).toBe(false);
      expect(m.why).toMatch(/ALLOW_PAID_IMAGES/);
      expect(m.why).not.toMatch(/OPENROUTER_API_KEY/);
    }
    expect(list.filter((m) => m.ready).every((m) => m.lane === "local")).toBe(true);
  });

  it("pickModel never reaches a paid model without permission, even when nothing else can draw", () => {
    expect(pickModel("gemini-image", { localUp: false, paidKeyed: true })).toBeNull();
    expect(pickModel("gemini-image", { localUp: true, paidKeyed: true })?.id).toBe("flux2-klein");
  });

  it("pickModel falls back to anything that can actually draw", () => {
    expect(pickModel("flux2-klein", { localUp: false, paidKeyed: true, paidAllowed: true })?.lane).toBe("paid");
    expect(pickModel("flux2-klein", { localUp: true, paidKeyed: false })?.id).toBe("flux2-klein");
    expect(pickModel("nope", { localUp: false, paidKeyed: false })).toBeNull();
  });

  it("modelById is strict about unknown ids", () => {
    expect(modelById("gemini-image")?.lane).toBe("paid");
    expect(modelById("made-up")).toBeNull();
  });

  it("sizeFor rounds to 16 and never exceeds the model's longest side", () => {
    const a = sizeFor("16:9", 1024);
    expect(a.width).toBe(1024);
    expect(a.height % 16).toBe(0);
    expect(Math.max(a.width, a.height)).toBeLessThanOrEqual(1024);
    const bad = sizeFor("not-a-ratio", 1024);
    expect(bad).toEqual({ width: 1024, height: 1024 });
    const tall = sizeFor("9:21", 1024);
    expect(tall.height).toBe(1024);
    expect(tall.width).toBeGreaterThanOrEqual(256);
  });
});

// ----- rendering -----------------------------------------------------------

describe("render — the model seam", () => {
  const s = spec({
    lighting: "Single hard on-camera flash",
    color: "Cold shadows, clipped highlights",
    texture: "Coarse ISO 1600 grain",
    mood: "Intrusive and unguarded",
  });
  const prose = MODELS.find((m) => m.dialect === "prose")!;
  const layered = MODELS.find((m) => m.dialect === "layered")!;

  it("states the user's subject first, in both dialects", () => {
    const a = render({ prompt: "a man outside a luxury car at night", spec: s, model: prose });
    const b = render({ prompt: "a man outside a luxury car at night", spec: s, model: layered });
    expect(a.prompt.indexOf("a man outside a luxury car")).toBeLessThan(a.prompt.indexOf("flash"));
    expect(b.prompt.indexOf("a man outside a luxury car")).toBeLessThan(b.prompt.indexOf("flash"));
  });

  it("never drops the anti-copy rules", () => {
    const a = render({ prompt: "a dog", spec: s, model: prose });
    expect(a.negative).toContain(ANTI_COPY[0]);
    const b = render({ prompt: "a dog", spec: s, model: layered });
    // This model takes no negative field, so the rules must be in the prompt.
    expect(b.negative).toBe("");
    expect(b.prompt).toContain(ANTI_COPY[0]);
  });

  it("returns a negative prompt only for a model that takes one", () => {
    expect(render({ prompt: "x", spec: s, model: prose, negative: "text" }).negative).toContain("text");
    expect(render({ prompt: "x", spec: s, model: layered, negative: "text" }).negative).toBe("");
  });

  it("caps the prose style so a long spec cannot crowd out the subject", () => {
    const fat = emptySpec();
    for (const id of FACET_IDS) fat.facets[id] = `${id} ${"word ".repeat(40)}`.trim();
    const out = render({ prompt: "a cat", spec: fat, model: prose });
    expect(out.prompt.split(/\s+/).length).toBeLessThan(180);
    expect(out.prompt.startsWith("a cat")).toBe(true);
  });

  it("tells the model what an attached reference is for", () => {
    const out = render({ prompt: "a man", spec: s, model: layered, hasReference: true });
    expect(out.prompt).toMatch(/reference image is attached/i);
  });

  it("shows the blocks it will send, so the workspace never has to guess", () => {
    const out = render({ prompt: "a man", spec: s, model: layered });
    expect(out.blocks.map((b) => b.label)).toContain("Subject");
    expect(out.blocks.find((b) => b.label === "Subject")!.text).toBe("a man");
  });

  it("proves a style on three unrelated subjects", () => {
    expect(new Set(PROOF_SUBJECTS).size).toBe(3);
  });
});

// ----- mixing --------------------------------------------------------------

describe("influence arithmetic", () => {
  const parts = (...n: number[]): MixPart[] => n.map((influence, i) => ({ styleprintId: `s${i}`, influence }));

  it("always totals exactly 100", () => {
    for (const p of [parts(70, 30), parts(1, 1, 1), parts(33, 33, 33), parts(99, 1), parts(10, 20, 30, 40, 50)]) {
      expect(normaliseInfluence(p).reduce((a, x) => a + x.influence, 0)).toBe(100);
    }
  });

  it("never lets a part fall below the floor", () => {
    for (const x of normaliseInfluence(parts(99, 1))) expect(x.influence).toBeGreaterThanOrEqual(5);
  });

  it("caps the bench at five styles", () => {
    expect(normaliseInfluence(parts(20, 20, 20, 20, 20, 20))).toHaveLength(5);
  });

  it("moving one slider rebalances the others and keeps the total", () => {
    const out = setInfluence(parts(70, 30), "s0", 85);
    expect(out.find((p) => p.styleprintId === "s0")!.influence).toBe(85);
    expect(out.reduce((a, x) => a + x.influence, 0)).toBe(100);
  });

  it("keeps the other parts in proportion to each other", () => {
    const out = setInfluence(parts(50, 30, 20), "s0", 20);
    const a = out.find((p) => p.styleprintId === "s1")!.influence;
    const b = out.find((p) => p.styleprintId === "s2")!.influence;
    expect(a).toBeGreaterThan(b);
    expect(out.reduce((x, p) => x + p.influence, 0)).toBe(100);
  });

  it("will not drive another part to zero", () => {
    const out = setInfluence(parts(50, 50), "s0", 100);
    expect(out.find((p) => p.styleprintId === "s1")!.influence).toBeGreaterThanOrEqual(5);
  });
});

describe("planMix", () => {
  const flash = style("flash", "Off-Guard Flash", {
    lighting: "Bare on-camera flash at point-blank range",
    composition: "Not composed; subject clipped by the frame edge",
    color: "Clipped neutral highlights, cold shadows",
    texture: "Coarse ISO 1600 grain",
    technique: "Point-and-shoot snapshot",
  });
  const cine = style("cine", "Cinematic Movie Frame", {
    lighting: "Motivated three-point key with practical sources",
    composition: "Filmic composition on the thirds",
    color: "Teal shadows, amber key",
    texture: "Fine even film grain",
    mood: "Weighty and deliberate",
  });
  const req = { parts: [{ styleprintId: "flash", influence: 70 }, { styleprintId: "cine", influence: 30 }] };

  it("refuses fewer than two parents", () => {
    expect(planMix({ parts: [{ styleprintId: "flash", influence: 100 }] }, [flash])).toBeNull();
    expect(planMix({ parts: [] }, [flash, cine])).toBeNull();
  });

  it("ignores a parent that does not exist", () => {
    const plan = planMix({ parts: [{ styleprintId: "flash", influence: 50 }, { styleprintId: "ghost", influence: 50 }] }, [flash]);
    expect(plan).toBeNull();
  });

  it("gives a hard facet whole to the strongest parent and records who lost", () => {
    const plan = planMix(req, [flash, cine])!;
    const lighting = plan.assignments.find((a) => a.facet === "lighting")!;
    expect(lighting.hard).toBe(true);
    expect(lighting.ownerName).toBe("Off-Guard Flash");
    expect(lighting.overruled?.[0].name).toBe("Cinematic Movie Frame");
  });

  it("flips the owner of a hard facet when the influence flips", () => {
    const plan = planMix({ parts: [{ styleprintId: "flash", influence: 20 }, { styleprintId: "cine", influence: 80 }] }, [flash, cine])!;
    expect(plan.assignments.find((a) => a.facet === "lighting")!.ownerName).toBe("Cinematic Movie Frame");
  });

  it("blends a soft facet, strongest parent first", () => {
    const plan = planMix(req, [flash, cine])!;
    const color = plan.assignments.find((a) => a.facet === "color")!;
    expect(color.hard).toBe(false);
    expect(color.sources.map((s) => s.name)).toEqual(["Off-Guard Flash", "Cinematic Movie Frame"]);
  });

  it("honours a pinned facet regardless of influence", () => {
    const plan = planMix({ ...req, locked: [{ facet: "lighting", styleprintId: "cine" }] }, [flash, cine])!;
    const lighting = plan.assignments.find((a) => a.facet === "lighting")!;
    expect(lighting.ownerName).toBe("Cinematic Movie Frame");
    expect(lighting.locked).toBe(true);
  });

  it("carries a facet only one parent has, whole", () => {
    const plan = planMix(req, [flash, cine])!;
    const mood = plan.assignments.find((a) => a.facet === "mood")!;
    expect(mood.sources).toHaveLength(1);
    expect(mood.hard).toBe(true);
  });

  it("collects every parent's negatives, anti-copy included", () => {
    const plan = planMix(req, [flash, cine])!;
    for (const rule of ANTI_COPY) expect(plan.negative).toContain(rule);
  });

  it("draftMix works with no AI at all and never averages a hard facet", () => {
    const plan = planMix(req, [flash, cine])!;
    const out = draftMix(plan);
    expect(out.facets.lighting).toBe("Bare on-camera flash at point-blank range");
    expect(out.facets.color).toContain("Clipped neutral highlights");
    expect(out.facets.color).toContain("teal shadows");
    expect(specIsUsable(out)).toBe(true);
  });

  it("explainMix says plainly what was chosen rather than averaged", () => {
    const rows = explainMix(planMix(req, [flash, cine])!);
    const lighting = rows.find((r) => r.facet === "lighting")!;
    expect(lighting.from).toBe("Off-Guard Flash");
    expect(lighting.why).toMatch(/cannot be averaged/i);
    expect(rows.find((r) => r.facet === "color")!.from).toBe("both");
  });

  it("names the draft after its parents, strongest first", () => {
    expect(draftMixName(planMix(req, [flash, cine])!)).toBe("Off-Guard × Cinematic");
  });

  it("a mix never modifies its parents", () => {
    const beforeFlash = JSON.stringify(flash);
    const beforeCine = JSON.stringify(cine);
    const plan = planMix(req, [flash, cine])!;
    draftMix(plan);
    explainMix(plan);
    expect(JSON.stringify(flash)).toBe(beforeFlash);
    expect(JSON.stringify(cine)).toBe(beforeCine);
  });
});

describe("shortening a trait", () => {
  it("never cuts a word in half", () => {
    // What it was doing on the style page: "…as the only sou" and
    // "heavy barrel di", which reads as a broken page rather than a summary.
    const out = clip("Infrared illuminators ringed around the lens as the only source", 60);
    expect(out).toBe("Infrared illuminators ringed around the lens as the only…");
    expect(out.endsWith("…")).toBe(true);
  });

  it("leaves text that already fits completely alone", () => {
    expect(clip("Hard frontal flash", 60)).toBe("Hard frontal flash");
    expect(clip("Hard frontal flash", 60)).not.toContain("…");
  });

  it("falls back to a hard cut when one word is longer than the limit", () => {
    expect(clip("Supercalifragilisticexpialidocious", 10)).toBe("Supercalif…");
  });

  it("drops a trailing comma rather than leaving it hanging", () => {
    expect(clip("one two three four five six seven, eight nine ten eleven", 36)).toBe("one two three four five six seven…");
  });
});
