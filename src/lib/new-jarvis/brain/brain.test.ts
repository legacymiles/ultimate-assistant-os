import { describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { PROJECTS } from "@/lib/catalog";
import { APP_MAP, appsMeant, appsNamed, mapText, pagePath, placeText, resolveApp } from "./map";
import { buildBrief } from "./rules";
import { findSections, runPlaybook } from "./playbook";

describe("the app map", () => {
  it("knows every app in the catalog", () => {
    expect(APP_MAP.map((a) => a.slug).sort()).toEqual(PROJECTS.map((p) => p.slug).sort());
  });

  it("points at folders that exist", () => {
    for (const a of APP_MAP) for (const f of a.folders) expect(existsSync(f), `${a.slug}: ${f}`).toBe(true);
  });

  it("stays small enough to ride in every prompt", () => {
    expect(mapText().length).toBeLessThan(4_000);
  });

  // The owner's own words, 2026-12-28.
  it("finds Baby No Scroll however it is said", () => {
    for (const said of ["baby no scroll", "my baby no scroll app", "babynoscroll", "Baby-No-Scroll", "/apps/baby-no-scroll", "baby no scrol"]) {
      expect(resolveApp(said, APP_MAP)?.slug, said).toBe("baby-no-scroll");
    }
    expect(appsNamed("edit my baby no scroll app and make the buttons bigger").map((a) => a.slug)).toEqual(["baby-no-scroll"]);
    expect(existsSync(pagePath("baby-no-scroll"))).toBe(true);
  });

  it("does not guess between two, or invent one", () => {
    expect(resolveApp("studio", APP_MAP)).toBeNull();
    expect(resolveApp("website studio", APP_MAP)?.slug).toBe("website-studio");
    expect(resolveApp("roofing quotes", APP_MAP)).toBeNull();
    expect(appsNamed("Jarvis, edit my baby no scroll app").map((a) => a.slug)).toEqual(["baby-no-scroll"]);
    expect(appsNamed("what's on my calendar this week?")).toEqual([]);
  });
});

describe("knowing what an app is, not only where", () => {
  // Live on 2026-12-28 he answered "a baby-safe video player".
  it("says what every app is", () => {
    for (const a of APP_MAP) expect(a.about.length, a.slug).toBeGreaterThan(40);
    expect(placeText(resolveApp("baby no scroll", APP_MAP)!)).toMatch(/what it is: .*Kids Arcade/);
  });

  it("keeps the app from the message before", () => {
    const said = ["where is my baby no scroll app?", "and what does it do, in two sentences?"];
    expect(appsMeant(said).map((a) => a.slug)).toEqual(["baby-no-scroll"]);
    expect(appsMeant([...said, "now open cook connect"]).map((a) => a.slug)).toEqual(["cook-connect"]);
    expect(appsMeant(["what's on my calendar?"])).toEqual([]);
  });
});

describe("what the coding agent is told", () => {
  it("gets the owner's words, the folder, the record and felix", () => {
    const app = resolveApp("baby no scroll", APP_MAP)!;
    const brief = buildBrief("make the start button bigger", app);
    expect(brief).toContain("make the start button bigger");
    expect(brief).toContain("src/components/baby-no-scroll/");
    expect(brief).toContain("docs/apps/baby-no-scroll.md");
    expect(brief).toMatch(/CLAUDE\.md/);
    expect(brief).toMatch(/felix/);
    expect(brief).toMatch(/mockups/);
    expect(placeText(app)).toContain("/apps/baby-no-scroll");
  });
});

describe("playbook", () => {
  const md = "# Top\nhello\n\n## Mockups are shown\nthree boards first\n\n## Errors\nnothing fails silently\n";

  it("finds the part that answers", () => {
    expect(findSections(md, "mockups", 1)[0].title).toBe("Mockups are shown");
  });

  it("opens an app's record by the name the owner used", async () => {
    const read = vi.fn(async () => ({ text: "# Baby No Scroll\nA child lock.", truncated: false }));
    const out = await runPlaybook({ open: "app", name: "my baby no scroll app" }, read);
    expect(read).toHaveBeenCalledWith("docs/apps/baby-no-scroll.md");
    expect(out).toMatchObject({ found: true, slug: "baby-no-scroll" });
  });

  it("offers the list when no app matches", async () => {
    const out = await runPlaybook({ open: "app", name: "zzz" }, async () => ({ text: "", truncated: false }));
    expect(out.found).toBe(false);
  });

  it("says which rulebook it could not read, and fails when it read none", async () => {
    const some = await runPlaybook({ open: "rules", about: "errors" }, async (p) => {
      if (p === "AGENTS.md") throw new Error("404");
      return { text: md, truncated: false };
    });
    expect(some.couldNotRead).toHaveLength(1);
    await expect(runPlaybook({ open: "rules", about: "errors" }, async () => { throw new Error("no key"); })).rejects.toThrow(/no key/);
  });

  it("cannot be walked out of the skills folder", async () => {
    const read = vi.fn(async () => ({ text: "x", truncated: false }));
    await runPlaybook({ open: "skill", name: "../../.env" }, read);
    expect(read).toHaveBeenCalledWith("claude-home/skills/env/SKILL.md");
  });
});
