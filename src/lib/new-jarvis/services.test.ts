import { describe, expect, it } from "vitest";

import { leftToday, poolLines, status, usablePools, type Service } from "./services";

/** The owner's real gflow, as the bridge read it on 2026-12-23. */
const GFLOW: Service = {
  id: "gflow",
  label: "gflow",
  at: "http://127.0.0.1:3392",
  why: "Draws with Nano Banana through Google Flow.",
  start: "node tools/jarvis-flow/server.mjs",
  up: true,
  down: "",
  health: {
    ok: true,
    busy: false,
    drawer: { up: true, model: "flux2_klein_4b", why: "", at: "http://127.0.0.1:3391" },
    pools: [
      { pool: "nb3-1k", label: "Nano Banana 3 (1K)", available: true, limit: 20, remaining: 13, resetsAt: 1798123834225, text: "Nano Banana 3 (1K): 13 of 20 left — resets 12/24/2026, 9:50:34 AM" },
      { pool: "nb3-2k", label: "Nano Banana 3 (2K)", available: false, limit: 0, remaining: 0, resetsAt: null, text: "Nano Banana 3 (2K): not available on this plan" },
      { pool: "nb21", label: "Nano Banana 2.1 / 2 Lite", available: true, limit: 400, remaining: 398, resetsAt: 1798123882672, text: "Nano Banana 2.1 / 2 Lite: 398 of 400 left" },
      { pool: "upscale-2k", label: "2K upscale", available: true, limit: 200, remaining: 200, resetsAt: null, text: "2K upscale: 200 of 200 left" },
      { pool: "upscale-4k", label: "4K upscale", available: false, limit: 0, remaining: 0, resetsAt: null, text: "4K upscale: not available on this plan" },
    ],
  },
};

describe("the local services on this PC", () => {
  it("drops the quotas this plan does not have", () => {
    expect(usablePools(GFLOW).map((p) => p.pool)).toEqual(["nb3-1k", "nb21", "upscale-2k"]);
  });

  it("adds up what is really left today", () => {
    expect(leftToday(GFLOW)).toEqual({ left: 13 + 398 + 200, of: 20 + 400 + 200 });
  });

  it("says how many are left, and what it falls back to", () => {
    const s = status(GFLOW);
    expect(s.tone).toBe("on");
    expect(s.text).toContain("611 of 620 free images left today");
    expect(s.text).toContain("falls back to flux2_klein_4b");
  });

  it("does not call a used-up service broken", () => {
    const spent: Service = {
      ...GFLOW,
      health: { ...GFLOW.health, pools: (GFLOW.health?.pools ?? []).map((p) => ({ ...p, remaining: 0 })) },
    };
    const s = status(spent);
    expect(s.tone).toBe("low");
    expect(s.text).toContain("used up");
    expect(s.text).toContain("falls back to");
  });

  it("says plainly that it is not running, rather than leaving the row out", () => {
    const off: Service = { ...GFLOW, up: false, down: "not running", health: null };
    expect(status(off)).toEqual({ tone: "off", text: "Not running on this PC" });
  });

  it("keeps the service's own wording for each quota", () => {
    expect(poolLines(GFLOW)[0]).toContain("13 of 20 left");
    expect(poolLines(GFLOW)).toHaveLength(3);
  });

  it("is honest when a service answers but reports no quotas", () => {
    const bare: Service = { ...GFLOW, health: { ok: true, drawer: { up: false } } };
    expect(leftToday(bare)).toBeNull();
    expect(status(bare)).toEqual({ tone: "on", text: "Running" });
  });
});
