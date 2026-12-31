import { describe, expect, it } from "vitest";
import { VFX_STYLES, STYLE_JOINS } from "./styles";
import { canRender, techniqueById, TECHNIQUES, techniquesFromWords } from "./techniques";
import { libraryCount, standardsBrief, TECHNIQUE_LIBRARY, TRANSITIONS_66 } from "./library";

const ALL = [...TRANSITIONS_66, ...TECHNIQUE_LIBRARY.flatMap((g) => g.items)];

describe("the owner's standing VFX library", () => {
  it("keeps all 66 transitions", () => {
    expect(TRANSITIONS_66).toHaveLength(66);
    expect(new Set(TRANSITIONS_66.map((x) => x.name)).size).toBe(66);
  });

  it("never says built for something the compositor cannot draw", () => {
    for (const x of ALL) {
      if (x.state === "missing") expect(x.use, x.name).toEqual([]);
      else expect(x.use.length, x.name).toBeGreaterThan(0);
      if (x.state !== "built") expect(x.note?.length ?? 0, x.name).toBeGreaterThan(15);
      for (const id of x.use) {
        expect(techniqueById(id), `${x.name} → ${id}`).toBeTruthy();
        expect(canRender(techniqueById(id)!), `${x.name} → ${id}`).toBe(true);
      }
    }
    for (const x of TRANSITIONS_66) if (x.state === "built") expect(x.use.every((id) => techniqueById(id)!.joins?.length), x.name).toBe(true);
    expect(libraryCount(TRANSITIONS_66).missing).toBe(0);
  });

  it("puts every transition within reach of a style, and gives every style its own set", () => {
    const reached = new Set(VFX_STYLES.flatMap((s) => s.vfxStyle!.recipe.joins));
    for (const t of TECHNIQUES.filter((x) => x.joins && canRender(x) && x.id !== "camera-matched-cut")) expect(reached.has(t.id), t.id).toBe(true);
    expect(Object.keys(STYLE_JOINS).sort()).toEqual(VFX_STYLES.map((s) => s.id).sort());
    for (const s of VFX_STYLES) {
      const force = s.vfxStyle!.recipe.joins.map((id) => techniqueById(id)!.force);
      expect(force.filter((f) => f <= 0.3).length, `${s.id}: slow ones for the quiet parts`).toBeGreaterThanOrEqual(3);
      expect(force.filter((f) => f >= 0.4).length, `${s.id}: ones that hit`).toBeGreaterThanOrEqual(4);
    }
    expect(new Set(Object.values(STYLE_JOINS).map((x) => [...x].sort().join("+"))).size).toBe(30);
  });

  it("understands their names in a request, and a plain word still means the effect inside the shot", () => {
    const say = (s: string) => techniquesFromWords(s).map((t) => t.id);
    expect(say("a whip pan into a datamosh")).toEqual(expect.arrayContaining(["whip-carry", "datamosh"]));
    expect(say("iris reveal then a luma matte wipe")).toEqual(expect.arrayContaining(["iris-portal", "light-reveal"]));
    expect(say("add smoke")).toEqual(["smoke-pass"]);
    expect(say("no datamosh please")).not.toContain("datamosh");
  });

  it("fits in a prompt", () => expect(standardsBrief().length).toBeLessThan(1800));
});
