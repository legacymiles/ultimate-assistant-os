import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The verdict has to be set up BEFORE the modules load: OUT_DIR is read once, at
// import time. Vitest gives each file its own process, so this is safe here and
// nowhere else.
const DIR = mkdtempSync(join(tmpdir(), "flow-session-"));
process.env.JARVIS_FLOW_OUT = DIR;

/** @type {typeof import("./flow-store.mjs")} */
let store;
/** @type {typeof import("./flow-profile.mjs")} */
let profile;

beforeAll(async () => {
  store = await import("./flow-store.mjs");
  profile = await import("./flow-profile.mjs");
});
afterAll(() => rmSync(DIR, { recursive: true, force: true }));

// The bug, measured 2026-12-29 minutes after the notifier shipped: the owner
// signed in, `flow.mjs status` loaded flow.google.com and said yes, the standing
// note cleared -- and the long-lived endpoint went on telling Jarvis
// `state: "out"`, because the verdict lived in the memory of whichever process
// reached it. One process learning something the others cannot see is the same
// shape of bug as a note nobody reads.

describe("the last real verdict is shared, not per-process", () => {
  it("has nothing to say before any check has run", () => {
    expect(store.loadSession()).toBe(null);
    expect(profile.knownSession().state).toBe("unknown");
  });

  it("round-trips a verdict another process could have written", () => {
    store.saveSession("out", 1000);
    expect(store.loadSession()).toEqual({ state: "out", at: 1000 });
    const seen = profile.knownSession(2000);
    expect(seen.state).toBe("out");
    expect(seen.ageMs).toBe(1000);
  });

  it("takes the NEWER verdict when another process has checked since", () => {
    // This is the whole fix: `status` in its own process signs in and writes
    // "in"; the endpoint, whose own memory still says "out" from startup, must
    // report "in".
    store.saveSession("in", 5000);
    expect(profile.knownSession(5500).state).toBe("in");
  });

  it("stores only a real verdict, never a guess", () => {
    // "unknown" is not something a check ever concluded. Writing it would
    // overwrite a real answer with the absence of one.
    store.saveSession("in", 9000);
    expect(store.saveSession("unknown", 9999)).toBe(null);
    expect(store.loadSession()).toEqual({ state: "in", at: 9000 });
  });

  it("reads a corrupt verdict as no verdict", () => {
    // Half-written JSON must not throw inside a /health poll.
    writeFileSync(join(DIR, "flow-session.json"), '{"state":"i', "utf8");
    expect(store.loadSession()).toBe(null);
  });
});
