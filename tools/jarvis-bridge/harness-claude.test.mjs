import { describe, expect, it } from "vitest";
import { unattendedHook } from "./harness-claude.mjs";

const notes = [];
const hook = unattendedHook({ roots: ["C:/work/tree"], cwd: "C:/work/tree", emit: (e) => notes.push(e) });
const ask = (tool_name, tool_input = {}) => hook({ tool_name, tool_input });

describe("the unattended hook", () => {
  it.each(["git push", "gh auth login --with-token", "gh pr merge 1"])("refuses %s even when a settings file allows it", async (command) => {
    const out = await ask("Bash", { command });
    expect(out.hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });
    expect(notes.at(-1).text).toMatch(/^Blocked /);
  });
  it("refuses a write outside the folder it was given", async () => {
    expect((await ask("Write", { file_path: "C:/Users/x/.gitconfig" })).hookSpecificOutput.permissionDecision).toBe("deny");
  });
  it("has no opinion on reading, sub-agents and writes inside the folder", async () => {
    for (const [name, input] of [["Read", { file_path: "a" }], ["Task", {}], ["Skill", {}], ["ToolSearch", {}], ["Write", { file_path: "C:/work/tree/a.txt" }]]) {
      expect(await ask(name, input)).toEqual({});
    }
  });
});
