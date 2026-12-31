import { describe, expect, it } from "vitest";
import { claimNext, fail, finish, MAX_TRIES, planSite, publicView, redraw, release, STALE_MS, type MediaDoc } from "./plan";

const empty: MediaDoc = { sites: [] };
const media = [
  { slot: "hero", type: "video", shows: "slow push along a rainy neon street" },
  { slot: "Feed Posts", type: "image", count: 2, shows: "photoreal creator posts in evening light" },
  { slot: "globe", type: "3d", shows: "a globe made of thin glass lines" },
];
const plan = (doc = empty, m: unknown = media, now = 1) => planSite(doc, "My Site", m, now);

describe("site media queue", () => {
  it("turns a brief's media into slots and leaves 3D to the code", () => {
    expect(plan().sites[0].slug).toBe("my-site");
    expect(plan().sites[0].slots.map((s) => s.id)).toEqual(["hero", "feed-posts-1", "feed-posts-2"]);
  });

  it("refuses a slot nobody described", () => {
    expect(() => plan(empty, [{ slot: "hero", type: "image", shows: "? pictures" }])).toThrow(/well enough to draw/);
  });

  it("hands out pictures before video, one at a time, and only what this PC can draw", () => {
    const a = claimNext(plan(), ["image", "video"], 10);
    expect(a.job?.id).toBe("feed-posts-1");
    const b = claimNext(a.doc, ["image", "video"], 11);
    expect(b.job?.id).toBe("feed-posts-2");
    expect(claimNext(b.doc, ["image"], 12).job).toBeNull();
    expect(claimNext(b.doc, ["image", "video"], 12).job?.id).toBe("hero");
  });

  it("gives a job back out when the PC went to sleep holding it", () => {
    const one = [media[0]];
    const a = claimNext(plan(empty, one), ["video"], 10);
    expect(claimNext(a.doc, ["video"], 20).job).toBeNull();
    expect(claimNext(a.doc, ["video"], 11 + STALE_MS).job?.id).toBe("hero");
  });

  it("tries a failure again, then stops and says why", () => {
    let doc = plan(empty, [media[0]]);
    for (let i = 0; i < MAX_TRIES; i++) {
      const c = claimNext(doc, ["video"], i);
      expect(c.job).not.toBeNull();
      doc = fail(c.doc, "my-site", "hero", "out of memory", i);
    }
    expect(doc.sites[0].slots[0]).toMatchObject({ status: "failed", error: "out of memory" });
    expect(claimNext(doc, ["video"], 99).job).toBeNull();
    expect(claimNext(redraw(doc, "my-site", "hero", 100), ["video"], 101).job?.id).toBe("hero");
  });

  it("does not spend a try when the card was busy", () => {
    const c = claimNext(plan(empty, [media[0]]), ["video"], 1);
    expect(release(c.doc, "my-site", "hero", 2).sites[0].slots[0]).toMatchObject({ status: "queued", tries: 0 });
  });

  it("keeps finished art when a site is planned again, and redraws only what was reworded", () => {
    const done = finish(plan(), "my-site", "hero", "my-site/hero.mp4", "H3", 50);
    expect(plan(done, media, 60).sites[0].slots[0].status).toBe("ready");
    const again = plan(done, [{ ...media[0], shows: "a sunrise over a calm harbour town" }], 60).sites[0].slots[0];
    expect(again).toMatchObject({ status: "queued", key: "my-site/hero.mp4" });
  });

  it("tells the public page only what is finished", () => {
    const v = publicView(finish(plan(), "my-site", "hero", "my-site/hero.mp4", "H3", 50), "my-site");
    expect(v).toEqual({ ready: [{ id: "hero", kind: "video", src: "/api/site-media/file?site=my-site&slot=hero&v=50" }], pending: 2 });
    expect(JSON.stringify(v)).not.toContain("neon");
    expect(publicView(empty, "nope")).toEqual({ ready: [], pending: 0 });
  });
});
