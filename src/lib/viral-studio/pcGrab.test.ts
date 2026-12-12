import { describe, expect, it } from "vitest";

import { canGrabWithPc, grabFailureNote, grabFileName, grabProblem, pcReady, pcWhy } from "./pcGrab";
import { UPLOAD_MAX_BYTES } from "./stuck";

const ok = {
  site: "facebook",
  signedIn: true,
  contentType: "video/mp4",
  ext: "mp4",
  size: 4_000_000,
  title: "That 1 Recipe worth SAVING!",
  caption: "",
  author: "",
  durationSec: 31,
  width: 720,
  height: 1280,
  thumbnailUrl: null,
  video: "a".repeat(200),
};

describe("when the PC is worth asking", () => {
  it("offers itself for any tile with nothing to play, whatever the site", () => {
    // yt-dlp on the PC knows ~1,800 sites, and the PC is the only route that
    // can be signed in — so this is never narrowed to Facebook.
    expect(canGrabWithPc({ play: { kind: "none" } })).toBe(true);
    expect(canGrabWithPc({ play: { kind: "file", key: "k" } })).toBe(false);
    expect(canGrabWithPc({ play: { kind: "tiktok", ref: "123" } })).toBe(false);
  });

  it("needs the helper running AND paired, and says which is missing", () => {
    expect(pcReady({ up: true, paired: true })).toBe(true);
    expect(pcReady({ up: true, paired: false })).toBe(false);
    expect(pcReady({ up: false, paired: false })).toBe(false);
    expect(pcReady(null)).toBe(false);
    expect(pcWhy({ up: true, paired: true })).toBe("");
    expect(pcWhy({ up: false, paired: false })).toMatch(/isn't running/);
    expect(pcWhy({ up: true, paired: false })).toMatch(/paired/);
  });
});

describe("checking what the PC sent back", () => {
  it("passes a real download", () => {
    expect(grabProblem(ok)).toBeNull();
  });

  it("refuses anything that isn't a video file", () => {
    // A login page saved as "video" must never reach the owner's storage.
    expect(grabProblem({ ...ok, contentType: "text/html" })).toMatch(/isn't an MP4/);
    expect(grabProblem({ ...ok, video: "" })).toMatch(/no video/);
    expect(grabProblem({ ...ok, size: 0 })).toMatch(/empty/);
    expect(grabProblem(null)).toMatch(/unreadable/);
  });

  it("refuses one the upload would reject anyway, with the size in it", () => {
    expect(grabProblem({ ...ok, size: UPLOAD_MAX_BYTES + 1 })).toMatch(/over 500 MB/);
  });
});

describe("the filename it lands under", () => {
  it("says where it came from, kept short and safe", () => {
    expect(grabFileName(ok)).toBe("that-1-recipe-worth-saving.mp4");
    expect(grabFileName({ site: "facebook", ext: "", title: "" })).toBe("facebook.mp4");
    expect(grabFileName({ site: "facebook", ext: "webm", title: "../../etc/passwd" })).toBe("etc-passwd.webm");
    expect(grabFileName({ site: "x", ext: "exe", title: "clip" })).toBe("clip.mp4");
  });
});

describe("when the PC couldn't get it either", () => {
  it("shows the helper's own sentence, which already names the next step", () => {
    const note = grabFailureNote(new Error("Facebook only shows this to a signed-in account, and the Jarvis browser on this PC isn't signed in to it yet."), "facebook");
    expect(note).toMatch(/isn't signed in/);
  });

  it("turns an older helper's 404 into the one thing that fixes it", () => {
    // The live helper may be running from an older checkout; "No route POST
    // /video/grab" is true and tells the owner nothing they can act on.
    expect(grabFailureNote(new Error("No route POST /video/grab"), "facebook")).toMatch(/older copy.*Restart it/s);
  });

  it("writes its own line when there was nothing useful to show", () => {
    expect(grabFailureNote(new Error("422"), "facebook")).toMatch(/Facebook may have taken it down/);
    expect(grabFailureNote(null, null)).toMatch(/That site/);
  });
});
