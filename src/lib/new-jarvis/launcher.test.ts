import { describe, expect, it } from "vitest";
import { dropMissingApps, withDefaults } from "./launcher";

describe("default favorites", () => {
  it("stars Cook Connect for a brand-new account", () => {
    const d = withDefaults({ favorites: [], recent: [], seeded: [] });
    expect(d.favorites).toEqual(["cook-connect"]);
    expect(d.seeded).toEqual(["cook-connect"]);
  });

  it("adds it for an existing account without losing their stars or duplicating", () => {
    expect(withDefaults({ favorites: ["chess"], recent: [] }).favorites).toEqual(["cook-connect", "chess"]);
    expect(withDefaults({ favorites: ["cook-connect"], recent: [] }).favorites).toEqual(["cook-connect"]);
  });

  it("never re-adds a default the person unstarred", () => {
    const d = withDefaults({ favorites: [], recent: [], seeded: ["cook-connect"] });
    expect(d.favorites).toEqual([]);
  });
});

describe("forgetting apps that no longer exist", () => {
  const at = "2026-12-29T18:00:00.000Z";
  const live = ["cook-connect", "jarvis"];

  it("drops a recent app whose slug has left the catalog", () => {
    const d = dropMissingApps(
      {
        favorites: [],
        recent: [
          { kind: "app", id: "smart-shot-videos", label: "Smart Shot Videos", at },
          { kind: "app", id: "cook-connect", label: "Cook Connect", at },
        ],
      },
      live,
    );
    expect(d.recent.map((r) => r.id)).toEqual(["cook-connect"]);
  });

  it("keeps tab entries, which are not catalog slugs", () => {
    const d = dropMissingApps(
      { favorites: [], recent: [{ kind: "tab", id: "plugins", label: "Apps", at }] },
      live,
    );
    expect(d.recent.map((r) => r.id)).toEqual(["plugins"]);
  });

  it("unstars a favorite pointing at a removed app", () => {
    const d = dropMissingApps({ favorites: ["std-safe", "cook-connect"], recent: [] }, live);
    expect(d.favorites).toEqual(["cook-connect"]);
  });

  it("returns the same object when nothing is stale, so React does not re-render", () => {
    const d = { favorites: ["cook-connect"], recent: [{ kind: "tab" as const, id: "chat", label: "Chat", at }] };
    expect(dropMissingApps(d, live)).toBe(d);
  });
});
