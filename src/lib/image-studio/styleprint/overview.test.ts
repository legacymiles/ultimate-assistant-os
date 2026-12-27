// The creative-director overview (26 Dec 2026). The owner's brief: a
// Styleprint names WHAT MAKES A PICTURE COOL, as a style that travels to any
// subject — a name, a subtitle, 75-110 words and 4-7 signature traits — and it
// must never break a style saved before it existed.
import { describe, expect, it } from "vitest";
import { FACET_IDS, type StyleSpec } from "./types";
import { applyEdit, capWords, cardLine, cleanOverview, cleanSpec, emptySpec, overviewChanged, searchText, traits } from "./spec";
import { MODELS } from "./models";
import { render } from "./render";

const ELECTRIC = {
  subtitle: "Cinematic Force",
  description:
    "A powerful, high-energy cinematic photography style built around the raw force of nature. Rich blue-turquoise tones, dramatic violet-white backlighting, and explosive environmental elements create an intense visual atmosphere. Movement is captured with an almost impossibly crisp, frozen-in-time quality.",
  traits: ["Force-of-nature energy", "Deep turquoise and emerald tones", "Dramatic violet-white backlighting", "Explosive frozen motion"],
};

function filled(): StyleSpec {
  const spec = emptySpec();
  for (const id of FACET_IDS) spec.facets[id] = `the ${id} of the look`;
  return spec;
}

describe("cleanOverview", () => {
  it("keeps a well-formed overview", () => {
    const out = cleanOverview(ELECTRIC)!;
    expect(out.overview.subtitle).toBe("Cinematic Force");
    expect(out.overview.traits).toHaveLength(4);
    expect(out.overview.description).toMatch(/^A powerful, high-energy/);
  });

  it("returns null when the model wrote none, so old answers stay valid", () => {
    expect(cleanOverview(undefined)).toBeNull();
    expect(cleanOverview("a string")).toBeNull();
    expect(cleanOverview({ subtitle: "x", description: "", traits: [] })).toBeNull();
  });

  it("caps traits at seven, drops the full stop, and keeps each one short", () => {
    const out = cleanOverview({ ...ELECTRIC, traits: Array.from({ length: 10 }, (_, i) => `Trait number ${i}.`) })!;
    expect(out.overview.traits).toHaveLength(7);
    expect(out.overview.traits[0]).toBe("Trait number 0");
    const long = cleanOverview({ ...ELECTRIC, traits: ["word ".repeat(30)] })!;
    expect(long.overview.traits[0].length).toBeLessThanOrEqual(61);
  });

  it("cuts a runaway paragraph back to a style, ending on a sentence", () => {
    const essay = Array.from({ length: 40 }, (_, i) => `Sentence ${i} has a few words in it.`).join(" ");
    const out = cleanOverview({ ...ELECTRIC, description: essay })!;
    const words = out.overview.description.split(/\s+/).length;
    expect(words).toBeLessThanOrEqual(130);
    expect(out.overview.description.endsWith(".")).toBe(true);
  });

  it("takes the subject out of the part a person reads first", () => {
    const out = cleanOverview({ ...ELECTRIC, description: `${ELECTRIC.description} Shot of a woman in a red dress at the red carpet.` })!;
    expect(out.overview.description).not.toMatch(/red dress|red carpet/);
    expect(out.removed.length).toBeGreaterThan(0);
  });
});

describe("the overview on a spec", () => {
  it("survives cleanSpec, and a spec without one is unchanged", () => {
    const withIt = cleanSpec({ ...filled(), overview: ELECTRIC }).spec;
    expect(withIt.overview?.subtitle).toBe("Cinematic Force");
    const without = cleanSpec(filled()).spec;
    expect(without.overview).toBeUndefined();
    expect("overview" in without).toBe(false);
  });

  it("mints a version when only the overview moved", () => {
    const spec = cleanSpec({ ...filled(), overview: ELECTRIC }).spec;
    const next = cleanSpec({ ...spec, overview: { ...ELECTRIC, description: "A calmer, less surreal take on the same force-of-nature look." } }).spec;
    expect(overviewChanged(spec, next)).toBe(true);
    const edit = applyEdit({ spec, version: 2, history: [] }, next, "less surreal");
    expect(edit.version).toBe(3);
    expect(edit.changed).toEqual([]);
    expect(edit.spec.overview?.description).toMatch(/calmer/);
  });

  it("does not mint a version when nothing moved", () => {
    const spec = cleanSpec({ ...filled(), overview: ELECTRIC }).spec;
    expect(applyEdit({ spec, version: 2, history: [] }, cleanSpec(spec).spec, "same").version).toBe(2);
  });

  it("gives the card its first sentence", () => {
    expect(cardLine(ELECTRIC)).toBe("A powerful, high-energy cinematic photography style built around the raw force of nature.");
    expect(cardLine(undefined)).toBe("");
  });

  it("shows the signature traits as the style's traits, and falls back to facets without them", () => {
    const spec = cleanSpec({ ...filled(), overview: ELECTRIC }).spec;
    expect(traits(spec, 6).map((t) => t.text)).toEqual(ELECTRIC.traits);
    expect(traits(filled(), 2)[0].text).toMatch(/of the look/);
  });

  it("is searchable", () => {
    const spec = cleanSpec({ ...filled(), overview: ELECTRIC }).spec;
    expect(searchText({ name: "ELECTRIC NATURE", description: "", creator: "me", category: "Photography", spec })).toMatch(/explosive frozen motion/i);
  });
});

describe("the traits reach the image model", () => {
  const spec = cleanSpec({ ...filled(), overview: ELECTRIC }).spec;
  const prose = MODELS.find((m) => m.dialect === "prose")!;
  const layered = MODELS.find((m) => m.dialect === "layered")!;

  it("leads the prose style with them, so the word cap cannot drop them", () => {
    const out = render({ prompt: "a vintage car on a coastal road", spec, model: prose });
    expect(out.prompt.indexOf("Force-of-nature energy")).toBeGreaterThan(-1);
    expect(out.prompt.indexOf("Force-of-nature energy")).toBeLessThan(out.prompt.indexOf("the technique of the look"));
  });

  it("gives them their own SIGNATURE block in the layered dialect", () => {
    const out = render({ prompt: "a vintage car on a coastal road", spec, model: layered });
    expect(out.prompt).toMatch(/SIGNATURE: Force-of-nature energy/);
  });

  it("changes nothing for a style that has no overview", () => {
    const out = render({ prompt: "a vintage car", spec: filled(), model: layered });
    expect(out.prompt).not.toMatch(/SIGNATURE/);
  });

  it("keeps the subject the person asked for, not the reference's", () => {
    const out = render({ prompt: "a vintage car on a coastal road", spec, model: prose });
    expect(out.prompt.startsWith("a vintage car on a coastal road")).toBe(true);
    expect(out.prompt).not.toMatch(/surf/i);
  });
});

describe("capWords", () => {
  it("leaves a short paragraph alone and ends a long one on a sentence", () => {
    expect(capWords("one two three", 10)).toBe("one two three");
    expect(capWords("One two three. Four five six seven eight.", 5)).toBe("One two three.");
  });
});
