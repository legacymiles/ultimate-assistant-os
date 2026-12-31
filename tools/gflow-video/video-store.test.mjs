import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// HOME is read when the module loads, so point it at a throwaway folder first
// and import afterwards. Nothing here may touch the owner's real roster.
const dir = mkdtempSync(join(tmpdir(), "gflow-video-test-"));
let store;

beforeAll(async () => {
  vi.stubEnv("GFLOW_VIDEO_HOME", dir);
  store = await import("./video-store.mjs");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("the account roster", () => {
  it("lives in its own home, never gflow image's", () => {
    expect(store.HOME).toBe(dir);
    expect(store.ROSTER_PATH).not.toMatch(/jarvis-flow/);
  });

  it("adds accounts in order, each with its own profile folder", () => {
    const a = store.addAccount({});
    const b = store.addAccount({ label: "Spare" });
    expect(store.loadAccounts().map((x) => x.id)).toEqual([a.id, b.id]);
    expect(a.label).toBe("Account 1");
    expect(b.label).toBe("Spare");
    expect(store.profileDir(a.id)).not.toBe(store.profileDir(b.id));
  });

  it("records a real sign-in verdict and ignores anything else", () => {
    const [a] = store.loadAccounts();
    store.saveSession(a.id, "out");
    expect(store.accountById(a.id).session.state).toBe("out");
    expect(store.saveSession(a.id, "maybe")).toBeNull();
  });

  it("removing an account keeps everyone else", () => {
    const [a, b] = store.loadAccounts();
    expect(store.removeAccount(a.id)).toBe(true);
    expect(store.loadAccounts().map((x) => x.id)).toEqual([b.id]);
  });

  it("the 'add an account' note keeps when it was first raised, and clears", () => {
    store.needAccount("first", 1000);
    store.needAccount("again", 5000);
    expect(store.accountNeeded()).toMatchObject({ why: "again", since: 1000 });
    store.clearNeedAccount();
    expect(store.accountNeeded()).toBeNull();
  });
});
