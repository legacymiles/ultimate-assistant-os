import { describe, it, expect } from "vitest";
import { cleanSay, parseEnvelope, recoverTail } from "./envelope";

// The exact string bighomieai.com returned on 2026-12-12, reduced only by
// shortening the quotes. Three facts the owner had just said, escaped into
// the `say` field, with no `facts` key on the object at all.
const PRODUCTION_MANGLED = JSON.stringify({
  say:
    'Nice to meet you, Josh. Nights are a tough schedule. What do you drive?","topic":"vehicle","chips":[],"facts":[' +
    '{"op":"set","surface":"profile","path":["Me","Basics"],"pack":"person","label":"Name","value":"Josh","valueKind":"text","quote":"my name is josh"},' +
    '{"op":"set","surface":"profile","path":["Home","Pets"],"pack":"","label":"Pet","value":"Lucky, about 3, shelter rescue","valueKind":"text","quote":"shelter"},' +
    '{"op":"set","surface":"profile","path":["Work"],"pack":"job","label":"Job","value":"Logistics driver, nights","valueKind":"text","quote":"i drive for a logistics company"}' +
    '],"satisfied":false',
});

describe("the envelope a model escaped into its own say field", () => {
  it("recovers every fact instead of dropping it", () => {
    const env = parseEnvelope(PRODUCTION_MANGLED);
    expect(env.recovered).toBe(true);
    const facts = env.facts as Array<Record<string, unknown>>;
    expect(facts).toHaveLength(3);
    expect(facts.map((f) => f.label)).toEqual(["Name", "Pet", "Job"]);
    // The one the owner watched disappear.
    expect(facts[2].value).toBe("Logistics driver, nights");
    expect(facts[1].value).toBe("Lucky, about 3, shelter rescue");
  });

  it("still shows only the words in the bubble", () => {
    const env = parseEnvelope(PRODUCTION_MANGLED);
    expect(env.say).toBe("Nice to meet you, Josh. Nights are a tough schedule. What do you drive?");
    expect(env.say).not.toContain("topic");
    expect(env.say).not.toContain("facts");
    expect(env.say).not.toContain("{");
  });

  it("recovers the rest of the envelope too", () => {
    const env = parseEnvelope(PRODUCTION_MANGLED);
    expect(env.topic).toBe("vehicle");
    expect(env.satisfied).toBe(false);
  });
});

describe("an envelope that is simply well formed", () => {
  it("is left alone and never marked recovered", () => {
    const env = parseEnvelope(
      JSON.stringify({ say: "What do you drive?", topic: "vehicle", chips: ["A van"], facts: [], satisfied: false }),
    );
    expect(env.recovered).toBeUndefined();
    expect(env.say).toBe("What do you drive?");
    expect(env.facts).toEqual([]);
    expect(env.chips).toEqual(["A van"]);
  });

  it("is not 'recovered' just because a real answer mentions the word facts", () => {
    const env = parseEnvelope(JSON.stringify({ say: "Just the facts about your van?", facts: [] }));
    expect(env.recovered).toBeUndefined();
    expect(env.say).toBe("Just the facts about your van?");
  });

  it("reads a ```json fence", () => {
    const env = parseEnvelope('```json\n{"say":"Hello","facts":[]}\n```');
    expect(env.say).toBe("Hello");
  });

  it("treats plain words as the question", () => {
    expect(parseEnvelope("How old is Lucky?").say).toBe("How old is Lucky?");
    expect(parseEnvelope("").say).toBe("");
  });
});

describe("a recovery that cannot be trusted", () => {
  it("gives up rather than guess when the tail is cut off mid-object", () => {
    const truncated = JSON.stringify({
      say: 'What do you drive?","topic":"vehicle","facts":[{"label":"Job","value":"Logis',
    });
    const env = parseEnvelope(truncated);
    // No invented facts, and the words are still clean.
    expect(env.facts).toBeUndefined();
    expect(env.recovered).toBeUndefined();
    expect(env.say).toBe("What do you drive?");
  });

  it("returns null from recoverTail when there is no tail at all", () => {
    expect(recoverTail("What do you drive?")).toBeNull();
    expect(recoverTail("")).toBeNull();
  });

  it("leaves a say that only LOOKS like a tail alone", () => {
    expect(recoverTail('I like "topic": puzzles')).toBeNull();
  });
});

describe("cleanSay", () => {
  it("cuts at the first field name and trims the debris", () => {
    expect(cleanSay('Nice one.","topic":"work"')).toBe("Nice one.");
    expect(cleanSay('Nice one.", "facts":[]')).toBe("Nice one.");
  });

  it("leaves ordinary words untouched", () => {
    expect(cleanSay("How old is Lucky?")).toBe("How old is Lucky?");
  });
});
