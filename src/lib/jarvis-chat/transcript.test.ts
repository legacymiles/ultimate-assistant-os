import { describe, expect, it } from "vitest";
import { transcript, type AloneTurn } from "./transcript";
import type { Block } from "@/lib/new-jarvis/types";

const block = (over: Partial<Block> & { id: string }): Block => ({
  source: "typed",
  mode: "do",
  command: "",
  createdAt: 0,
  status: "done",
  steps: [],
  answer: "",
  collapsed: false,
  gate: null,
  ...over,
}) as Block;

const alone = (over: Partial<AloneTurn> & { at: number }): AloneTurn => ({
  you: "",
  text: "",
  ...over,
});

describe("the conversation a pane shows", () => {
  it("keeps the owner's words next to the answer they produced", () => {
    const turns = transcript([
      block({ id: "b1", command: "what can you do in this tab?", answer: "I fill in forms.", createdAt: 10 }),
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0].you).toBe("what can you do in this tab?");
    expect(turns[0].answer).toBe("I fill in forms.");
    expect(turns[0].status).toBe("done");
  });

  it("shows a turn that is still going, so you can see what you asked", () => {
    // This is the whole point: the old pane rendered the latest answer only,
    // so while a turn ran there was nothing on screen at all.
    const turns = transcript([block({ id: "b1", command: "fill the DMV form", answer: "", status: "running", createdAt: 5 })]);
    expect(turns).toHaveLength(1);
    expect(turns[0].you).toBe("fill the DMV form");
    expect(turns[0].status).toBe("running");
  });

  it("counts waiting on a gate as still going", () => {
    const turns = transcript([block({ id: "b1", command: "x", status: "waiting", createdAt: 1 })]);
    expect(turns[0].status).toBe("running");
  });

  it("calls a stopped turn done rather than failed", () => {
    // The owner stopped it. Reporting their own decision as a failure would be
    // a lie, and a red bubble for something they chose is alarming.
    const turns = transcript([block({ id: "b1", command: "x", answer: "part of it", status: "stopped", createdAt: 1 })]);
    expect(turns[0].status).toBe("done");
  });

  it("puts agent turns and direct answers in one list, oldest first", () => {
    const turns = transcript(
      [block({ id: "b1", command: "second", answer: "B", createdAt: 20 })],
      [alone({ at: 10, you: "first", text: "A" }), alone({ at: 30, you: "third", text: "C" })],
    );
    expect(turns.map((t) => t.you)).toEqual(["first", "second", "third"]);
    expect(turns.map((t) => t.answer)).toEqual(["A", "B", "C"]);
  });

  it("carries the note that says the brain changed", () => {
    const turns = transcript([block({ id: "b1", command: "x", answer: "y", note: "Your Claude is asleep, so the cloud answered.", createdAt: 1 })]);
    expect(turns[0].note).toContain("cloud answered");
  });

  it("keeps a failure as a failure, with its words", () => {
    const turns = transcript([block({ id: "b1", command: "x", error: "No brain answered.", status: "failed", createdAt: 1 })]);
    expect(turns[0].status).toBe("failed");
    expect(turns[0].error).toBe("No brain answered.");
    const direct = transcript([], [alone({ at: 2, you: "x", error: "No brain answered." })]);
    expect(direct[0].status).toBe("failed");
  });

  it("drops a finished turn that said nothing either way", () => {
    // An empty bubble is noise. A running one is not — see above.
    expect(transcript([block({ id: "b1", createdAt: 1 })])).toEqual([]);
    expect(transcript([], [alone({ at: 1 })])).toEqual([]);
  });

  it("is empty before anything is said", () => {
    expect(transcript([], [])).toEqual([]);
    expect(transcript([])).toEqual([]);
  });
});
