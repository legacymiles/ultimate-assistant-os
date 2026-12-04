import { describe, expect, it } from "vitest";
import { mine, stepLine } from "./liveChat";
import type { Block } from "./types";

function block(command: string, createdAt: number, id = command): Block {
  return { id, source: "typed", mode: "do", command, createdAt, status: "done", steps: [], answer: "", collapsed: false, gate: null };
}

describe("mine — claiming back the blocks a pane started", () => {
  it("takes only the blocks it asked for", () => {
    const blocks = [block("do the thing", 1_000), block("something else", 1_100)];
    expect(mine(blocks, [{ text: "do the thing", at: 1_000 }]).map((b) => b.id)).toEqual(["do the thing"]);
  });

  it("leaves an identical question asked in Chat earlier alone", () => {
    const old = block("file this", 1_000, "old");
    const fresh = block("file this", 9_000, "fresh");
    expect(mine([old, fresh], [{ text: "file this", at: 9_000 }]).map((b) => b.id)).toEqual(["fresh"]);
  });

  it("gives two identical sends a block each, oldest first", () => {
    const a = block("again", 5_000, "a");
    const b = block("again", 6_000, "b");
    const got = mine([b, a], [
      { text: "again", at: 5_000 },
      { text: "again", at: 6_000 },
    ]);
    expect(got.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("claims nothing when the pane has sent nothing", () => {
    expect(mine([block("anything", 1)], [])).toEqual([]);
  });

  it("allows a block stamped a moment before the send — the event fires first", () => {
    expect(mine([block("go", 4_500)], [{ text: "go", at: 5_000 }])).toHaveLength(1);
    expect(mine([block("go", 1_000)], [{ text: "go", at: 5_000 }])).toHaveLength(0);
  });
});

describe("stepLine", () => {
  it("names the tool group a narrow pane has room for", () => {
    expect(stepLine("browser_click", "Opens the Filters menu")).toEqual({ tool: "browser", text: "Opens the Filters menu" });
    expect(stepLine("shell_run", "")).toEqual({ tool: "shell", text: "run" });
  });
  it("falls back to the tool's own name when it is in no group", () => {
    expect(stepLine("remember", "Saves it").tool).toBe("remember");
  });
});
