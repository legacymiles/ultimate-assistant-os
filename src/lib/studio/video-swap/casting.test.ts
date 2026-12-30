import { describe, expect, it } from "vitest";

import { OPEN_AT, castingAsk, heardLine, list, namedElsewhere, sayOpening } from "./casting";
import { MADE_UP_ROLES, lineUp, namedButNotCut, seedFromSentence, toPerson, type CastSlot } from "./intent";

const PERSONAS = [
  { id: "p1", name: "Brandy", username: "brandy.moves", avatar: "data:image/png;base64,AAA" },
  { id: "p2", name: "Kiara", username: "kiara", avatar: null },
];

describe("castingAsk — when the sheet opens", () => {
  it("opens on the owner's own sentence, with the persona already in", () => {
    const ask = castingAsk(
      "use Brandy my persona and use this video and make a video of her as the lady in this video dancing",
      PERSONAS,
    );
    expect(ask).not.toBeNull();
    expect(ask!.seed.cast.some((c) => c.asName === "Brandy")).toBe(true);
    expect(ask!.said).toContain("Brandy");
  });

  it("reads the owner's own sentence as ONE pair, not two", () => {
    // Measured live: "her" was becoming a person of its own, so Brandy ended up
    // under a second number with the lady dancing left waiting for a face.
    const ask = castingAsk(
      "use Brandy my persona and use this video and make a video of her as the lady in this video dancing",
      PERSONAS,
    );
    expect(ask!.seed.cast).toHaveLength(1);
    expect(ask!.seed.cast[0].asName).toBe("Brandy");
    expect(ask!.seed.cast[0].name.toLowerCase()).toContain("lady");
    expect(ask!.said).not.toContain("her and");
  });

  it("asks for a face when a pronoun points at nobody", () => {
    const ask = castingAsk("make a video of her as the lady in this video dancing");
    expect(ask!.seed.cast.every((c) => c.asName !== "her")).toBe(true);
  });

  it("leaves the owner themselves alone — 'me' really is who goes in", () => {
    const ask = castingAsk("put me in this video as the guy at the bar", PERSONAS);
    expect(ask!.seed.cast[0].asName.toLowerCase()).toBe("me");
  });

  it("takes the verb off a name — 'use Brandy' is Brandy", () => {
    const ask = castingAsk("use Brandy as the lady dancing", PERSONAS);
    expect(ask!.seed.cast[0].asName).toBe("Brandy");
    expect(ask!.seed.cast[0].personaId).toBe("p1");
  });

  it("opens when the workflow is called by its full name", () => {
    const ask = castingAsk("open custom video swap", PERSONAS);
    expect(ask?.how).toBe("named");
    expect(ask?.confidence).toBeGreaterThanOrEqual(OPEN_AT);
  });

  it("opens on a background change to a clip, with nobody recast", () => {
    const ask = castingAsk("change the background of this clip to a rooftop");
    expect(ask).not.toBeNull();
    expect(ask!.how).toBe("intent");
  });

  it("leaves a one-word guess to the model", () => {
    // "the swap" is 0.7 — worth a question, not a popup over whatever they were doing.
    expect(castingAsk("use the swap")).toBeNull();
  });

  it("never opens over an instruction to run a channel", () => {
    // Measured in Content Creator Studio, where this reader runs on every turn:
    // one word of video ("clip") used to turn a channel into a casting call.
    expect(castingAsk("start a channel called Clip Test - a test channel, talks blunt, never swears", PERSONAS)).toBeNull();
    expect(castingAsk("plan next week for Barry", PERSONAS)).toBeNull();
    expect(castingAsk("pillars for Barry: teach, show the shop, sell", PERSONAS)).toBeNull();
    expect(castingAsk("what should my posting schedule be?", PERSONAS)).toBeNull();
    // And it still opens on the job it is for.
    expect(castingAsk("change the background of this clip to a rooftop")).not.toBeNull();
  });

  it("never opens over another workflow the owner named", () => {
    expect(castingAsk("draw me a poster with gflow")).toBeNull();
    expect(castingAsk("make a music video for this song in Music Video Studio")).toBeNull();
    expect(namedElsewhere("draw it with nano banana")).toBe("gflow");
    expect(namedElsewhere("open custom video swap")).toBe("");
  });

  it("answers a question about the tool instead of opening it", () => {
    expect(castingAsk("what is custom video swap?")).toBeNull();
    expect(castingAsk("how does custom video swap work")).toBeNull();
  });

  it("still opens when they ask it to do something, question-shaped or not", () => {
    // "can you" + a real job is a job. The clip and the person carry it.
    expect(castingAsk("can you put Brandy in this video as the dancer", PERSONAS)).not.toBeNull();
  });

  it("ignores empty and whitespace", () => {
    expect(castingAsk("")).toBeNull();
    expect(castingAsk("   ")).toBeNull();
  });

  it("leaves an ordinary sentence alone", () => {
    expect(castingAsk("what's on my calendar tomorrow")).toBeNull();
    expect(castingAsk("push this to github")).toBeNull();
  });
});

describe("what the chat says back", () => {
  it("names one person who is already cast", () => {
    const seed = seedFromSentence({ text: "make Brandy the lady dancing in this video", personas: PERSONAS });
    expect(sayOpening(seed, "intent")).toBe(
      "That's Custom Video Swap. Opening the casting sheet — Brandy's already in.",
    );
  });

  it("names two", () => {
    const seed = seedFromSentence({
      text: "replace the woman in red with Brandy and replace the man at the bar with Kiara in this video",
      personas: PERSONAS,
    });
    expect(sayOpening(seed, "named")).toContain("Brandy and Kiara are already in");
  });

  it("says nothing it cannot back up when nobody was named", () => {
    const seed = seedFromSentence({ text: "change the background of this clip to a rooftop" });
    expect(sayOpening(seed, "intent")).toBe("That's Custom Video Swap. Opening the casting sheet.");
  });

  it("lists names the way a person would", () => {
    expect(list([])).toBe("");
    expect(list(["Brandy"])).toBe("Brandy");
    expect(list(["Brandy", "Kiara"])).toBe("Brandy and Kiara");
    expect(list(["A", "B", "C"])).toBe("A, B and C");
  });
});

describe("heardLine — why this person is under this number", () => {
  it("quotes the words that put them there", () => {
    const seed = seedFromSentence({ text: "make a video of Brandy as the lady dancing", personas: PERSONAS });
    const line = heardLine(seed);
    expect(line).toContain("Brandy");
    expect(line).toContain("①");
  });

  it("falls back to the sentence when nobody is cast", () => {
    const seed = seedFromSentence({ text: "change the background of this clip to a rooftop" });
    expect(heardLine(seed)).toContain("You said");
  });

  it("shortens a long sentence instead of printing a paragraph", () => {
    const long = `change the background of this clip to ${"a very long description ".repeat(10)}`;
    expect(heardLine(seed(long)).length).toBeLessThan(120);
  });
});

const seed = (text: string) => seedFromSentence({ text });

describe("the line-up, shared by the popup and the app", () => {
  const at = (id: string, x: number, extra: Partial<CastSlot> = {}): CastSlot => ({
    id,
    x,
    y: 0.5,
    crop: "",
    image: "",
    note: "",
    name: "",
    asName: "",
    personaId: "",
    nameWasMadeUp: true,
    ...extra,
  });

  it("stands people left to right as they are in the frame, not as they were marked", () => {
    const people = [at("b", 0.8), at("a", 0.2)].map(toPerson);
    expect(lineUp(people, []).map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("makes up a role name for anybody with no casting yet", () => {
    const row = lineUp([at("a", 0.3)].map(toPerson), []);
    expect(row[0].name).toBe(MADE_UP_ROLES[0]);
    expect(row[0].nameWasMadeUp).toBe(true);
  });

  it("keeps the casting already on a slot while taking the mark from the clip", () => {
    const slot = at("a", 0.3, { name: "Lady dancing", asName: "Brandy", personaId: "p1", nameWasMadeUp: false });
    const row = lineUp([at("a", 0.9, { image: "data:cut" })].map(toPerson), [slot]);
    expect(row[0].asName).toBe("Brandy");
    expect(row[0].x).toBe(0.9);
    expect(row[0].image).toBe("data:cut");
  });

  it("names whoever is cast but never cut out of the clip", () => {
    const named = at("a", 0.3, { name: "Lady dancing", asName: "Brandy", personaId: "p1", x: -1 });
    const whole = at("b", 0.6, { name: "Second", asName: "Kiara", personaId: "p2", image: "data:cut" });
    expect(namedButNotCut([named, whole])).toEqual(["Brandy"]);
  });

  it("says nothing about a chair nobody has been cast into", () => {
    expect(namedButNotCut([at("a", 0.3, { name: "Lead dancer" })])).toEqual([]);
  });
});
