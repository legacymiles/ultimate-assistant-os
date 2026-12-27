import { describe, expect, it } from "vitest";
import { actionFor, busyLine, canAccept, hintFrom } from "./createChat";
import { acceptIntent } from "./createChat";

const turn = (over: Partial<Parameters<typeof actionFor>[0]> = {}) => ({
  text: "",
  pictures: 0,
  hasDraft: false,
  awaitingName: false,
  ...over,
});

describe("what one box does", () => {
  it("reads the pictures when a turn carries any, whatever else is true", () => {
    expect(actionFor(turn({ pictures: 1 }))).toBe("read");
    expect(actionFor(turn({ pictures: 2, text: "colder", hasDraft: true }))).toBe("read");
  });

  it("changes the style when there is one and the turn is words", () => {
    expect(actionFor(turn({ text: "colder, keep the grain", hasDraft: true }))).toBe("change");
  });

  it("starts a style from words alone, with no picture at all", () => {
    // The owner's words: "i can talk to my website about the style that i
    // want". Before this, Create could not begin without an upload.
    expect(actionFor(turn({ text: "a 90s disposable camera look" }))).toBe("start");
  });

  it("takes the next sentence as the name once it has asked for one", () => {
    expect(actionFor(turn({ text: "Direct Flash Night", hasDraft: true, awaitingName: true }))).toBe("name");
    // Still a name even when it reads like an instruction - it asked.
    expect(actionFor(turn({ text: "colder", hasDraft: true, awaitingName: true }))).toBe("name");
  });

  it("does nothing on an empty turn, or while one is in flight", () => {
    expect(actionFor(turn())).toBe("nothing");
    expect(actionFor(turn({ text: "   " }))).toBe("nothing");
    expect(actionFor(turn({ text: "colder", hasDraft: true, busy: true }))).toBe("nothing");
    // A picture with no words is still a read; a BUSY one is not.
    expect(actionFor(turn({ pictures: 1, busy: true }))).toBe("nothing");
  });

  it("never loses a picture to a pending name", () => {
    // A picture is the one thing that cannot be re-typed, so an upload beats
    // the name it just asked for - with or without words on the turn.
    expect(actionFor(turn({ awaitingName: true, pictures: 1 }))).toBe("read");
    expect(actionFor(turn({ awaitingName: true, pictures: 1, text: "this one instead" }))).toBe("read");
    expect(actionFor(turn({ awaitingName: true }))).toBe("nothing");
  });
});

describe("the hint that rides with a picture", () => {
  it("is the chat sentence itself, trimmed", () => {
    expect(hintFrom("  the hard flash  ")).toBe("the hard flash");
  });

  it("is capped, so a long story does not become the whole prompt", () => {
    expect(hintFrom("x".repeat(900))).toHaveLength(400);
  });
});

describe("accepting", () => {
  it("needs a usable spec and a name, and nothing else", () => {
    expect(canAccept({ usable: true, name: "Direct Flash Night" })).toBe(true);
    expect(canAccept({ usable: false, name: "Direct Flash Night" })).toBe(false);
    expect(canAccept({ usable: true, name: "   " })).toBe(false);
    expect(canAccept({ usable: true, name: "Flash", busy: true })).toBe(false);
  });
});

describe("what it says while it works", () => {
  it("names the real job, never 'processing'", () => {
    expect(busyLine("read")).toMatch(/Reading your picture/);
    expect(busyLine("start")).toMatch(/Writing the style/);
    expect(busyLine("change")).toMatch(/Changing it/);
    expect(busyLine("name")).toMatch(/Saving it/);
    expect(busyLine("nothing")).toBe("");
  });
});

import { directorNeedsPicture } from "./createChat";

describe("when the Director needs to see the picture", () => {
  const read = { hasOverview: true, filled: 14 };

  it("leaves it off a turn that only moves the style — it is already written down", () => {
    expect(directorNeedsPicture("I love the lighting, but make the colours more vibrant", read)).toBe(false);
    expect(directorNeedsPicture("Make it feel more like a luxury editorial", read)).toBe(false);
    expect(directorNeedsPicture("Keep the overall aesthetic but make it less surreal", read)).toBe(false);
    expect(directorNeedsPicture("Give me more of that frozen-action photography", read)).toBe(false);
  });

  it("sends it when they talk about the picture itself", () => {
    expect(directorNeedsPicture("What do you see in my picture?", read)).toBe(true);
    expect(directorNeedsPicture("you missed the grain", read)).toBe(true);
    expect(directorNeedsPicture("the light in the photo is harder than that", read)).toBe(true);
    expect(directorNeedsPicture("fill in the blank fields", read)).toBe(true);
  });

  it("sends it whenever the style has not really been read yet", () => {
    expect(directorNeedsPicture("make it colder", { hasOverview: false, filled: 14 })).toBe(true);
    expect(directorNeedsPicture("make it colder", { hasOverview: true, filled: 4 })).toBe(true);
  });
});

describe("accepting right in the answer", () => {
  const turn = { pictures: 0, hasDraft: true, awaitingName: false, usable: true };

  it.each(["save it", "Accept", "perfect", "Perfect, save it!", "yes save it", "that's it", "love it, keep it", "lock it in", "ok accept this"])(
    "takes %j as a yes",
    (text) => {
      expect(actionFor({ ...turn, text })).toBe("accept");
    },
  );

  it.each(["keep it warmer", "save the grain", "perfect, but colder", "keep the lighting", "yes but more contrast", "make it public", "perfect skin", "it's good but darker"])(
    "keeps %j as a change, never a save",
    (text) => {
      expect(actionFor({ ...turn, text })).toBe("change");
    },
  );

  it("reads public or private from the same sentence", () => {
    expect(acceptIntent("yes, make it public")).toEqual({ visibility: "public" });
    expect(acceptIntent("publish it")).toEqual({ visibility: "public" });
    expect(acceptIntent("save it, just for me")).toEqual({ visibility: "private" });
    expect(acceptIntent("save it as public")).toEqual({ visibility: "public" });
  });

  it("takes a name from 'save it as …' and keeps its spelling", () => {
    expect(acceptIntent("save it as Lunar Fable")).toEqual({ name: "Lunar Fable" });
    expect(acceptIntent("Perfect, call it “Neon Rain”")).toEqual({ name: "Neon Rain" });
    expect(actionFor({ ...turn, text: "save it as Lunar Fable" })).toBe("accept");
  });

  it("never saves a style that is not ready, or with no style at all", () => {
    expect(actionFor({ ...turn, usable: false, text: "save it" })).toBe("change");
    expect(actionFor({ ...turn, hasDraft: false, usable: false, text: "save it" })).toBe("start");
  });

  it("lets a picture and a pending name win, as before", () => {
    expect(actionFor({ ...turn, pictures: 1, text: "save it" })).toBe("read");
    expect(actionFor({ ...turn, awaitingName: true, text: "Save It" })).toBe("name");
  });

  it("says it is saving", () => {
    expect(busyLine("accept")).toBe("Saving it…");
  });
});
