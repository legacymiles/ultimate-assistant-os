import { describe, expect, it } from "vitest";

import { PROJECTS } from "@/lib/catalog";
import { routeAccess } from "@/lib/hubAccess";
import { appCount, appsByCategory, frontPageApps, openApps } from "./apps";
import { SAYS, START_LINES, matchApp, rankApps } from "./match";

const apps = frontPageApps();

describe("the apps the front page shows", () => {
  it("are the live ones with somewhere to go, and nothing else", () => {
    expect(apps.length).toBeGreaterThan(40);
    for (const a of apps) {
      expect(a.href).toMatch(/^(\/|https?:)/);
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.tag.length).toBeGreaterThan(0);
    }
    const dropped = PROJECTS.filter((p) => p.status !== "live").map(
      (p) => p.slug,
    );
    for (const slug of dropped)
      expect(apps.some((a) => a.slug === slug)).toBe(false);
  });

  it("knows which ones a stranger can really open, from the access rules themselves", () => {
    const open = openApps(apps);
    // Not a hard-coded list: these are whatever hubAccess currently lets
    // through. The point of the test is that SOME are open and most are not,
    // so the page can invite people in truthfully instead of guessing.
    expect(open.length).toBeGreaterThan(0);
    expect(open.length).toBeLessThan(apps.length);
    for (const a of open) expect(a.openNow).toBe(true);
    expect(routeAccess("/apps/jarvis", new Set())).not.toBe("public");
    expect(apps.find((a) => a.slug === "jarvis")?.openNow).toBe(false);
  });

  it("only offers to run an app in place when it is open AND allowed to be framed", () => {
    const apps = frontPageApps();
    const framable = apps.filter((a) => a.framable);
    expect(framable.length).toBeGreaterThan(0);
    // Nothing runs on the front page that a stranger would hit a sign-in wall
    // inside: the frame would show them a login box with no way to understand
    // why, which is the dead end the house rules forbid.
    for (const a of framable) expect(a.openNow).toBe(true);
    // And nothing the catalog has ruled out of previews either. Jarvis Remote
    // is the case that matters: its route is public, but framing it would show
    // the owner's devices, so it is on UNPREVIEWABLE and must stay off here.
    expect(apps.find((a) => a.slug === "jarvis-remote")?.openNow).toBe(true);
    expect(apps.find((a) => a.slug === "jarvis-remote")?.framable).toBe(false);
  });

  it("counts itself rather than carrying a number someone typed", () => {
    expect(appCount(apps)).toBe(apps.length);
  });

  it("breaks into chapters with nothing empty and nothing lost", () => {
    const chapters = appsByCategory(apps);
    expect(chapters.length).toBeGreaterThan(1);
    for (const c of chapters) expect(c.apps.length).toBeGreaterThan(0);
    expect(chapters.reduce((n, c) => n + c.apps.length, 0)).toBe(apps.length);
  });
});

describe("the four lines under the box", () => {
  it("each light the app they are wired to", () => {
    for (const line of START_LINES) {
      const app = matchApp(line.text, apps);
      expect(
        app,
        `"${line.text}" lit ${app?.slug ?? "nothing"}`,
      ).not.toBeNull();
      expect(app?.slug, `"${line.text}"`).toBe(line.slug);
    }
  });

  it("point at apps that still exist", () => {
    for (const line of START_LINES) {
      expect(
        apps.some((a) => a.slug === line.slug),
        line.slug,
      ).toBe(true);
    }
  });
});

describe("what lights up while you type", () => {
  it("leaves the haze alone until there is something to go on", () => {
    for (const vague of ["", "a", "ma", "the", "i want", "   "]) {
      expect(matchApp(vague, apps), vague).toBeNull();
    }
  });

  it("reads the intent, not just the app's own name", () => {
    expect(matchApp("i need a recipe for tonight", apps)?.slug).toBe(
      "cook-connect",
    );
    expect(matchApp("where are my keys", apps)?.slug).toBe("find-my-life");
    expect(matchApp("turn this track into a music video", apps)?.slug).toBe(
      "seedance-studio",
    );
  });

  it("still finds an app the person names outright", () => {
    expect(matchApp("open cook connect", apps)?.slug).toBe("cook-connect");
    expect(matchApp("god's eye view", apps)?.slug).toBe("gods-eye-view");
  });

  it("ranks, so the runners-up can be dimmed instead of hidden", () => {
    const ranked = rankApps("make me a music video for this song", apps);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].app.slug).toBe("seedance-studio");
    for (let i = 1; i < ranked.length; i += 1) {
      expect(ranked[i - 1].score).toBeGreaterThanOrEqual(ranked[i].score);
    }
  });
});

describe("the typed-phrase table", () => {
  it("has no key left behind by a rename", () => {
    const slugs = new Set(PROJECTS.map((p) => p.slug));
    for (const slug of Object.keys(SAYS)) {
      expect(
        slugs.has(slug),
        `SAYS["${slug}"] names no app in the catalog`,
      ).toBe(true);
    }
  });

  it("only speaks for apps a visitor can actually reach", () => {
    const reachable = new Set(apps.map((a) => a.slug));
    for (const slug of Object.keys(SAYS)) {
      expect(
        reachable.has(slug),
        `SAYS["${slug}"] is not on the front page`,
      ).toBe(true);
    }
  });
});
