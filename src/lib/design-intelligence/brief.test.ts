import { describe, expect, it } from "vitest";
import { designIntelligenceBlock, designIntelligenceLine, BANNED, FEATURES_LAW, HOUSE_LOOK, HOUSE_MATERIAL, HOUSE_SCALE, HUB_PACKAGES, LEVELS } from "./brief";
import { REGISTRIES, SOURCES, registriesJson } from "./sources";

describe("designIntelligenceBlock", () => {
  it("build: the six steps, research, components, the standout rule and the check", () => {
    const b = designIntelligenceBlock({ mode: "build", skill: "taste-skill" });
    expect(b.startsWith("<design_intelligence>")).toBe(true);
    expect(b.endsWith("</design_intelligence>")).toBe(true);
    for (const n of ["1. Understand", "2. Research", "3. Choose a direction", "4. Find and implement", "5. Build it cohesive", "6. Preview, inspect, test and refine"]) {
      expect(b).toContain(n);
    }
    expect(b).toContain("run taste-skill");
    expect(b).toContain('data-standout="');
    expect(b).toContain('node "$JARVIS_DESIGN_CHECK"');
    expect(b).toContain("--mode build --important /");
    expect(b).toContain('data-component="@react-bits/<Name>-TS-TW"');
    expect(b).toContain("no real sourced component");
    expect(b).toContain("One-Standout Rule: EVERY page gets");
    expect(b).toContain("holds EVERY page it opens");
    expect(b).toContain("@magicui");
    expect(b).toContain("21st.dev/r/");
  });

  it("asks what the site is for before how it looks, and refuses props on a work tool", () => {
    const b = designIntelligenceBlock({ mode: "build" });
    expect(b.indexOf("what this is FOR")).toBeLessThan(b.indexOf("Choose a direction"));
    expect(b).toContain(LEVELS);
    expect(b).toContain("never a blank coloured box");
  });

  // Unchanged in spirit, narrowed in letter: since the owner locked the house standard
  // (2026-12-07) the block DOES name the dark field and the glass tokens, because those
  // are the house material and no longer a choice. Everything that was the design
  // skill's — the accent hue, the type pairing, the layout, the motion — still is.
  it("authors no design beyond the house tokens: no typeface, no accent, no palette", () => {
    for (const mode of ["build", "review", "redesign"] as const) {
      const b = designIntelligenceBlock({ mode });
      // The only hex in the block is the house field. No palette is written out.
      expect(b.match(/#[0-9a-f]{6}\b/gi) ?? []).toEqual(mode === "review" ? [] : ["#06080c"]);
      expect(b).not.toMatch(/\buse (the )?(font|typeface) /i);
      expect(b).not.toMatch(/--accent:\s*#/);
    }
    const build = designIntelligenceBlock({ mode: "build", skill: "taste-skill" });
    expect(build).toContain("the accent hue, the type pairing and the motion personality are still the design skill's to choose");
    expect(build).toContain("not taste-skill's to lower");
  });

  it("gives a bake-off lane the floor and the law, and lets its own skill pick the material", () => {
    const lane = designIntelligenceBlock({ mode: "build", skill: "brutalist-skill", soleSkill: true });
    expect(lane).toContain(HOUSE_SCALE);
    expect(lane).toContain(FEATURES_LAW);
    // No glass, no hex, no motion personality: those are the lane's skill to choose,
    // and a house material in every lane would make every lane look the same.
    expect(lane).not.toContain(HOUSE_MATERIAL);
    expect(lane).not.toMatch(/#[0-9a-f]{6}\b/i);
  });

  it("carries the house standard's own numbers, as pass/fail and not as advice", () => {
    const b = designIntelligenceBlock({ mode: "build" });
    expect(b).toContain(HOUSE_LOOK);
    expect(b).toContain(FEATURES_LAW);
    // The scale floor, each number the design check measures.
    expect(b).toContain("Smallest text anywhere: 15px");
    expect(b).toContain("≥44×44px with ≥8px to its neighbour");
    expect(b).toContain("≥56px tall desktop / 52px phone");
    // The two markers that make the law checkable from outside the build.
    expect(b).toContain('data-rail="<page>"');
    expect(b).toContain("marked data-primary");
    expect(b).toContain("exactly 1");
    // And the dense-table exemption the owner's taste depends on, so nobody "fixes" it.
    expect(b).toContain("Dense never means small");
    // A redesign is held to the same floor.
    expect(designIntelligenceBlock({ mode: "redesign" })).toContain(FEATURES_LAW);
  });

  // The conflict worth stating once: design-intelligence bans glass as a substitute for
  // a direction, and the house standard makes glass the material. Both are true.
  it("keeps the ban on glass-instead-of-a-direction while glass is the house material", () => {
    const banned = BANNED.find((b) => /glass/.test(b)) ?? "";
    expect(banned).toContain("IN PLACE OF a direction");
    expect(banned).toContain("the house material is glass");
    for (const mode of ["build", "redesign"] as const) {
      const b = designIntelligenceBlock({ mode });
      expect(b).toContain("Glass is the house MATERIAL (not the direction)");
      expect(b).toContain("A glass panel over a flat fill is the grey-plastic look and is a FAIL");
      // The direction is still owed in writing, glass or no glass.
      expect(b).toContain("Say it in 4–6 lines");
    }
  });

  it("is honest that the inspiration sites have no API", () => {
    expect(designIntelligenceBlock({ mode: "build" })).toMatch(/None of those three has an API or MCP/);
  });

  it("redesign: baselines the current site and must beat it", () => {
    const b = designIntelligenceBlock({ mode: "redesign", beforeUrl: "https://old.example.org" });
    expect(b).toContain("Run it FIRST on the current site (https://old.example.org)");
    expect(b).toContain("higher score than the baseline");
    expect(b).toContain("functionality inventory");
  });

  it("review: matches the site, no redesign, no new fails", () => {
    const b = designIntelligenceBlock({ mode: "review", beforeUrl: "https://client.example.org", importantPaths: ["/apps/cook"] });
    expect(b).toContain("No redesign");
    expect(b).toContain("may not add a single new fail");
    expect(b).toContain("--mode review --important /apps/cook");
    expect(b).not.toContain("no real sourced component");
    // A review of small edits is not failed for screens that were always plain.
    expect(b).not.toContain("holds EVERY page it opens");
    expect(b).not.toContain("1. Understand");
  });

  it("no-install folders port components with packages already present", () => {
    const b = designIntelligenceBlock({ mode: "build", canInstall: false, runHint: "Start it with X." });
    expect(b).toContain("may not install anything");
    expect(b).not.toContain("npx shadcn@latest init");
    for (const p of HUB_PACKAGES) expect(b).toContain(p);
    expect(b).toContain("- Start it with X.");
  });

  it("apps get an app-shaped standout, websites a page-shaped one", () => {
    expect(designIntelligenceBlock({ mode: "build", surface: "app" })).toContain("command palette");
    expect(designIntelligenceBlock({ mode: "build", surface: "website" })).toContain("the hero's mechanic");
  });

  it("the one-liners fit a queue request", () => {
    for (const mode of ["build", "review", "redesign"] as const) expect(designIntelligenceLine(mode).length).toBeLessThan(330);
  });
});

describe("sources", () => {
  it("every source says how and under what licence", () => {
    for (const s of SOURCES) {
      expect(s.howTo.length, s.id).toBeGreaterThan(20);
      expect(s.licence.length, s.id).toBeGreaterThan(3);
      expect(s.url, s.id).toMatch(/^https:\/\//);
    }
  });

  it("browse-only sources are never copyable and never claim an API", () => {
    for (const s of SOURCES.filter((x) => x.access.length === 1 && x.access[0] === "browse" && x.role === "inspiration")) {
      expect(s.copyable, s.id).toBe(false);
    }
    expect(SOURCES.find((s) => s.id === "aura")?.access).toEqual(["browse"]);
    expect(SOURCES.find((s) => s.id === "awwwards")?.access).toEqual(["browse"]);
  });

  it("registries are namespaced shadcn templates", () => {
    for (const [ns, url] of Object.entries(REGISTRIES)) {
      expect(ns).toMatch(/^@[a-z0-9-]+$/);
      expect(url).toContain("{name}");
    }
    expect(JSON.parse(registriesJson()).registries).toEqual(REGISTRIES);
  });
});
