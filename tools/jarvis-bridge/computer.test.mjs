import { describe, expect, it } from "vitest";
import { runCommand, stopCommand } from "./computer.mjs";

describe("stopCommand", () => {
  it.runIf(process.platform === "win32")("ends the command it is given, and only that", async () => {
    const at = Date.now();
    const job = runCommand({ command: "Start-Sleep 60", runId: "t1" });
    await new Promise((r) => setTimeout(r, 800));
    expect(stopCommand("somebody-else")).toBe(false);
    expect(stopCommand("t1")).toBe(true);
    expect((await job).ok).toBe(false);
    expect(Date.now() - at).toBeLessThan(20_000);
    expect(stopCommand("t1")).toBe(false);
  }, 30_000);
});
