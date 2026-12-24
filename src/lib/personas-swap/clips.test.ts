import { describe, expect, it } from "vitest";

import {
  MAX_CLIPS,
  addClips,
  clipKey,
  clipStatus,
  removeClip,
  restoreClip,
  tally,
  updateClip,
  type SwapClip,
} from "./clips";

let n = 0;
const opts = () => ({ now: new Date("2026-12-23T19:00:00Z"), id: () => `c${++n}` });
const empty: SwapClip[] = [];

describe("adding links", () => {
  it("takes one pasted link", () => {
    const { clips, added } = addClips(empty, "https://www.tiktok.com/@me/video/123", opts());
    expect(clips).toHaveLength(1);
    expect(added).toHaveLength(1);
    expect(clips[0].platform).toBe("tiktok");
    expect(clips[0].state).toBe("link");
  });

  it("takes a whole batch in one paste, newest first", () => {
    const { clips, added } = addClips(
      empty,
      "https://www.instagram.com/reel/a https://www.tiktok.com/@me/video/b https://x.com/me/status/c",
      opts(),
    );
    expect(added).toHaveLength(3);
    expect(clips.map((c) => c.platform)).toEqual(["x", "tiktok", "instagram"]);
  });

  // A share sheet wraps the URL in a caption; refusing that would make the
  // quickest way to add a clip the one thing that does not work.
  it("finds the link inside a share-sheet caption", () => {
    const { clips } = addClips(empty, "look at this one 😂 https://www.facebook.com/reel/99 so good", opts());
    expect(clips).toHaveLength(1);
    expect(clips[0].platform).toBe("facebook");
  });

  it("says how many were already there instead of silently dropping them", () => {
    const first = addClips(empty, "https://www.tiktok.com/@me/video/123", opts());
    const again = addClips(first.clips, "https://www.tiktok.com/@me/video/123/", opts());
    expect(again.added).toHaveLength(0);
    expect(again.duplicates).toBe(1);
    expect(again.clips).toHaveLength(1);
  });

  it("treats tracking junk as the same post", () => {
    expect(clipKey("https://www.instagram.com/reel/abc/?igshid=99&utm_source=ig_web")).toBe(
      clipKey("https://instagram.com/reel/abc"),
    );
  });

  it("ignores words that only look like links", () => {
    const { clips } = addClips(empty, "dinner. tomorrow. maybe", opts());
    expect(clips).toHaveLength(0);
  });

  it("carries the persona the clip is for", () => {
    const { clips } = addClips(empty, "https://www.tiktok.com/@me/video/7", {
      ...opts(),
      personaId: "p1",
      personaName: "Nova",
    });
    expect(clips[0].personaId).toBe("p1");
    expect(clips[0].personaName).toBe("Nova");
  });

  // The cap must bite the OLD end: a big paste that pushed out what it just
  // added would look exactly like the paste failing.
  it("caps the list without eating what was just pasted", () => {
    const old: SwapClip[] = Array.from({ length: MAX_CLIPS }, (_, i) => ({
      id: `old${i}`,
      url: `https://www.tiktok.com/@me/video/old${i}`,
      platform: "tiktok",
      addedAt: "2026-12-01T00:00:00.000Z",
      state: "link",
    }));
    const { clips } = addClips(old, "https://www.instagram.com/reel/new", opts());
    expect(clips).toHaveLength(MAX_CLIPS);
    expect(clips[0].url).toContain("/reel/new");
    expect(clips.some((c) => c.url.endsWith(`old${MAX_CLIPS - 1}`))).toBe(false);
  });
});

describe("changing and deleting", () => {
  const two = addClips(empty, "https://www.tiktok.com/@me/video/1 https://www.tiktok.com/@me/video/2", opts()).clips;

  it("updates one clip and leaves the others alone", () => {
    const next = updateClip(two, two[1].id, { state: "ready", videoUrl: "https://v/1.mp4" });
    expect(next[1].state).toBe("ready");
    expect(next[0].state).toBe("link");
    expect(next).toHaveLength(2);
  });

  it("never lets a patch change a clip's id", () => {
    const next = updateClip(two, two[0].id, { id: "hacked" } as Partial<SwapClip>);
    expect(next[0].id).toBe(two[0].id);
  });

  it("deletes one and can put it back where it was", () => {
    const three = addClips(two, "https://x.com/me/status/3", opts()).clips;
    const gone = removeClip(three, three[1].id);
    expect(gone.clips).toHaveLength(2);
    expect(gone.undo?.at).toBe(1);

    const back = restoreClip(gone.clips, gone.undo);
    expect(back.map((c) => c.id)).toEqual(three.map((c) => c.id));
  });

  it("does nothing for an id that is not there, and never restores twice", () => {
    expect(removeClip(two, "nope").clips).toHaveLength(2);
    expect(removeClip(two, "nope").undo).toBeNull();
    const gone = removeClip(two, two[0].id);
    const once = restoreClip(gone.clips, gone.undo);
    expect(restoreClip(once, gone.undo)).toHaveLength(2);
  });
});

describe("what it says about itself", () => {
  it("counts by state", () => {
    const clips = addClips(empty, "https://x.com/me/status/1 https://x.com/me/status/2", opts()).clips;
    const t = tally(updateClip(clips, clips[0].id, { state: "ready" }));
    expect(t).toEqual({ total: 2, ready: 1, waiting: 1, failed: 0 });
  });

  it("always has plain words for a tile with no video yet", () => {
    const clip = addClips(empty, "https://www.facebook.com/reel/1", opts()).clips[0];
    expect(clipStatus(clip, false)).toBe("Saved as a link");
    expect(clipStatus({ ...clip, state: "fetching" }, false)).toContain("when your PC is on");
    expect(clipStatus({ ...clip, state: "fetching" }, true)).toContain("now");
    expect(clipStatus({ ...clip, state: "ready" }, true)).toBe("Ready to use");
    expect(clipStatus({ ...clip, state: "failed", error: "needs a login" }, true)).toBe("needs a login");
    // A failure with no reason still says something a person can read.
    expect(clipStatus({ ...clip, state: "failed" }, true)).toBe("Couldn't fetch this one");
    for (const state of ["link", "fetching", "ready", "failed"] as const) {
      const line = clipStatus({ ...clip, state }, false);
      expect(line).not.toMatch(/undefined|null|\[object/i);
      expect(line.length).toBeGreaterThan(3);
    }
  });
});
