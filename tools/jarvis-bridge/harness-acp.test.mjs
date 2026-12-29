import { describe, expect, it } from "vitest";
import { aliasFor, readableDshError } from "./harness-acp.mjs";

describe("what dsh says when it cannot start", () => {
  it("only blames the install when dsh itself is missing", () => {
    expect(readableDshError(1, "Error: Cannot find module '@deepseek-ai/dsh/dist/cli.js'")).toMatch(/not installed/);
    expect(readableDshError(1, "'dsh' is not recognized as an internal or external command")).toMatch(/not installed/);
    expect(readableDshError(1, "ENOENT: no such file or directory, open 'C:/x/patch.yml'")).toMatch(/patch\.yml/);
  });

  it("says the exit code when there is nothing else to say", () => {
    expect(readableDshError(7, "")).toBe("dsh exited with code 7.");
  });
});

describe("dsh's tool names at the gate", () => {
  it("treats its Windows shell as a command, so command rules apply", () => {
    expect(aliasFor("pwsh")).toBe("Bash");
    expect(aliasFor("pwsh (npm install x)")).toBe("Bash");
    expect(aliasFor("write")).toBe("Write");
  });
});
