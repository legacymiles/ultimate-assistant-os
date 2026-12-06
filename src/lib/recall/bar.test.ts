import { describe, expect, it } from "vitest";
import { route } from "./bar";
import { vocabulary } from "./photos/occasions";
import type { AskPerson } from "./photos/ask";

const people: AskPerson[] = [{ id: "p1", name: "Isaiah", role: "son" }];
const vocab = vocabulary([]);
const r = (text: string) => route(text, people, vocab);

describe("the one bar's router", () => {
  it("has nothing to do with an empty line", () => {
    expect(r("   ")).toBeNull();
  });

  it("finds photos when the words are all tags it knows", () => {
    expect(r("thanksgiving with my son")?.intent).toBe("find");
    expect(r("birthday")?.intent).toBe("find");
    expect(r("Isaiah")?.intent).toBe("find");
  });

  it("says which words found them", () => {
    expect(r("thanksgiving with my son")?.because).toContain("Isaiah");
  });

  it("sends a change to the agent, not the tag search", () => {
    expect(r("move the beach ones into Summer")?.intent).toBe("move");
    expect(r("put the birthday photos in their own album")?.intent).toBe("move");
    expect(r("delete the screenshots")?.intent).toBe("move");
  });

  // "beach" and "birthday" are tags, so a line that mentions one AND asks for
  // a change must not fall through to the search and silently do nothing.
  it("prefers the change over the search when a line says both", () => {
    expect(r("tag these with basketball")?.intent).not.toBe("find");
    expect(r("move birthday into Milestones")?.intent).toBe("move");
  });

  it("stages anything about the photos being added", () => {
    expect(r("make these into a collage")?.intent).toBe("batch");
    expect(r("these are all recipes")?.intent).toBe("batch");
    expect(r("the ones I'm adding are from the game")?.intent).toBe("batch");
  });

  it("treats a question about how it works as help", () => {
    expect(r("how do I get photos off my iPhone?")?.intent).toBe("help");
    expect(r("why is Isaiah not being recognised")?.intent).toBe("help");
    expect(r("what is autopilot")?.intent).toBe("help");
  });

  // The failure that must never be silence: a word nobody has tagged yet.
  it("hands a word it does not know to the agent rather than answering nothing", () => {
    const out = r("skiing in Colorado");
    expect(out?.intent).toBe("help");
    expect(out?.because).toContain("tags");
  });

  // Every tab but Photos searches free text, so an unknown word is a search
  // there, not a question for a model.
  it("searches for an unknown word on a tab whose find is the text search", () => {
    const out = route("skiing in Colorado", people, vocab, { fallback: "find" });
    expect(out?.intent).toBe("find");
    expect(out?.because).toContain("skiing");
  });

  it("still sends an instruction to the agent on those tabs", () => {
    expect(route("move it to Receipts", people, vocab, { fallback: "find" })?.intent).toBe("move");
    expect(route("how does this work", people, vocab, { fallback: "find" })?.intent).toBe("help");
  });

  // The old Ask bar took a paste and found where it belonged. A text search
  // would do nothing useful with it, so length and line breaks are a signal.
  it("hands a pasted blob to the agent rather than searching for it", () => {
    const pasted = "Lease agreement for 14 Oak Street. " + "Term twelve months. ".repeat(8);
    expect(route(pasted, people, vocab, { fallback: "find" })?.intent).toBe("move");
    expect(route("line one\nline two", people, vocab, { fallback: "find" })?.intent).toBe("move");
  });

  it("still reads a long question as a question", () => {
    const q = "how do I get every photo off my old iPhone and into the right album " +
      "without doing it one at a time, and does it keep the dates?";
    expect(route(q, people, vocab, { fallback: "find" })?.intent).toBe("help");
  });

  it("reads the contractions people actually type", () => {
    expect(route("what's on next week?", people, vocab, { fallback: "find" })?.intent).toBe("help");
  });

  it("does not mistake a word inside another word for an instruction", () => {
    // "remove" contains no standalone do-word trap, but "add" sits inside
    // "paddling" — a line about paddling is not an instruction to add.
    expect(r("paddling at the beach")?.intent).toBe("find");
  });
});
