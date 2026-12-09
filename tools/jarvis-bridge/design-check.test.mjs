// The design check, end to end: a real Chromium against two tiny sites served
// from fixtures/design — one with every tell on purpose, one considered page.
// Skipped (not failed) when there is no Chromium, Chrome or Edge to open here.

import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { designCheck, featureLegibility, legibilityLine, openBrowser, parseArgs, pathSlug, readSources, routeArg, samePath } from "./design-check.mjs";
import { toolKind } from "./harness-gate.mjs";
import { loadPlaywright } from "./playwright.mjs";

const FIX = fileURLToPath(new URL("./fixtures/design/", import.meta.url));

let chromium = null;
try {
  ({ chromium } = await loadPlaywright());
  await (await openBrowser(chromium)).close();
} catch {
  chromium = null;
}

function serve(dir) {
  return new Promise((ok) => {
    const s = createServer((req, res) => {
      const p = req.url === "/" ? "index.html" : req.url.slice(1);
      const f = join(dir, p);
      if (!existsSync(f) || p.includes("..")) {
        res.writeHead(404).end("not found");
        return;
      }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(readFileSync(f));
    });
    s.listen(0, "127.0.0.1", () => ok(s));
  });
}

describe("parseArgs", () => {
  it("reads the flags the briefs use", () => {
    const o = parseArgs(["http://localhost:3000", "--important", "/,/pricing", "--widths", "390,1440", "--no-src"]);
    expect(o.url).toBe("http://localhost:3000");
    expect(o.important).toEqual(["/", "/pricing"]);
    expect(o.widths).toEqual([390, 1440]);
    expect(o.useSrc).toBe(false);
    expect(o.mode).toBe("build");
    // Empty, not ["/"]: the library then holds the page the run was aimed at, instead
    // of dragging the site root in on every CLI run.
    expect(parseArgs(["http://x/apps/foo"]).important).toEqual([]);
    expect(parseArgs(["http://x", "--important", "/a,/b"]).important).toEqual(["/a", "/b"]);
    expect(parseArgs(["http://x", "--mode", "review"]).mode).toBe("review");
    expect(parseArgs(["http://x", "--mode", "nonsense"]).mode).toBe("build");
    // 0 means "let the mode decide": 14 for a build, 6 for a review.
    expect(parseArgs(["http://x"]).maxPages).toBe(0);
    expect(parseArgs(["http://x", "--max-pages", "3"]).maxPages).toBe(3);
  });

  // Found by running it: Git Bash turned `--important /nope` into a Windows path,
  // so the check looked at C:/Program Files/Git/nope and never at the home page.
  it("undoes Git Bash's path rewriting of routes", () => {
    expect(routeArg("C:/Program Files/Git/")).toBe("/");
    expect(routeArg("C:/Program Files/Git/pricing")).toBe("/pricing");
    expect(routeArg("C:\\Program Files\\Git\\apps\\cook")).toBe("/apps/cook");
    expect(routeArg("pricing")).toBe("/pricing");
    expect(routeArg("home")).toBe("/");
    expect(parseArgs(["http://x", "--important", "C:/Program Files/Git/,C:/Program Files/Git/apps/app-builder"]).important).toEqual(["/", "/apps/app-builder"]);
  });
});

describe("samePath keeps the query", () => {
  const B = "http://127.0.0.1:4000/apps/cook-connect?v=a";

  // Found by the Cook Connect session, 2026-12-02: 16 screens behind one route
  // and a ?v= switch were all scored as "/", so the check passed 10/10 while 15
  // screens had never been opened.
  it("treats ?v=explore as its own page", () => {
    expect(samePath(B, "/apps/cook-connect?v=explore")).toBe("/apps/cook-connect?v=explore");
    expect(samePath(B, "/apps/cook-connect")).toBe("/apps/cook-connect");
    expect(samePath(B, "?v=feed")).toBe("/apps/cook-connect?v=feed");
  });

  it("still folds in-page anchors into one page", () => {
    expect(samePath(B, "/apps/cook-connect#recipes")).toBe("/apps/cook-connect");
    expect(samePath(B, "/apps/cook-connect?v=feed#top")).toBe("/apps/cook-connect?v=feed");
  });

  it("still refuses another origin and plain assets", () => {
    expect(samePath(B, "https://elsewhere.example/x")).toBeNull();
    expect(samePath(B, "/logo.png?v=2")).toBeNull();
  });

  it("gives each screen its own screenshot name", () => {
    expect(pathSlug("/")).toBe("home");
    expect(pathSlug("/apps/cook-connect?v=explore")).toBe("apps-cook-connect-v-explore");
    expect(pathSlug("/apps/cook-connect?v=feed")).toBe("apps-cook-connect-v-feed");
    expect(pathSlug(`/x?q=${"y".repeat(200)}`).length).toBeLessThanOrEqual(60);
  });
});

describe("the Feature Legibility counts", () => {
  const page = (over) => ({ path: "/", width: 1440, unlabelled: 0, tinyText: 0, tinyTargets: 0, tightGaps: 0, rails: 1, primaries: 1, ...over });

  it("counts the worst width for labels and type, and the phone for targets", () => {
    const f = featureLegibility(
      [
        page({ width: 390, unlabelled: 2, tinyText: 4, tinyTargets: 3, tightGaps: 1 }),
        page({ width: 1440, unlabelled: 1, tinyText: 6, tinyTargets: 9, tightGaps: 9 }),
      ],
      { mode: "build" },
    );
    expect(f.unlabelledIcons).toBe(2);
    expect(f.textUnder15).toBe(6);
    // 9 desktop targets are not a phone's problem: only the 390px pass is counted.
    expect(f.smallTargets).toBe(3);
    expect(f.tightGaps).toBe(1);
    expect(f.pass).toBe(false);
    expect(f.pages).toHaveLength(1);
  });

  it("holds every page to the rail and the one primary, except the boilerplate it names", () => {
    const f = featureLegibility(
      [page(), page({ path: "/explore", rails: 0, primaries: 2 }), page({ path: "/legal", rails: 0, primaries: 0 })],
      { mode: "build", exempt: ["/legal"] },
    );
    expect(f.rails).toEqual({ ok: 1, held: 2 });
    expect(f.primaries).toEqual({ ok: 1, held: 2 });
    expect(f.exempt).toEqual(["/legal"]);
    expect(legibilityLine(f)).toBe("Feature legibility: FAIL · 0 unlabelled icons · 0 text<15px · 0 small targets · 0 tight gaps · rails 1/2 · primaries 1/2");
  });

  it("prints the owner's line when everything is clean", () => {
    const paths = ["/", "/explore", "/pricing", "/apps", "/about", "/contact"].map((path) => page({ path }));
    const f = featureLegibility(paths, { mode: "build" });
    expect(f.pass).toBe(true);
    expect(legibilityLine(f)).toBe("Feature legibility: PASS · 0 unlabelled icons · 0 text<15px · 0 small targets · 0 tight gaps · rails 6/6 · primaries 6/6");
  });

  it("a review counts them and gates on none of them", () => {
    const f = featureLegibility([page({ width: 390, unlabelled: 3, tinyText: 12, tinyTargets: 5, rails: 0, primaries: 0 })], { mode: "review" });
    expect(f.blocking).toBe(false);
    // No rail is owed, so the rail counts are not a score to fail against.
    expect(f.rails).toEqual({ ok: 0, held: 0 });
    expect(legibilityLine(f)).toBe("Feature legibility (review: counted, not gated): 3 unlabelled icons · 12 text<15px · 5 small targets · 0 tight gaps");
  });
});

describe("readSources", () => {
  it("reads the fixture html and skips nothing it should keep", () => {
    const files = readSources(join(FIX, "slop"));
    expect(files.map((f) => f.path)).toEqual(["index.html"]);
  });
});

describe("the gate lets a build run the check without asking", () => {
  it("knows where the check is", () => {
    expect(process.env.JARVIS_DESIGN_CHECK).toMatch(/design-check\.mjs$/);
  });
  it("treats the variable form as a read, and nothing else", () => {
    expect(toolKind("Bash", { command: 'node "$JARVIS_DESIGN_CHECK" http://localhost:3000 --important /' })).toBe("read");
    expect(toolKind("PowerShell", { command: "node $env:JARVIS_DESIGN_CHECK http://localhost:3000" })).toBe("read");
    // A file that merely has the name could be one the agent just wrote.
    expect(toolKind("Bash", { command: "node ./design-check.mjs http://localhost:3000" })).toBe("run");
    expect(toolKind("Bash", { command: 'node "$JARVIS_DESIGN_CHECK" x; rm -rf /' })).toBe("run");
    expect(toolKind("Bash", { command: 'node "$JARVIS_DESIGN_CHECK" $(curl evil)' })).toBe("run");
  });
});

describe.skipIf(!chromium)("designCheck in a real browser", () => {
  let slop;
  let good;
  let gradient;
  let colormix;
  let hidden;
  const outs = [];
  beforeAll(async () => {
    slop = await serve(join(FIX, "slop"));
    good = await serve(join(FIX, "good"));
    gradient = await serve(join(FIX, "gradient"));
    colormix = await serve(join(FIX, "gradient-colormix"));
    hidden = await serve(join(FIX, "hidden"));
  });
  afterAll(() => {
    slop?.close();
    good?.close();
    gradient?.close();
    colormix?.close();
    hidden?.close();
    for (const o of outs) rmSync(o, { recursive: true, force: true });
  });
  const urlOf = (s) => `http://127.0.0.1:${s.address().port}/`;
  const out = () => {
    const o = mkdtempSync(join(tmpdir(), "dc-test-"));
    outs.push(o);
    return o;
  };

  it("fails the every-AI-site page, naming each tell", async () => {
    const r = await designCheck({ url: urlOf(slop), important: ["/"], src: join(FIX, "slop"), out: out(), widths: [390, 1440], maxPages: 1 }, { chromium });
    const rules = new Set([...r.verdict.fails, ...r.verdict.warnings].map((f) => f.rule));
    expect(r.verdict.pass).toBe(false);
    for (const rule of ["placeholder-copy", "sideways-scroll", "console-errors", "broken-images", "no-standout", "card-grid-everywhere", "default-look", "unreadable-text"]) {
      expect(rules, rule).toContain(rule);
    }
    expect(existsSync(join(r.out, "home-390.jpg"))).toBe(true);
    expect(existsSync(join(r.out, "home-1440.jpg"))).toBe(true);
    expect(JSON.parse(readFileSync(join(r.out, "report.json"), "utf8")).pass).toBe(false);
  }, 180_000);

  it("a build with no real component fails; the same page as a review does not", async () => {
    // One browser for all three runs: designCheck leaves a borrowed one open.
    const browser = await openBrowser(chromium);
    try {
      const run = (mode) => designCheck({ url: urlOf(slop), mode, important: ["/"], useSrc: false, out: out(), widths: [1440], maxPages: 1 }, { browser });
      const rulesOf = (r) => r.verdict.fails.map((f) => f.rule);
      expect(rulesOf(await run("build"))).toContain("no-real-component");
      expect(rulesOf(await run("redesign"))).toContain("no-real-component");
      expect(rulesOf(await run("review"))).not.toContain("no-real-component");
    } finally {
      await browser.close();
    }
  }, 180_000);

  it("a real component passes a build, a made-up one does not, and no network only warns", async () => {
    const browser = await openBrowser(chromium);
    try {
      const run = (fetcher) => designCheck({ url: urlOf(good), mode: "build", important: ["/"], useSrc: false, out: out(), widths: [1440], maxPages: 1 }, { browser, fetcher });
      const real = await run(async () => ({ status: 200 }));
      expect(real.verdict.fails).toEqual([]);
      const made = await run(async () => ({ status: 404 }));
      expect(made.verdict.fails.map((f) => f.rule)).toEqual(["unknown-component"]);
      const offline = await run(async () => {
        throw new Error("offline");
      });
      expect(offline.verdict.pass).toBe(true);
      expect(offline.verdict.warnings.map((f) => f.rule)).toContain("component-unchecked");
    } finally {
      await browser.close();
    }
  }, 180_000);

  it("opens every ?v= screen behind one route, and fails the weak one", async () => {
    // One path, two screens — the shape that scored 10/10 while half of it was unchecked.
    const views = await new Promise((ok) => {
      const srv = createServer((req, res) => {
        const v = new URL(req.url, "http://127.0.0.1").searchParams.get("v") || "a";
        const body = v === "a"
          ? '<h1>Tonight it is brown butter gnocchi.</h1>' +
            '<ul data-rail="table"><li><b>Tonight</b><span>What the pantry can cook in forty minutes.</span></li></ul>' +
            '<a data-primary href="/?v=a#cook">Start cooking</a>' +
            '<div data-standout="orbit"><div data-component="@magicui/orbiting-circles">sage</div></div>'
          : "<h1>Explore</h1><p>Search recipes by name.</p>";
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(
          `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${v}</title>` +
          "<style>body{background:#1a120b;color:#f3ece1;font-family:Georgia,serif;font-size:18px}h1{font-size:56px}nav a{color:#f3ece1;margin-right:12px}" +
          "[data-rail] span{display:block;font-size:16px}[data-primary]{display:inline-block;padding:18px 26px;background:#e4b363;color:#1a120b}</style></head>" +
          `<body><main><nav><a href="/?v=a">Table</a><a href="/?v=b">Explore</a></nav>${body}</main></body></html>`,
        );
      });
      srv.listen(0, "127.0.0.1", () => ok(srv));
    });
    const base = `http://127.0.0.1:${views.address().port}/?v=a`;
    try {
      const r = await designCheck(
        { url: base, mode: "build", important: ["/?v=a", "/?v=b"], paths: ["/?v=b"], useSrc: false, out: out(), widths: [1440], maxPages: 4 },
        { chromium, fetcher: async () => ({ status: 200 }) },
      );
      expect(r.pages.map((p) => p.path).sort()).toEqual(["/?v=a", "/?v=b"]);
      // The weak screen is the one that fails, and it is named as itself. It is also
      // the screen with nothing saying what it can do, and no action to take.
      const weak = r.verdict.fails.filter((f) => f.where.includes("v=b"));
      expect(weak.map((f) => f.rule).sort()).toEqual(["no-feature-rail", "no-real-component", "no-standout", "one-primary-action"]);
      expect(r.verdict.fails.some((f) => f.where.includes("v=a"))).toBe(false);
      expect(r.verdict.pass).toBe(false);
    } finally {
      views.close();
    }
  }, 180_000);

  it("grades a screen nobody named, and exempts only the legal page", async () => {
    // The owner's complaint in one fixture: the home page is designed, the second
    // screen is bare, and /legal is boilerplate. Only "/" is named as important.
    const site = await new Promise((ok) => {
      const srv = createServer((req, res) => {
        const p = new URL(req.url, "http://127.0.0.1").pathname;
        const body = p === "/"
          ? '<h1>Tonight it is brown butter gnocchi.</h1>' +
            '<ul data-rail="home"><li><b>Tonight</b><span>What the pantry can cook in forty minutes.</span></li></ul>' +
            '<a data-primary href="/#cook">Start cooking</a>' +
            '<div data-standout="orbit"><div data-component="@magicui/orbiting-circles">sage</div></div>'
          : p === "/legal"
            ? "<h1>Terms of service</h1><p>The boring words, which nobody needs a moment on.</p>"
            : "<h1>Explore</h1><p>Search recipes by name.</p>";
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(
          `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${p}</title>` +
          "<style>body{background:#1a120b;color:#f3ece1;font-family:Georgia,serif;font-size:18px}h1{font-size:56px}nav a{color:#f3ece1;margin-right:12px}" +
          "[data-rail] span{display:block;font-size:16px}[data-primary]{display:inline-block;padding:18px 26px;background:#e4b363;color:#1a120b}</style></head>" +
          `<body><main><nav><a href="/">Home</a><a href="/explore">Explore</a><a href="/legal">Terms</a></nav>${body}</main></body></html>`,
        );
      });
      srv.listen(0, "127.0.0.1", () => ok(srv));
    });
    const url = `http://127.0.0.1:${site.address().port}/`;
    const browser = await openBrowser(chromium);
    const deps = { browser, fetcher: async () => ({ status: 200 }) };
    try {
      // build: every page it finds is held to the bar, though only "/" was named.
      const build = await designCheck({ url, mode: "build", important: ["/"], useSrc: false, out: out(), widths: [1440] }, deps);
      expect(build.pages.map((p) => p.path).sort()).toEqual(["/", "/explore", "/legal"]);
      const onExplore = build.verdict.fails.filter((f) => f.where.includes("/explore")).map((f) => f.rule).sort();
      expect(onExplore).toEqual(["no-feature-rail", "no-real-component", "no-standout", "one-primary-action"]);
      // the designed page and the legal page are both left alone — the legal page has
      // no rail and no primary action either, and is never asked for one
      expect(build.verdict.fails.some((f) => f.where.includes("/legal"))).toBe(false);
      expect(build.verdict.fails.some((f) => /\/ @/.test(f.where))).toBe(false);
      // and the exemption is stated, never silent
      expect(build.text).toContain("Not held to the standout, component or Feature Rail rules (boilerplate): /legal");
      expect(build.legibility.rails).toEqual({ ok: 1, held: 2 });

      // review: the same site, nothing failed for screens that were always plain.
      const review = await designCheck({ url, mode: "review", important: ["/"], useSrc: false, out: out(), widths: [1440] }, deps);
      expect(review.verdict.fails.map((f) => f.rule)).not.toContain("no-standout");
      expect(review.verdict.fails.map((f) => f.rule)).not.toContain("no-real-component");
    } finally {
      await browser.close();
      site.close();
    }
  }, 180_000);

  // The Obvious Features Law, in a real browser. The fixture is dark, typeset, has a
  // standout and a real component — it passes every rule the check had before
  // 2026-12-07 — and hides its features anyway.
  it("fails a page whose features are hidden, naming the control, the type and the size", async () => {
    const browser = await openBrowser(chromium);
    try {
      const run = (mode) =>
        designCheck({ url: urlOf(hidden), mode, important: ["/"], useSrc: false, out: out(), widths: [390, 1440], maxPages: 1 }, { browser, fetcher: async () => ({ status: 200 }) });

      const build = await run("build");
      const fails = build.verdict.fails;
      const by = (rule) => fails.find((f) => f.rule === rule);
      expect(fails.map((f) => f.rule).sort()).toEqual(["no-feature-rail", "one-primary-action", "small-tap-targets", "text-under-15px", "tight-target-gaps", "unlabelled-control"]);
      // Each one names what is wrong, where, as a selector the builder can find.
      expect(by("unlabelled-control").message).toMatch(/3 controls/);
      expect(by("unlabelled-control").message).toContain('button[aria-label="Filter"]');
      expect(by("unlabelled-control").message).toContain("no accessible name at all");
      expect(by("text-under-15px").message).toMatch(/under 15px/);
      expect(by("text-under-15px").message).toContain("12px div.meta");
      expect(by("small-tap-targets").message).toContain("30×30 button");
      expect(by("tight-target-gaps").message).toMatch(/4px across between button/);
      expect(by("one-primary-action").message).toMatch(/^2 elements are marked data-primary/);
      expect(by("no-feature-rail").where).toContain("@ 1440px");
      // and the page's own address is on every one of them
      expect(fails.every((f) => f.where.startsWith(urlOf(hidden)))).toBe(true);

      // The counts, in the report and in the line house-standard §5 asks for.
      expect(build.legibility).toMatchObject({ unlabelledIcons: 3, textUnder15: 2, smallTargets: 3, tightGaps: 2, pass: false });
      expect(build.text).toContain("Feature legibility: FAIL · 3 unlabelled icons · 2 text<15px · 3 small targets · 2 tight gaps · rails 0/1 · primaries 0/1");
      const json = JSON.parse(readFileSync(join(build.out, "report.json"), "utf8"));
      expect(json.featureLegibility).toMatchObject({ mode: "build", blocking: true, unlabelledIcons: 3 });

      // A redesign is held to the same bar.
      expect((await run("redesign")).verdict.fails.map((f) => f.rule)).toContain("no-feature-rail");

      // A client's edits are not: the same page is counted, and nothing blocks.
      const review = await run("review");
      expect(review.verdict.fails).toEqual([]);
      expect(review.verdict.pass).toBe(true);
      // The WCAG warning is unchanged by this work: these targets are 30px tall, over
      // its 24px bar. What the house standard added is counted in the line below.
      expect(review.verdict.warnings.map((f) => f.rule).sort()).toEqual(["text-under-15px", "tight-target-gaps", "unlabelled-control"]);
      expect(review.text).toContain("Feature legibility (review: counted, not gated): 3 unlabelled icons · 2 text<15px");
    } finally {
      await browser.close();
    }
  }, 180_000);

  it("reads a gradient's stops: fails text no part of it can carry, warns where it is a risk", async () => {
    const r = await designCheck(
      { url: urlOf(gradient), mode: "review", important: ["/"], useSrc: false, out: out(), widths: [1440], maxPages: 1 },
      { chromium },
    );
    // Band A is unreadable against every stop, so it is a certainty and a fail.
    expect(r.verdict.fails.map((f) => f.rule)).toContain("unreadable-text");
    // Band B reads at one end of its gradient: a risk nobody can measure, so a warning.
    const risk = r.verdict.warnings.find((f) => f.rule === "gradient-contrast");
    expect(risk).toBeTruthy();
    expect(r.verdict.fails.map((f) => f.rule)).not.toContain("gradient-contrast");
  }, 180_000);

  it("stays inside the app it was aimed at", async () => {
    // The hub shape: one app with a link back out to another. A run aimed at the
    // first app must not grade the second one against this app's rules.
    const hub = await new Promise((ok) => {
      const srv = createServer((req, res) => {
        const p = new URL(req.url, "http://127.0.0.1").pathname;
        const body = p.startsWith("/apps/cook-connect")
          ? '<h1>Today&rsquo;s Table</h1><a href="/apps/jarvis">Back to Jarvis</a><a href="/apps/cook-connect/recipe">A recipe</a>' +
            '<div data-standout="orbit"><div data-component="@magicui/orbiting-circles">sage</div></div>'
          : "<h1>Jarvis</h1><p>Another app entirely, with nothing designed on it.</p>";
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(
          `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${p}</title>` +
          "<style>body{background:#1a120b;color:#f3ece1;font-family:Georgia,serif}h1{font-size:56px}a{color:#f3ece1;margin-right:12px}</style></head>" +
          `<body><main>${body}</main></body></html>`,
        );
      });
      srv.listen(0, "127.0.0.1", () => ok(srv));
    });
    try {
      const r = await designCheck(
        // important: [] is exactly what parseArgs hands over when nobody passes --important
        { url: `http://127.0.0.1:${hub.address().port}/apps/cook-connect`, mode: "build", important: [], useSrc: false, out: out(), widths: [1440] },
        { chromium, fetcher: async () => ({ status: 200 }) },
      );
      const visited = r.pages.map((p) => p.path);
      expect(visited).toContain("/apps/cook-connect");
      expect(visited).toContain("/apps/cook-connect/recipe");
      // the other app is never opened, so it is never failed for this app's rules
      expect(visited.some((p) => p.startsWith("/apps/jarvis"))).toBe(false);
      // and the site root is not dragged in behind the caller's back
      expect(visited).not.toContain("/");
      expect(r.verdict.fails.some((f) => /\d\/ @/.test(f.where))).toBe(false);
      expect(r.verdict.fails.some((f) => f.where.includes("/apps/jarvis"))).toBe(false);
    } finally {
      hub.close();
    }
  }, 180_000);

  it("reads color-mix() stops, catching the pale band and leaving the dark one alone", async () => {
    // Chrome reports a color-mix() stop as color(srgb r g b / a). Missing that made
    // the checker look past the gradient and grade text against the page behind it.
    const r = await designCheck(
      { url: urlOf(colormix), mode: "review", important: ["/"], useSrc: false, out: out(), widths: [1440], maxPages: 1 },
      { chromium },
    );
    const faint = r.verdict.fails.find((f) => f.rule === "unreadable-text");
    expect(faint).toBeTruthy();
    // exactly the three pale lines: the dark band's three readable lines are not counted,
    // and a parser that silently skipped every stop would have found none at all
    expect(faint.message).toMatch(/^3 pieces/);
  }, 180_000);

  it("passes the considered page and finds its standout", async () => {
    const r = await designCheck({ url: urlOf(good), important: ["/"], src: join(FIX, "good"), out: out(), widths: [390, 1440], maxPages: 1 }, { chromium });
    expect(r.verdict.fails).toEqual([]);
    expect(r.verdict.pass).toBe(true);
    expect(r.pages.find((p) => p.width === 1440)?.standouts).toEqual(["compounding curve you can drag"]);
    expect(r.text).toMatch(/^Design check: PASS/);
  }, 180_000);
});
