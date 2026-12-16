import { describe, expect, it } from "vitest";

import {
  PROBE_DEADLINE_MS,
  PROBE_TTL_DOWN_MS,
  PROBE_TTL_UP_MS,
  probeIsFresh,
  type ProbeMemo,
} from "./pcVideoDirect";

const memo = (over: Partial<ProbeMemo> = {}): ProbeMemo => ({
  at: over.at ?? 1_000_000,
  ready: over.ready ?? false,
  paired: over.paired ?? false,
});

describe("remembering whether this PC is worth asking", () => {
  it("knows nothing before the first probe", () => {
    expect(probeIsFresh(null, 1_000_000)).toBe(false);
  });

  it("remembers an OFF answer for longer than an ON one", () => {
    // The asymmetry is the point: see probeIsFresh's note.
    expect(PROBE_TTL_DOWN_MS).toBeGreaterThan(PROBE_TTL_UP_MS);
  });

  it("trusts a recent OFF answer, so the next link does not wait again", () => {
    const m = memo({ at: 1_000_000, ready: false });
    expect(probeIsFresh(m, 1_000_000 + PROBE_TTL_DOWN_MS - 1)).toBe(true);
  });

  it("asks again once an OFF answer is old", () => {
    const m = memo({ at: 1_000_000, ready: false });
    expect(probeIsFresh(m, 1_000_000 + PROBE_TTL_DOWN_MS)).toBe(false);
  });

  it("stops trusting an ON answer quickly, because being wrong is cheap there", () => {
    const m = memo({ at: 1_000_000, ready: true });
    expect(probeIsFresh(m, 1_000_000 + PROBE_TTL_UP_MS - 1)).toBe(true);
    expect(probeIsFresh(m, 1_000_000 + PROBE_TTL_UP_MS)).toBe(false);
  });

  it("forgets everything the moment pairing changes — a Connect press must take effect at once", () => {
    const wasUnpaired = memo({ at: 1_000_000, ready: false, paired: false });
    // Same instant, but the owner has now paired: the old answer says nothing.
    expect(probeIsFresh(wasUnpaired, 1_000_001, true)).toBe(false);
    expect(probeIsFresh(wasUnpaired, 1_000_001, false)).toBe(true);
  });

  it("distrusts a memo from the future, rather than trusting it forever", () => {
    // A clock that jumped backwards must not pin the answer permanently.
    expect(probeIsFresh(memo({ at: 2_000_000 }), 1_000_000)).toBe(false);
  });

  it("gives the probe a deadline a person would not notice", () => {
    expect(PROBE_DEADLINE_MS).toBeGreaterThan(0);
    expect(PROBE_DEADLINE_MS).toBeLessThanOrEqual(3_000);
  });
});
