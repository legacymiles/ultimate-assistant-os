import { describe, expect, it } from "vitest";
import { graveHook, unattendedHook } from "./harness-claude.mjs";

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

describe("the hook for a watched thread", () => {
  const hook = graveHook({ cwd: "C:/work/tree" });
  it.each(["git push origin main", "gh auth login", "gh pr merge 1", "gh -R a/b pr merge 1", "rm -rf build"])("sends %s to the owner's card", async (command) => {
    const out = await hook({ tool_name: "Bash", tool_input: { command } });
    expect(out.hookSpecificOutput.permissionDecision).toBe("ask");
  });
  it.each(["git status", "gh auth status", "git push -u origin HEAD", "npm test"])("leaves %s to the normal path", async (command) => {
    expect(await hook({ tool_name: "Bash", tool_input: { command } })).toEqual({});
  });
});
