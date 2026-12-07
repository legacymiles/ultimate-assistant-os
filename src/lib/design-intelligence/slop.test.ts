import { describe, expect, it } from "vitest";
import { componentUrl, isBoilerplatePage, isComponentRef, report, scanPage, scanSource, verdict, type PageSnapshot } from "./slop";

const rules = (fs: { rule: string }[]) => fs.map((f) => f.rule);

describe("scanSource", () => {
  it("fails placeholder copy and stand-in images, with the line", () => {
    const f = scanSource([
      { path: "app/page.tsx", text: 'export default () => (\n<main>\n<h2>Feature 1</h2>\n<p>Lorem ipsum dolor sit amet</p>\n<img src="https://via.placeholder.com/300" />\n</main>)' },
    ]);
    const placeholder = f.filter((x) => x.rule === "placeholder-copy");
    expect(placeholder.length).toBeGreaterThanOrEqual(2);
    expect(placeholder.every((x) => x.severity === "fail")).toBe(true);
    expect(placeholder.map((x) => x.where)).toContain("app/page.tsx:3");
    expect(rules(f)).toContain("placeholder-image");
  });

  it("ignores words that only appear in comments, tests and node_modules", () => {
    const f = scanSource([
      { path: "app/page.tsx", text: "// never ship lorem ipsum\n/* Feature 1 */\nconst x = 1; const font = 'next/font';" },
      { path: "app/page.test.tsx", text: "expect('Lorem ipsum')" },
      { path: "node_modules/x/index.js", text: "Lorem ipsum" },
    ]);
    expect(rules(f)).not.toContain("placeholder-copy");
  });

  it("warns on the stock blue, the AI gradient and no font choice", () => {
    const f = scanSource([
      { path: "src/Hero.tsx", text: '<button className="bg-blue-600 text-white">Go</button><div className="bg-gradient-to-r from-purple-500 to-pink-500" />' },
    ]);
    expect(rules(f)).toEqual(expect.arrayContaining(["default-blue", "ai-gradient", "no-type-choice"]));
    expect(f.every((x) => x.severity === "warn")).toBe(true);
  });

  it("is quiet on a project that chose its type and wrote its own copy", () => {
    const f = scanSource([
      { path: "src/app/layout.tsx", text: 'import localFont from "next/font/local"; const display = localFont({ src: "./Fraunces.woff2" });' },
      { path: "src/app/page.tsx", text: "<h1>Brokerage for people who read the prospectus</h1>" },
    ]);
    expect(f).toEqual([]);
  });

  it("does not mistake real numbered content for a placeholder", () => {
    const f = scanSource([{ path: "a.tsx", text: "<p>Step into the studio. Plan 2026 with us. Fund III closed at $40m.</p>" }]);
    expect(rules(f)).not.toContain("placeholder-copy");
  });
});

const clean: PageSnapshot = {
  url: "http://localhost:3000/",
  width: 1440,
  text: "Northwind Capital. Long-horizon portfolios for families who plan in decades.",
  fonts: ['"Fraunces", serif', '"Söhne", sans-serif'],
  fontSizes: [14, 16, 20, 32, 72],
  overflowX: false,
  consoleErrors: [],
  brokenImages: 0,
  imagesMissingAlt: 0,
  standouts: ["compounding curve you can drag"],
  cardGrids: 1,
  animated: 6,
  lowContrast: 0,
  smallTargets: 0,
  bodyBg: "rgb(14, 20, 18)",
  buttonBgs: ["rgb(212, 175, 98)"],
  h1Count: 1,
};

describe("scanPage", () => {
  it("passes a considered page", () => {
    expect(scanPage(clean, { important: true })).toEqual([]);
  });

  it("fails an important page with no standout, but not an ordinary page", () => {
    const none = { ...clean, standouts: [] };
    expect(rules(scanPage(none, { important: true }))).toContain("no-standout");
    expect(rules(scanPage(none))).not.toContain("no-standout");
  });

  it("warns when standouts compete", () => {
    expect(rules(scanPage({ ...clean, standouts: ["a", "b", "c"] }, { important: true }))).toContain("too-many-standouts");
  });

  it("fails the full default look and only warns on two of its three tells", () => {
    const all = scanPage({ ...clean, fonts: ["Inter, sans-serif"], bodyBg: "rgb(255, 255, 255)", buttonBgs: ["rgb(37, 99, 235)"] });
    expect(all.find((f) => f.rule === "default-look")?.severity).toBe("fail");
    const two = scanPage({ ...clean, fonts: ["Inter, sans-serif"], bodyBg: "rgb(255, 255, 255)" });
    expect(two.find((f) => f.rule === "default-look")?.severity).toBe("warn");
    const one = scanPage({ ...clean, bodyBg: "rgb(255, 255, 255)" });
    expect(rules(one)).not.toContain("default-look");
  });

  it("fails breakage: sideways scroll, console errors, broken images", () => {
    const f = scanPage({ ...clean, overflowX: true, consoleErrors: ["TypeError: x is undefined"], brokenImages: 2 });
    expect(rules(f)).toEqual(expect.arrayContaining(["sideways-scroll", "console-errors", "broken-images"]));
  });

  it("ignores the favicon and DevTools console noise", () => {
    expect(rules(scanPage({ ...clean, consoleErrors: ["Failed to load resource: favicon.ico 404"] }))).not.toContain("console-errors");
  });

  it("a refused request warns; the page's own error fails", () => {
    const refused = scanPage({ ...clean, consoleErrors: ["Failed to load resource: the server responded with a status of 403 ()"] });
    expect(rules(refused)).toEqual(["resource-errors"]);
    expect(refused[0].severity).toBe("warn");
    expect(scanPage({ ...clean, consoleErrors: ["Uncaught TypeError: x is undefined"] })[0].severity).toBe("fail");
  });

  it("unreadable text fails; text that only misses AA warns", () => {
    expect(scanPage({ ...clean, lowContrast: 21, unreadable: 0 }).find((f) => f.rule === "low-contrast")?.severity).toBe("warn");
    expect(scanPage({ ...clean, lowContrast: 5, unreadable: 3 }).find((f) => f.rule === "unreadable-text")?.severity).toBe("fail");
  });

  it("grades card grids: 3 warns, 4 fails", () => {
    expect(scanPage({ ...clean, cardGrids: 3 }).find((f) => f.rule === "card-grid-everywhere")?.severity).toBe("warn");
    expect(scanPage({ ...clean, cardGrids: 4 }).find((f) => f.rule === "card-grid-everywhere")?.severity).toBe("fail");
  });

  it("only counts small tap targets on a phone", () => {
    expect(rules(scanPage({ ...clean, width: 390, smallTargets: 5 }))).toContain("small-tap-targets");
    expect(rules(scanPage({ ...clean, width: 1440, smallTargets: 5 }))).not.toContain("small-tap-targets");
  });

  it("fails placeholder copy that reached the page", () => {
    expect(rules(scanPage({ ...clean, text: "Trusted by teams at\nAcme Corp\nYour Company" }))).toContain("placeholder-copy");
    expect(rules(scanPage({ ...clean, text: "Our services\nFeature 1\nFeature 2" }))).toContain("placeholder-copy");
  });

  // Calibration: copy from stripe.com and linear.app that the first version wrongly failed.
  it("does not fail real sentences that merely contain a stand-in's words", () => {
    const real = [
      "Financial infrastructure to grow your company",
      "Item 1 of 5",
      "Feature 1 of 3: issue tracking",
      "Step 1\nCreate an account",
      "Built for your company's next decade",
      "Plan 2026 with confidence",
    ].join("\n");
    expect(rules(scanPage({ ...clean, text: real }))).not.toContain("placeholder-copy");
  });
});

describe("verdict and report", () => {
  it("any fail fails; the score is a guide", () => {
    const v = verdict(scanPage({ ...clean, overflowX: true, imagesMissingAlt: 1 }));
    expect(v.pass).toBe(false);
    expect(v.score).toBe(7);
    expect(report(v)).toMatch(/^Design check: FAIL · score 7\/10 · 1 fail, 1 warning/);
    expect(report(v)).toContain("Must fix:");
  });

  it("warnings alone pass", () => {
    const v = verdict(scanPage({ ...clean, imagesMissingAlt: 2 }));
    expect(v.pass).toBe(true);
    expect(report(v)).toMatch(/^Design check: PASS/);
  });
});

describe("real components", () => {
  it("fails an important page of a build with none, and only then", () => {
    expect(rules(scanPage({ ...clean, components: [] }, { important: true, components: true }))).toContain("no-real-component");
    expect(rules(scanPage({ ...clean, components: ["@aceternity/spotlight"] }, { important: true, components: true }))).not.toContain("no-real-component");
    expect(rules(scanPage({ ...clean, components: [] }, { important: true }))).not.toContain("no-real-component");
    expect(rules(scanPage({ ...clean, components: [] }, { components: true }))).not.toContain("no-real-component");
  });

  it("knows a sourced component from a primitive or a made-up name", () => {
    for (const ok of ["@react-bits/SplitText-TS-TW", "@magicui/animated-beam", "@aceternity/3d-card", "21st.dev/shadcn/hero-1", "rareui/orb"]) expect(isComponentRef(ok), ok).toBe(true);
    for (const no of ["sonner", "@shadcn/button", "my-cool-card", "@magicui/", ""]) expect(isComponentRef(no), no).toBe(false);
    expect(componentUrl("@magicui/animated-beam")).toBe("https://magicui.design/r/animated-beam.json");
    expect(componentUrl("21st.dev/a/b")).toBe("");
    expect(componentUrl("@react-bits/SplitText-TS-TW")).toBe("https://reactbits.dev/r/SplitText-TS-TW.json");
  });
});

describe("every page is held to the bar, except boilerplate", () => {
  it("exempts legal and error pages and nothing else", () => {
    for (const p of ["/legal", "/legal/terms", "/privacy", "/terms/", "/cookies", "/404", "/offline", "/not-found"]) {
      expect(isBoilerplatePage(p), p).toBe(true);
    }
    for (const p of ["/", "/pricing", "/explore", "/apps/cook-connect?v=feed", "/legalese", "/privacy-first-crm", "/terminal"]) {
      expect(isBoilerplatePage(p), p).toBe(false);
    }
  });

  it("reads the path out of a page that carries a query or a hash", () => {
    expect(isBoilerplatePage("/privacy?ref=footer")).toBe(true);
    expect(isBoilerplatePage("/explore?v=legal")).toBe(false);
  });
});

// The owner's law, locked 2026-12-07: "I hate that a lot of features are small and
// hidden and I have to find them." Each of these was advice the builder graded itself
// on until the check could count it.
describe("the Obvious Features Law", () => {
  const phone: PageSnapshot = { ...clean, width: 390 };

  it("passes a page that obeys it", () => {
    const ok = { ...phone, components: ["@magicui/number-ticker"], rails: 1, primaries: 1, unlabelled: 0, tinyText: 0, tinyTargets: 0, tightGaps: 0 };
    expect(scanPage(ok, { important: true, components: true, strict: true, features: true })).toEqual([]);
  });

  it("fails a control with no word on it, and names it", () => {
    const s = { ...clean, unlabelled: 2, unlabelledWorst: ['button.icon[aria-label="Share"] (label hidden from sight: "Share")', "a.pill (no accessible name at all)"] };
    const f = scanPage(s, { strict: true }).find((x) => x.rule === "unlabelled-control");
    expect(f?.severity).toBe("fail");
    expect(f?.message).toContain("2 controls");
    expect(f?.message).toContain('button.icon[aria-label="Share"]');
    // The three exemptions are named in the fix, so nobody has to guess them.
    expect(f?.fix).toMatch(/close \(×\), a back control and the ⌘K palette/);
    // A client's edit counts it and is not blocked by it.
    expect(scanPage(s).find((x) => x.rule === "unlabelled-control")?.severity).toBe("warn");
  });

  it("fails text under 15px, with the count and the worst of it", () => {
    const s = { ...clean, tinyText: 7, tinyTextWorst: ["11px span.badge — NEW", "13px td.cell — 2.4m"] };
    const f = scanPage(s, { strict: true }).find((x) => x.rule === "text-under-15px");
    expect(f?.severity).toBe("fail");
    expect(f?.message).toBe("7 pieces of text are under 15px — smallest: 11px span.badge — NEW; 13px td.cell — 2.4m.");
    expect(scanPage(s).find((x) => x.rule === "text-under-15px")?.severity).toBe("warn");
    expect(rules(scanPage({ ...clean, tinyText: 0 }, { strict: true }))).not.toContain("text-under-15px");
  });

  it("fails one tappable thing under 44px on a build, and keeps the old 24px warning for a review", () => {
    const small = { ...phone, tinyTargets: 1, tinyTargetsWorst: ["32×32 button.chip — Filters"], smallTargets: 0 };
    const build = scanPage(small, { strict: true }).find((x) => x.rule === "small-tap-targets");
    expect(build?.severity).toBe("fail");
    expect(build?.message).toContain("32×32 button.chip");
    // Review: the WCAG bar as it was — five under 24px tall — and nothing new.
    expect(rules(scanPage(small))).not.toContain("small-tap-targets");
    const old = scanPage({ ...phone, smallTargets: 5, tinyTargets: 9 }).find((x) => x.rule === "small-tap-targets");
    expect(old?.severity).toBe("warn");
    expect(old?.message).toContain("under 24px tall");
    // Desktop is not where a thumb misses.
    expect(rules(scanPage({ ...clean, width: 1440, tinyTargets: 9 }, { strict: true }))).not.toContain("small-tap-targets");
  });

  it("fails controls jammed closer than 8px on a phone", () => {
    const s = { ...phone, tightGaps: 2, tightGapsWorst: ["4px across between button.a and button.b"] };
    const f = scanPage(s, { strict: true }).find((x) => x.rule === "tight-target-gaps");
    expect(f?.severity).toBe("fail");
    expect(f?.message).toContain("4px across between button.a");
    expect(rules(scanPage({ ...clean, width: 1440, tightGaps: 2 }, { strict: true }))).not.toContain("tight-target-gaps");
  });

  it("fails a page that never says what it can do", () => {
    const f = scanPage({ ...clean, rails: 0, primaries: 1 }, { important: true, features: true }).find((x) => x.rule === "no-feature-rail");
    expect(f?.severity).toBe("fail");
    expect(f?.fix).toContain('data-rail="<page>"');
    // Only a build or a redesign owes a rail; a review of edits does not.
    expect(rules(scanPage({ ...clean, rails: 0 }, { important: true }))).not.toContain("no-feature-rail");
  });

  it("wants exactly one primary action: none leads nowhere, two lead nowhere", () => {
    const of = (primaries: number) => scanPage({ ...clean, rails: 1, primaries }, { important: true, features: true }).find((x) => x.rule === "one-primary-action");
    expect(of(0)?.message).toContain("No primary action is marked");
    expect(of(2)?.message).toContain("2 elements are marked data-primary");
    expect(of(0)?.severity).toBe("fail");
    expect(of(1)).toBeUndefined();
  });
});

describe("text on a gradient", () => {
  // Before 2026-12-02 any gradient background made text invisible to the contrast
  // check, so a gradient was a blind spot where a real fault could hide.
  it("warns from three pieces, and never blocks a build", () => {
    const f = scanPage({ ...clean, gradientRisk: 3 });
    expect(rules(f)).toContain("gradient-contrast");
    expect(f.find((x) => x.rule === "gradient-contrast")?.severity).toBe("warn");
    expect(rules(scanPage({ ...clean, gradientRisk: 2 }))).not.toContain("gradient-contrast");
    expect(rules(scanPage({ ...clean }))).not.toContain("gradient-contrast");
  });

  it("says plainly that it is the worst case, not a measurement", () => {
    const f = scanPage({ ...clean, gradientRisk: 4 }).find((x) => x.rule === "gradient-contrast");
    expect(f?.message).toContain("one end of it");
    expect(f?.fix).toContain("where each word lands");
  });
});
