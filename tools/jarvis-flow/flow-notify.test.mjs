import { describe, expect, it } from "vitest";

import { shouldNotify } from "./flow-notify.mjs";

// The bug these tests exist for: on 2026-12-29 the standing sign-in note had
// been correct for eight hours and the owner had been told NOTHING, so every
// picture that day came from Flux 2 without anybody saying why. Writing a note
// is not telling a person. These are the rules of actually telling them.

const HOUR = 60 * 60 * 1000;
const T0 = 1_700_000_000_000;

describe("when the owner gets told", () => {
  it("says nothing when the session is fine", () => {
    expect(shouldNotify({ note: null, last: null, now: T0 })).toBe(false);
  });

  it("tells them the first time, always", () => {
    expect(shouldNotify({ note: { since: T0 }, last: null, now: T0 })).toBe(true);
  });

  it("does not tell them twice about the same sign-out in a minute", () => {
    // Six channels noticing the same thing in the same minute -- the draw loop,
    // the keep-warm visit, a status check -- must be one notification.
    const last = { since: T0, at: T0 };
    expect(shouldNotify({ note: { since: T0 }, last, now: T0 + 60_000 })).toBe(false);
  });

  it("nags again once it has been quiet for long enough", () => {
    const last = { since: T0, at: T0 };
    expect(shouldNotify({ note: { since: T0 }, last, now: T0 + 7 * HOUR })).toBe(true);
  });

  it("tells them about a NEW sign-out even seconds after the last one", () => {
    // Signed out, fixed, signed out again within the quiet window. The second
    // one is its own event: `since` differs, so the timer must not swallow it.
    const last = { since: T0, at: T0 + 10_000 };
    expect(shouldNotify({ note: { since: T0 + 20_000 }, last, now: T0 + 25_000 })).toBe(true);
  });

  it("treats a receipt with no timestamp as never told", () => {
    // A half-written or hand-edited receipt must fail towards telling them,
    // never towards silence.
    expect(shouldNotify({ note: { since: T0 }, last: { since: T0 }, now: T0 })).toBe(true);
  });

  it("honours a custom quiet window", () => {
    const last = { since: T0, at: T0 };
    expect(shouldNotify({ note: { since: T0 }, last, now: T0 + 2 * HOUR, quietMs: HOUR })).toBe(true);
    expect(shouldNotify({ note: { since: T0 }, last, now: T0 + 30 * 60_000, quietMs: HOUR })).toBe(false);
  });
});
