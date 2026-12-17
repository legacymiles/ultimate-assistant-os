import { describe, expect, it } from "vitest";
import { PAINTED, dropFor, dropLivesOnPoster, posterArt, splitPosters } from "./poster";
import { PROJECTS } from "@/lib/catalog";
import { DROPS } from "./linkdrop/destinations";
import { existsSync } from "node:fs";
import { join } from "node:path";

describe("poster art", () => {
  it("draws every app in the catalog, with no painted file needed", () => {
    // The whole point: star anything and it has a poster at once.
    for (const p of PROJECTS) {
      const art = posterArt(p);
      expect(posterArt(p, "tall").motif).toBe(art.motif);
      expect(Number.isFinite(art.h1)).toBe(true);
      expect(Number.isFinite(art.h2)).toBe(true);
      expect(art.motif).toBeTruthy();
    }
  });

  it("carries the app's own two hues, not a theme colour", () => {
    const cook = PROJECTS.find((p) => p.slug === "cook-connect")!;
    const art = posterArt(cook);
    expect([art.h1, art.h2]).toEqual(cook.hue);
  });

  it("mirrors the app's icon style, so a poster looks like its icon", () => {
    const cook = PROJECTS.find((p) => p.slug === "cook-connect")!;
    expect(posterArt(cook).motif).toBe(cook.iconStyle);
  });

  it("falls back to a figure when a later app ships without a style", () => {
    // Guards an app added by someone who left iconStyle off: a poster with no
    // motif renders as an empty rectangle, which looks like a bug.
    const art = posterArt({ slug: "x", hue: [10, 200], iconStyle: undefined as never });
    expect(art.motif).toBe("rings");
  });

  it("uses painted key art when it exists, at the shape asked for", () => {
    const app = { slug: "cook-connect", hue: [24, 145] as [number, number], iconStyle: "orbit" as const };
    expect(posterArt(app, "wide").image).toBe(PAINTED["cook-connect"].wide);
    expect(posterArt(app, "tall").image).toBe(PAINTED["cook-connect"].tall);
  });

  it("paints the two shapes as different pictures, never one cropped", () => {
    // A 16:7 billboard cropped to a 2:3 spine keeps a seventh of the picture,
    // which is how a composed poster turns into a detail of a poster.
    for (const [slug, p] of Object.entries(PAINTED)) {
      expect(p.wide, slug).not.toBe(p.tall);
      expect(p.wide, slug).toMatch(/^\/posters\/.+\.webp$/);
      expect(p.tall, slug).toMatch(/^\/posters\/.+\.webp$/);
    }
  });

  it("has the picture on disk for every painted entry", () => {
    // A named file that is not there is a card that renders as a hole, and
    // nothing else in the build would catch it.
    for (const p of Object.values(PAINTED)) {
      for (const rel of [p.wide, p.tall]) {
        expect(existsSync(join(process.cwd(), "public", rel)), rel).toBe(true);
      }
    }
  });

  it("only paints apps that are really in the catalog", () => {
    for (const slug of Object.keys(PAINTED)) {
      expect(PROJECTS.some((p) => p.slug === slug), slug).toBe(true);
    }
  });

  it("falls back to drawn art for an app with no painted poster", () => {
    const art = posterArt({ slug: "gods-eye-view", hue: [210, 150], iconStyle: "mesh" }, "tall");
    expect(art.image).toBeUndefined();
    expect(art.motif).toBe("mesh");
  });
});

describe("billboard and spines", () => {
  it("gives nothing back when nothing is starred", () => {
    expect(splitPosters([])).toEqual({ lead: null, rest: [] });
  });

  it("makes a single starred app the billboard, with no spines", () => {
    expect(splitPosters(["a"])).toEqual({ lead: "a", rest: [] });
  });

  it("puts the first starred app on the billboard and the rest on spines", () => {
    expect(splitPosters(["a", "b", "c"])).toEqual({ lead: "a", rest: ["b", "c"] });
  });
});

describe("where a link box lives", () => {
  it("knows which apps take links", () => {
    expect(dropFor("cook-connect")).toBe("cook-connect");
    expect(dropFor("viral-studio-content")).toBe("viral-studio");
    expect(dropFor("youtube-videos")).toBe("youtube-videos");
  });

  it("gives nothing for an app that takes no links", () => {
    expect(dropFor("seedance-studio")).toBeNull();
    expect(dropFor("not-an-app")).toBeNull();
  });

  it("covers every registered destination", () => {
    for (const d of DROPS) expect(dropFor(d.slug)).toBe(d.id);
  });

  it("puts the box on the poster once the app is starred", () => {
    expect(dropLivesOnPoster("cook-connect", ["cook-connect"])).toBe(true);
  });

  it("leaves the box in the widget while the app is not starred", () => {
    // This is the half that stops starring from taking a feature away.
    expect(dropLivesOnPoster("youtube-videos", ["cook-connect"])).toBe(false);
  });

  it("keeps the box in the widget for an app starred but without a poster", () => {
    // The bug this caught on the real page: YouTube videos is in WIDGET_SLUGS,
    // so it has no App plugins entry and gets no poster even when starred.
    // Passing the raw stars here hid its widget box for a poster that did not
    // exist, and the box left the page. Callers pass apps WITH posters.
    expect(dropLivesOnPoster("youtube-videos", [])).toBe(false);
  });

  it("never claims a poster box for an app that takes no links", () => {
    expect(dropLivesOnPoster("seedance-studio", ["seedance-studio"])).toBe(false);
  });
});
