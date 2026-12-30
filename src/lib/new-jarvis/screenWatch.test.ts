import { afterEach, describe, expect, it, vi } from "vitest";
import { asksToStop, asksToWatch, lookedLine, ScreenWatch, surfaceName } from "./screenWatch";

class Track extends EventTarget {
  enabled = true;
  stopped = false;
  stop() {
    this.stopped = true;
  }
  getSettings() {
    return { displaySurface: "monitor" };
  }
}
const shot = new File(["x"], "your-screen.jpg", { type: "image/jpeg" });

function setup(grab: () => Promise<File> = async () => shot) {
  const track = new Track();
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  const ask = vi.fn(async () => stream);
  vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia: ask } });
  return { track, ask, watch: new ScreenWatch(grab) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ScreenWatch", () => {
  it("is watching only while a screen is really shared", async () => {
    const { watch, track } = setup();
    expect(watch.get().status).toBe("off");
    expect(await watch.start()).toBe(true);
    expect(watch.get()).toMatchObject({ status: "watching", what: "Entire screen" });
    watch.stop();
    expect(track.stopped).toBe(true);
    expect(watch.get()).toMatchObject({ status: "off", stream: null, note: "" });
  });

  it("turns off when the browser's own Stop sharing is pressed, and says so", async () => {
    const { watch, track } = setup();
    await watch.start();
    track.dispatchEvent(new Event("ended"));
    expect(watch.get().status).toBe("off");
    expect(watch.get().note).toContain("stopped watching");
  });

  it("never keeps a screen that was picked after it was turned off", async () => {
    const { watch, track } = setup();
    const going = watch.start();
    watch.stop();
    expect(await going).toBe(false);
    expect(track.stopped).toBe(true);
    expect(watch.get().status).toBe("off");
  });

  it("looks only when watching, and stamps when it looked", async () => {
    const { watch } = setup();
    expect(await watch.look()).toBeNull();
    await watch.start();
    expect(await watch.look(() => 5000)).toBe(shot);
    expect(watch.get().lookedAt).toBe(5000);
  });

  it("is blind while paused", async () => {
    const { watch, track } = setup();
    await watch.start();
    watch.pause();
    expect(track.enabled).toBe(false);
    expect(await watch.look()).toBeNull();
    watch.resume();
    expect(track.enabled).toBe(true);
    expect(await watch.look()).toBe(shot);
  });

  it("drops a picture still being taken when it was turned off", async () => {
    let land: (f: File) => void = () => {};
    const { watch } = setup(() => new Promise<File>((r) => (land = r)));
    await watch.start();
    const looking = watch.look();
    watch.stop();
    land(shot);
    expect(await looking).toBeNull();
  });

  it("treats a no as an answer, not a fault", async () => {
    const { watch, ask } = setup();
    ask.mockRejectedValueOnce(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    expect(await watch.start()).toBe(false);
    expect(watch.get()).toMatchObject({ status: "off", note: "No screen was shared, so I'm not watching." });
  });

  it("tells a phone what to do instead", async () => {
    vi.stubGlobal("navigator", {});
    const watch = new ScreenWatch();
    expect(await watch.start()).toBe(false);
    expect(watch.get().note).toContain("add a photo");
  });
});

describe("words", () => {
  it("hears a request to look at the screen, and not talk about screens", () => {
    for (const yes of ["watch my entire screen", "can you read my whole screen and help me pick", "look at my screen", "read the screen for me", "share my screen"]) expect(asksToWatch(yes), yes).toBe(true);
    for (const no of ["build me a login screen", "make the start screen bigger", "how do I check my screen time", "read my screenshot", "stop watching my screen", "what is on my calendar"]) expect(asksToWatch(no), no).toBe(false);
    expect(asksToStop("ok stop watching my screen")).toBe(true);
    expect(asksToStop("watch my screen")).toBe(false);
  });

  it("offers to share, and can be put away", () => {
    const watch = new ScreenWatch();
    watch.offer("Tap Share my screen.");
    expect(watch.get()).toMatchObject({ status: "off", note: "Tap Share my screen." });
    watch.stop();
    expect(watch.get().note).toBe("");
  });

  it("names what was shared and when it was looked at", () => {
    expect(surfaceName("window")).toBe("A window");
    expect(surfaceName(undefined)).toBe("Your screen");
    expect(lookedLine(null, 0)).toContain("Ask something");
    expect(lookedLine(0, 1000)).toBe("Looked just now.");
    expect(lookedLine(0, 12_000)).toBe("Last looked 12 seconds ago.");
    expect(lookedLine(0, 60_000)).toBe("Last looked 1 minute ago.");
  });
});
