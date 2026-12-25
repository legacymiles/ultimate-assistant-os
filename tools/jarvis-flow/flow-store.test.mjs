import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { adoptInto } from "./flow-store.mjs";

const made = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "flow-store-"));
  made.push(d);
  return d;
}
afterEach(() => {
  while (made.length) rmSync(made.pop(), { recursive: true, force: true });
});

describe("one home per machine, not one per checkout", () => {
  // The leak: `out/` beside the script meant every clone and worktree kept its
  // own ledger and Chrome profile while signing in to the SAME Google account,
  // so "one Nano Banana 3 a day" was counted per folder.
  it("carries a checkout's ledger and signed-in profile into the shared home", () => {
    const target = tmp();
    const local = tmp();
    writeFileSync(join(local, "flow-quota.json"), JSON.stringify({ pools: { "nb3-1k": { used: 3 } } }));
    mkdirSync(join(local, "chrome-profile", "Default"), { recursive: true });
    writeFileSync(join(local, "chrome-profile", "Default", "Cookies"), "signed in");

    const moved = adoptInto(target, local);

    expect(moved).toContain("flow-quota.json");
    expect(moved).toContain("chrome-profile");
    expect(JSON.parse(readFileSync(join(target, "flow-quota.json"), "utf8")).pools["nb3-1k"].used).toBe(3);
    expect(readFileSync(join(target, "chrome-profile", "Default", "Cookies"), "utf8")).toBe("signed in");
    expect(existsSync(join(local, "flow-quota.json"))).toBe(false);
  });

  it("never overwrites what the shared home already holds", () => {
    // The first checkout to run donates the real state; a second one that has
    // been drawing on its own ledger must not clobber the account's.
    const target = tmp();
    const local = tmp();
    writeFileSync(join(target, "flow-quota.json"), JSON.stringify({ pools: { "nb3-1k": { used: 7 } } }));
    writeFileSync(join(local, "flow-quota.json"), JSON.stringify({ pools: {} }));

    const moved = adoptInto(target, local);

    expect(moved).not.toContain("flow-quota.json");
    expect(JSON.parse(readFileSync(join(target, "flow-quota.json"), "utf8")).pools["nb3-1k"].used).toBe(7);
  });

  it("leaves a log where it is -- a log is not state", () => {
    const target = tmp();
    const local = tmp();
    writeFileSync(join(local, "flow-serve.log"), "lines");
    expect(adoptInto(target, local)).toEqual([]);
    expect(existsSync(join(local, "flow-serve.log"))).toBe(true);
  });

  it("does nothing when there is no old folder, and never throws", () => {
    const target = tmp();
    expect(adoptInto(target, join(target, "nope"))).toEqual([]);
  });

  it("does nothing when the shared home IS the old folder", () => {
    const same = tmp();
    writeFileSync(join(same, "flow-quota.json"), "{}");
    expect(adoptInto(same, same)).toEqual([]);
    expect(existsSync(join(same, "flow-quota.json"))).toBe(true);
  });
});
