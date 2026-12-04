import { describe, expect, it } from "vitest";
import { PROJECTS } from "@/lib/catalog";
import { hubProjects, inJarvis, isMerged, isPlugin, MERGED_INTO, PLUGIN_SLUGS, studioPlugins, TOOLBOX_SLUGS, WIDGET_SLUGS } from "./plugins";

// Where an app shows up is decided by these lists and nothing else, and the
// way it goes wrong is silent: a card that stops being drawn looks exactly
// like an app nobody opens. Deleting a catalog entry is what killed the old
// Cookbook Genie card, so the first test here is that every slug named in
// these lists is still a real app.

const slugs = new Set(PROJECTS.map((p) => p.slug));

describe("the lists that decide where an app shows up", () => {
  it("names only apps that exist in the catalog", () => {
    // MERGED_INTO is deliberately not checked: its keys are history. An app
    // merged into a studio home keeps its catalog entry at first, but once
    // the entry is finally dropped the key stays behind to answer old links
    // (`ea-feature-list` is one). Nothing is drawn from it, so a stale key is
    // harmless — unlike these three, where a missing entry silently removes
    // a card or a widget and looks exactly like an app nobody opens.
    for (const slug of [...PLUGIN_SLUGS, ...TOOLBOX_SLUGS, ...WIDGET_SLUGS]) {
      expect(slugs.has(slug), `${slug} is listed but not in PROJECTS`).toBe(true);
    }
  });

  it("sends every merged app somewhere that exists", () => {
    for (const home of new Set(Object.values(MERGED_INTO))) {
      expect(slugs.has(home), `apps are merged into ${home}, which is not in PROJECTS`).toBe(true);
    }
  });

  it("gives every App plugin a card, with somewhere to go", () => {
    const cards = studioPlugins();
    for (const card of cards) {
      expect(card.title, `${card.slug} has no title`).toBeTruthy();
      expect(card.href, `${card.slug} has no href`).toBeTruthy();
    }
    // A merged app keeps its catalog entry but must not be drawn twice.
    for (const card of cards) expect(isMerged(card.slug)).toBe(false);
  });

  it("never shows one app in two places", () => {
    for (const p of hubProjects()) expect(inJarvis(p.slug), `${p.slug} is on the hub grid AND in Jarvis`).toBe(false);
  });
});

describe("Jarvis Tutorials", () => {
  // Renamed from Tutorial Studio on 2026-12-04, display name only.
  const card = studioPlugins().find((c) => c.slug === "tutorial-studio");

  it("is an App plugin card, not a hub tile", () => {
    expect(card).toBeDefined();
    expect(isPlugin("tutorial-studio")).toBe(true);
    expect(hubProjects().some((p) => p.slug === "tutorial-studio")).toBe(false);
  });

  it("is called Jarvis Tutorials and still lives at the old route", () => {
    expect(card?.title).toBe("Jarvis Tutorials");
    // The slug is in saved tutorials, in the per-account document's name and
    // in links already shared. Only what people read was renamed.
    expect(card?.href).toBe("/apps/tutorial-studio");
  });
});
