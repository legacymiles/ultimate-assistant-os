import { describe, expect, it } from "vitest";

import { avatarName, buildingLine, checkPhoto, photoRefusal, readAvatar } from "./avatar";

describe("checkPhoto", () => {
  it("takes the three formats Anam takes", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(checkPhoto({ type, size: 400_000 })).toBeNull();
    }
  });

  it("names the format when it is one Anam won't take", () => {
    expect(checkPhoto({ type: "image/heic", size: 400_000 })).toContain("JPEG, PNG or WebP");
  });

  it("says a document is not a picture", () => {
    expect(checkPhoto({ type: "application/pdf", size: 4_000 })).toContain("isn't a picture");
  });

  // The commonest failure is a modern phone photo, which is routinely over
  // 4.5 MB. Saying the actual size is what makes "it's too big" actionable.
  it("gives the photo's own size when it is too big", () => {
    const why = checkPhoto({ type: "image/jpeg", size: 9_200_000 });
    expect(why).toContain("9.2 MB");
    expect(why).toContain("4.5 MB");
  });

  it("refuses an empty file", () => {
    expect(checkPhoto({ type: "image/png", size: 0 })).toContain("empty");
  });
});

describe("avatarName", () => {
  it("keeps a reasonable name", () => {
    expect(avatarName("  Osh  ")).toBe("Osh");
  });

  it("collapses the whitespace a paste brings", () => {
    expect(avatarName("My   best\nphoto")).toBe("My best photo");
  });

  // Anam's floor is three characters, so anything shorter must become
  // something rather than fail the call.
  it("falls back rather than sending a name Anam will refuse", () => {
    expect(avatarName("")).toBe("My face");
    expect(avatarName("Al")).toBe("My face");
  });

  it("never exceeds Anam's fifty", () => {
    expect(avatarName("x".repeat(80))).toHaveLength(50);
  });
});

describe("photoRefusal", () => {
  // Each of these is a different thing for the person to DO. Collapsing them
  // into one message is what throws the useful half of the answer away.
  it("tells a wide crop to crop closer", () => {
    expect(photoRefusal("framing_too_wide", 422)).toContain("Crop it closer");
  });

  it("tells a blocked photo what kind of photo works", () => {
    expect(photoRefusal("moderation_blocked", 422)).toContain("one adult");
    expect(photoRefusal("outpaint_content_blocked", 422)).toContain("one adult");
  });

  it("tells an unreadable image to use a clearer one", () => {
    expect(photoRefusal("image_unprocessable", 422)).toContain("couldn't read");
  });

  it("says to wait when Anam is busy", () => {
    expect(photoRefusal("CREATION_BUSY", 429)).toContain("Wait a few seconds");
    expect(photoRefusal("creation_in_progress", 409)).toContain("already being built");
  });

  it("says the account can't do it on a 403, without blaming the photo", () => {
    expect(photoRefusal(undefined, 403)).toContain("can't build custom faces");
  });

  it("names the daily limit on a 429 with no code", () => {
    expect(photoRefusal(undefined, 429)).toContain("ten a day");
  });

  it("falls back to the action that always helps", () => {
    expect(photoRefusal("something_new_from_anam", 422)).toContain("different head-and-shoulders");
  });
});

describe("readAvatar", () => {
  it("reads Anam's own field names", () => {
    const a = readAvatar({ id: "av_1", displayName: "Osh", portraitImageUrl: "p.jpg", videoUrl: "v.mp4" });
    expect(a).toEqual({ id: "av_1", name: "Osh", image: "p.jpg", ready: true });
  });

  // This is the whole "is it built yet" signal: Anam gives no status field, and
  // videoUrl is documented as null while it is still generating.
  it("calls an avatar with no video not ready", () => {
    expect(readAvatar({ id: "av_2", displayName: "Osh", videoUrl: null })?.ready).toBe(false);
    expect(readAvatar({ id: "av_2", displayName: "Osh" })?.ready).toBe(false);
  });

  it("falls back through the image fields, then to none", () => {
    expect(readAvatar({ id: "a", imageUrl: "i.jpg" })?.image).toBe("i.jpg");
    expect(readAvatar({ id: "a" })?.image).toBeNull();
  });

  it("names it by its id rather than showing nothing", () => {
    expect(readAvatar({ id: "av_3" })?.name).toBe("av_3");
  });

  it("is null for anything that isn't an avatar", () => {
    expect(readAvatar(null)).toBeNull();
    expect(readAvatar({})).toBeNull();
    expect(readAvatar({ id: "" })).toBeNull();
    expect(readAvatar("av_1")).toBeNull();
  });
});

describe("buildingLine", () => {
  it("sets the expectation at the start", () => {
    expect(buildingLine(0)).toContain("about a minute");
  });

  it("keeps saying it is working rather than going quiet", () => {
    expect(buildingLine(40_000)).toContain("Still building");
  });

  // Past the stated time the honest thing is to say it is late, not to imply
  // it has failed — it usually has not.
  it("says it is late without saying it failed", () => {
    const line = buildingLine(120_000);
    expect(line).toContain("longer than usual");
    expect(line).toContain("hasn't failed");
  });
});
