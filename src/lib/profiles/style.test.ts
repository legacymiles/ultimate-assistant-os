import { describe, expect, it } from "vitest";
import {
  MIN_WRITING_WORDS,
  ownerNode,
  styleDigest,
  canClone,
  cloneRefusal,
  enoughVoice,
  enoughWriting,
  fingerprint,
  grantClone,
  hasStyle,
  measure,
  readSample,
  revokeClone,
  sampleForAi,
  sentences,
  stale,
  styleBlock,
  styleLine,
} from "./style";
import { sanitizeChanges } from "./changes";
import type { ProfileNode } from "./types";

// Two voices that really are different, so the measurements have to tell them
// apart rather than just produce numbers.
const PUNCHY = "Shipped it. Works great! Took me two days, not two weeks. I don't wait for permission anymore. Just build the thing and show someone. If it's wrong, fix it. That's the whole job.";
const CAREFUL =
  "I think it may be worth considering whether the current approach is, perhaps, somewhat premature, given that the underlying assumptions have not yet been fully validated against the available evidence, and it seems possible that a more measured sequence of steps might produce a more durable outcome in the longer term, although I could be wrong about that.";

describe("sentences — where one thought ends", () => {
  it("splits on full stops, questions and exclamations", () => {
    expect(sentences("One. Two? Three!")).toEqual(["One", "Two", "Three"]);
  });

  it("treats a line break as the end of a thought, because lists have no full stops", () => {
    expect(sentences("Milk\nBread\nEggs")).toHaveLength(3);
  });

  it("does not invent a sentence out of trailing punctuation", () => {
    expect(sentences("Done.")).toEqual(["Done"]);
    expect(sentences("   ")).toEqual([]);
  });

  it("keeps a quoted sentence whole rather than splitting at the quote mark", () => {
    expect(sentences('He said "no." Then he left.')).toHaveLength(2);
  });
});

describe("measure — arithmetic, never opinion", () => {
  it("counts the punchy voice as short and contracted", () => {
    const m = measure(PUNCHY);
    expect(m.perSentence).toBeLessThan(10);
    expect(m.contractions).toBeGreaterThan(0);
    expect(m.exclamations).toBeGreaterThan(0);
  });

  it("counts the careful voice as long and hedged", () => {
    const m = measure(CAREFUL);
    expect(m.perSentence).toBeGreaterThan(18);
    expect(m.hedges).toBeGreaterThan(0);
    expect(m.exclamations).toBe(0);
  });

  it("does not read a clothing size as shouting \u2014 a real sample found this hole", () => {
    expect(measure("We are out of the black tees in XL until the 20th.").shouted).toBe(0);
  });

  it("does not read capitals as shouting when the word is an abbreviation", () => {
    // "I run an LLC in the USA" is not somebody shouting.
    expect(measure("I run an LLC in the USA and I am the CEO.").shouted).toBe(0);
    expect(measure("This is URGENT and I mean URGENT.").shouted).toBeGreaterThan(0);
  });

  it("scales per 100 words, so a long sample is comparable to a short one", () => {
    const once = measure("I did it!");
    const tenTimes = measure(Array(10).fill("I did it!").join(" "));
    expect(once.exclamations).toBe(tenTimes.exclamations);
  });

  it("measures pace only when it was told how long the recording was", () => {
    expect(measure(PUNCHY).pace).toBeUndefined();
    expect(measure(PUNCHY, 20)?.pace).toBeGreaterThan(0);
  });

  it("survives an empty sample without dividing by zero", () => {
    const m = measure("");
    expect(m.words).toBe(0);
    expect(m.perSentence).toBe(0);
    expect(m.contractions).toBe(0);
  });
});

describe("styleLine — the sentence a prompt carries", () => {
  it("describes the punchy voice in its own terms", () => {
    const line = styleLine(measure(PUNCHY));
    expect(line).toContain("short sentences");
    expect(line).toContain("contractions");
  });

  it("describes the careful voice differently", () => {
    const line = styleLine(measure(CAREFUL));
    expect(line).toContain("long, flowing sentences");
    expect(line).not.toContain("short sentences");
  });

  it("never runs past four clauses — a style note that long is not a style note", () => {
    const busy = `${PUNCHY} ${PUNCHY} WOW!! Really? Honestly? Maybe I think so. \u{1F525}`;
    expect(styleLine(measure(busy, 10)).split(", ").length).toBeLessThanOrEqual(4);
  });

  it("does not claim an absence from a sample too short to show one", () => {
    // Five words with no exclamation mark is not a person who avoids them.
    const line = styleLine(measure("Picked up the dry cleaning"));
    expect(line).not.toContain("no exclamation marks");
  });

  it("does claim the absence once the sample is long enough to mean it", () => {
    const long = Array(40).fill("I collected the parcel from the depot this morning.").join(" ");
    expect(styleLine(measure(long))).toContain("no exclamation marks");
  });
});

describe("fingerprint and stale — a read cannot outlive its sample", () => {
  it("is stable for the same text and different for different text", () => {
    expect(fingerprint("hello")).toBe(fingerprint("hello"));
    expect(fingerprint("hello")).not.toBe(fingerprint("hellp"));
  });

  it("is not stale while the read matches the sample", () => {
    const text = PUNCHY;
    expect(stale({ text, read: readSample(text) })).toBe(false);
  });

  it("goes stale the moment the sample is replaced", () => {
    const read = readSample(PUNCHY);
    expect(stale({ text: CAREFUL, read })).toBe(true);
  });

  it("is never stale when there is no read to be stale", () => {
    expect(stale({ text: PUNCHY })).toBe(false);
    expect(stale(undefined)).toBe(false);
  });

  it("reads a spoken sample against what was said, not the audio", () => {
    const read = readSample(PUNCHY, undefined, 20);
    expect(stale({ said: PUNCHY, read })).toBe(false);
    expect(read.measured.pace).toBeGreaterThan(0);
  });
});

describe("readSample — a read works with no model at all", () => {
  it("produces a usable line with no prose", () => {
    const read = readSample(PUNCHY);
    expect(read.line.length).toBeGreaterThan(0);
    expect(read.says).toBeUndefined();
  });

  it("keeps a model's prose when there is some, trimmed", () => {
    expect(readSample(PUNCHY, "  Direct and impatient.  ").says).toBe("Direct and impatient.");
  });

  it("drops empty prose rather than storing a blank", () => {
    expect(readSample(PUNCHY, "   ").says).toBeUndefined();
  });
});

describe("enough — what the screen tells somebody to do next", () => {
  it("counts the words still needed, not just says no", () => {
    const { ok, need } = enoughWriting("Three words here");
    expect(ok).toBe(false);
    expect(need).toBe(MIN_WRITING_WORDS - 3);
  });

  it("is satisfied by a real sample", () => {
    const long = Array(200).fill("word").join(" ");
    expect(enoughWriting(long)).toEqual({ ok: true, need: 0 });
  });

  it("counts the seconds still needed for a recording", () => {
    expect(enoughVoice(4)).toEqual({ ok: false, need: 11 });
    expect(enoughVoice(30)).toEqual({ ok: true, need: 0 });
  });
});

// --- the half that protects somebody's voice -------------------------------

const person = (over: Partial<ProfileNode> = {}): ProfileNode => ({
  id: "p1",
  name: "Osh",
  kind: "person",
  label: "Person",
  sub: "",
  children: [],
  links: [],
  sections: [],
  media: [],
  ...over,
});

const voice = (src = "data:audio/webm;base64,AAAA") => ({ src, mime: "audio/webm", secs: 22, said: PUNCHY, at: "2026-12-09" });

describe("canClone — three things must all be true", () => {
  it("is false with no recording, whatever the consent says", () => {
    const n = person({ voiceClone: { granted: true, provider: "ElevenLabs", at: "x", of: "anything" } });
    expect(canClone(n)).toBe(false);
    expect(cloneRefusal(n)).toContain("nothing to copy");
  });

  it("is false with a recording and no consent — the default", () => {
    const n = person({ voice: voice() });
    expect(canClone(n)).toBe(false);
    expect(cloneRefusal(n)).toContain("not been authorized");
  });

  it("is false when consent names no provider, because 'who has it' is the question", () => {
    const v = voice();
    expect(canClone(person({ voice: v, voiceClone: { granted: true, at: "x", of: fingerprint(v.src) } }))).toBe(false);
  });

  it("is true only once consent names a provider and this very recording", () => {
    const v = voice();
    expect(canClone(person({ voice: v, voiceClone: grantClone("ElevenLabs", v.src) }))).toBe(true);
  });

  it("goes false again the moment a NEW recording replaces the authorized one", () => {
    const old = voice("data:audio/webm;base64,OLD");
    const consent = grantClone("ElevenLabs", old.src);
    const n = person({ voice: voice("data:audio/webm;base64,NEW"), voiceClone: consent });
    expect(canClone(n)).toBe(false);
    expect(cloneRefusal(n)).toContain("new sample");
  });

  it("goes false when consent is revoked", () => {
    const v = voice();
    expect(canClone(person({ voice: v, voiceClone: revokeClone() }))).toBe(false);
  });
});

describe("no brain can grant consent or plant a sample", () => {
  // patch_node is how voice, writing and clone consent are set, and it is not a
  // PUBLIC_OP. This test is the guard: if somebody ever adds it to that set, a
  // model that says "op: patch_node, voiceClone granted" starts working.
  it("drops patch_node from anything a model returns", () => {
    const out = sanitizeChanges([
      { op: "patch_node", node: "p1", patch: { voiceClone: { granted: true, provider: "Anywhere", at: "now" } } },
      { op: "patch_node", node: "p1", patch: { voice: { src: "data:audio/webm;base64,XX", mime: "audio/webm", secs: 30, at: "now" } } },
      { op: "add_item", node: "p1", section: "Contact", k: "Email", v: "a@b.c" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ op: "add_item" });
  });
});

describe("what reaches a model", () => {
  it("sends the words and never the audio", () => {
    const v = voice();
    const out = sampleForAi(v);
    expect(out?.text).toBe(PUNCHY);
    expect(JSON.stringify(out)).not.toContain("data:audio");
    expect(JSON.stringify(out)).not.toContain(v.src);
  });

  it("sends nothing at all for a recording the browser could not transcribe", () => {
    expect(sampleForAi({ src: "data:audio/webm;base64,AAAA", mime: "audio/webm", secs: 20, at: "x" })).toBeNull();
  });

  it("sends nothing for a missing sample", () => {
    expect(sampleForAi(undefined)).toBeNull();
  });

  it("caps a very long sample instead of posting a novel", () => {
    const huge = Array(5_000).fill("word").join(" ");
    expect(sampleForAi({ text: huge, at: "x" })?.text.length).toBe(8_000);
  });
});

describe("styleBlock — what the agents are actually told", () => {
  it("is empty when nobody has given a sample, so no prompt carries a guess", () => {
    expect(styleBlock(person())).toBe("");
    expect(hasStyle(person())).toBe(false);
  });

  it("names the person and both halves once they exist", () => {
    const n = person({
      writing: { text: PUNCHY, at: "x", read: readSample(PUNCHY, "Direct, impatient, allergic to filler.") },
      voice: { ...voice(), read: readSample(PUNCHY, undefined, 20) },
    });
    const block = styleBlock(n);
    expect(block).toContain("Osh");
    expect(block).toContain("Writes:");
    expect(block).toContain("Speaks:");
    expect(block).toContain("allergic to filler");
    expect(hasStyle(n)).toBe(true);
  });

  it("carries no audio into the prompt", () => {
    const v = voice();
    const block = styleBlock(person({ voice: { ...v, read: readSample(PUNCHY, undefined, 20) } }));
    expect(block).not.toContain("data:audio");
  });
});


describe("styleDigest \u2014 what every chat turn carries", () => {
  const styled = (over: Partial<ProfileNode> = {}): ProfileNode =>
    person({
      writing: { text: PUNCHY, at: "x", read: readSample(PUNCHY) },
      ...over,
    });

  it("is empty when nobody has a style, so no turn pays for nothing", () => {
    expect(styleDigest([person(), person({ id: "p2", name: "Dana" })])).toBe("");
  });

  it("finds the owner by their Life record wiring first", () => {
    const me = styled({ id: "me", name: "Osh", recordKeys: { name: "i1" } });
    const other = styled({ id: "p2", name: "Dana", aliases: ["me"] });
    expect(ownerNode([other, me])?.id).toBe("me");
  });

  it("falls back to the profile they call \u201cme\u201d", () => {
    const me = styled({ id: "mine", name: "Osh", aliases: ["me", "myself"] });
    expect(ownerNode([styled({ id: "p2", name: "Dana" }), me])?.id).toBe("mine");
  });

  it("carries the owner's voice on every turn, named or not", () => {
    const digest = styleDigest([styled({ id: "me", name: "Osh", aliases: ["me"] })], "write an email to the landlord");
    expect(digest).toContain("Osh");
    expect(digest).toContain("HOW THEY WRITE AND SPEAK");
  });

  it("adds somebody else only when the request names them", () => {
    const nodes = [styled({ id: "me", name: "Osh", aliases: ["me"] }), styled({ id: "p2", name: "Dana" })];
    expect(styleDigest(nodes, "draft a note")).not.toContain("Dana");
    expect(styleDigest(nodes, "reply as Dana would")).toContain("Dana");
  });

  it("never carries an example profile's style \u2014 those are not real people", () => {
    const fake = styled({ id: "e1", name: "Leo", example: true, aliases: ["me"] });
    expect(styleDigest([fake], "anything")).toBe("");
  });

  it("never carries a profile hidden from Jarvis", () => {
    const hidden = styled({ id: "h1", name: "Quiet", hidden: true, aliases: ["me"] });
    expect(styleDigest([hidden], "anything")).toBe("");
  });

  it("tells the model not to mention it, and not to imitate anybody else", () => {
    const digest = styleDigest([styled({ id: "me", name: "Osh", aliases: ["me"] })]);
    expect(digest).toContain("Never mention these notes");
    expect(digest).toContain("never imitate anybody who is not listed");
  });

  it("stays small enough to send every turn", () => {
    const many = Array.from({ length: 20 }, (_, i) => styled({ id: `p${i}`, name: `Person${i}` }));
    expect(styleDigest([...many, styled({ id: "me", name: "Osh", aliases: ["me"] })], many.map((m) => m.name).join(" ")).length).toBeLessThanOrEqual(1_200);
  });
});
