import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseJsonLoose, salvageString } from "./server/ai";

/**
 * Reading a model's answer.
 *
 * This is the gate every AI answer in Inspire goes through, and it is where
 * "The vision model couldn't read that image" came from in the end: Nemotron
 * 3.5 Super VL — the hub's pinned vision model — closes a perfectly good object
 * with one stray `}`. Reading to the LAST brace swallowed it, failed to parse,
 * fell through to the array branch, found the chips, and handed back a list
 * with no `prompt` on it. The screen then blamed the model for an answer that
 * had described the picture in full.
 */
describe("reading JSON out of a model reply", () => {
  it("ignores a stray closing brace after the object", () => {
    const answer = parseJsonLoose('{"prompt":"a cat on a wall","chips":[{"text":"cat"}]}}') as { prompt?: string; chips?: unknown[] };
    expect(answer?.prompt).toBe("a cat on a wall");
    expect(answer?.chips).toHaveLength(1);
  });

  it("ignores whatever the model says before and after the object", () => {
    const answer = parseJsonLoose('Sure! Here is the JSON:\n{"prompt":"a red door"}\nLet me know if you want changes.') as { prompt?: string };
    expect(answer?.prompt).toBe("a red door");
  });

  it("reads a fenced block", () => {
    expect(parseJsonLoose('```json\n{"prompt":"a lighthouse"}\n```')).toEqual({ prompt: "a lighthouse" });
  });

  it("is not fooled by braces inside the strings it is reading", () => {
    const answer = parseJsonLoose('{"prompt":"neon sign reading {OPEN} at dusk","note":"a \\" quote"}}') as { prompt?: string; note?: string };
    expect(answer?.prompt).toBe("neon sign reading {OPEN} at dusk");
    expect(answer?.note).toBe('a " quote');
  });

  it("still reads an object whose own text contains a closing brace it must keep", () => {
    const answer = parseJsonLoose('{"a":{"b":1},"c":2}') as { a?: unknown; c?: number };
    expect(answer?.c).toBe(2);
  });

  it("reads an array when that is what came back", () => {
    expect(parseJsonLoose('[{"text":"one"},{"text":"two"}]')).toHaveLength(2);
  });

  it("answers null for prose, for nothing, and for JSON that never closes", () => {
    expect(parseJsonLoose("I can't help with that.")).toBeNull();
    expect(parseJsonLoose("")).toBeNull();
    expect(parseJsonLoose('{"prompt":"cut off mid-ans')).toBeNull();
  });
});

/**
 * Salvaging an answer whose JSON will not parse.
 *
 * The models get close and miss: a stray `}` after the object, a stray `"`
 * before the final brace. Both make `JSON.parse` refuse an answer that is
 * otherwise complete — and a chat turn in that state used to print the whole
 * raw JSON into the conversation as if the model had said it out loud.
 */
describe("salvaging a field from near-miss JSON", () => {
  it("reads the reply out of an object with a stray quote before its closing brace", () => {
    const broken = '{"reply": "Changed the lens to 135mm.", "prompt": "a cold teal portrait", "chips": []"}';
    // The strict read gives nothing usable back — it finds the empty chips array
    // and stops there, with no reply on it.
    expect((parseJsonLoose(broken) as { reply?: string } | null)?.reply).toBeUndefined();
    expect(salvageString(broken, "reply")).toBe("Changed the lens to 135mm.");
    expect(salvageString(broken, "prompt")).toBe("a cold teal portrait");
  });

  it("keeps quotes, newlines and unicode that were escaped inside the value", () => {
    const broken = '{"reply": "She said \\"no\\".\nThen \u2014 nothing.", "oops"';
    expect(salvageString(broken, "reply")).toBe('She said "no".\nThen — nothing.');
  });

  it("is not fooled by the key appearing inside an earlier value", () => {
    expect(salvageString('{"note":"mentions prompt here","prompt":"the real one"', "prompt")).toBe("the real one");
  });

  it("answers empty for a missing field, a non-string field, and a value that never closes", () => {
    expect(salvageString('{"prompt":"x"}', "reply")).toBe("");
    expect(salvageString('{"reply":12}', "reply")).toBe("");
    expect(salvageString('{"reply":"never closed', "reply")).toBe("");
    expect(salvageString("", "reply")).toBe("");
  });
});
