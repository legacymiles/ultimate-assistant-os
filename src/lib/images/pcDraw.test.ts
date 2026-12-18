import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The module caches its drawer probe, so each test gets a fresh copy.
async function load() {
  vi.resetModules();
  return import("./pcDraw");
}

const PIC = "data:image/png;base64,AAAA";

function fakeDrawer(opts: { up: boolean }) {
  const calls: { url: string; body?: Record<string, unknown> }[] = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : undefined });
      if (!opts.up) throw new Error("connection refused");
      if (url.endsWith("/health")) return new Response(JSON.stringify({ ok: true, hasWanGP: true, model: "flux2_klein_4b" }));
      return new Response(JSON.stringify({ ok: true, image: "data:image/png;base64,DRAWN", ms: 5, model: "flux2_klein_4b" }));
    }),
  );
  return calls;
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("drawOnMyPc", () => {
  it("returns null, not an error, when the drawer cannot be reached", async () => {
    fakeDrawer({ up: false });
    const { drawOnMyPc } = await load();
    expect(await drawOnMyPc({ prompt: "a man walking with a monkey", width: 768, height: 1024, refs: [PIC] })).toBeNull();
  });

  it("carries the attached pictures to the drawer", async () => {
    const calls = fakeDrawer({ up: true });
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "a man walking with a monkey", width: 768, height: 1024, refs: [PIC] });
    expect(out?.image).toBe("data:image/png;base64,DRAWN");
    expect(out?.refsUsed).toBe(1);
    const sent = calls.find((c) => c.url.endsWith("/generate"))?.body as { refs?: { image: string }[] };
    expect(sent.refs).toEqual([{ image: PIC }]);
  });

  it("sends at most three references and drops anything that is not a picture", async () => {
    const calls = fakeDrawer({ up: true });
    const { drawOnMyPc, MAX_PC_REFS } = await load();
    const out = await drawOnMyPc({ prompt: "x", width: 512, height: 512, refs: [PIC, PIC, "https://evil.example/a.png", PIC, PIC] });
    expect(MAX_PC_REFS).toBe(3);
    expect(out?.refsUsed).toBe(3);
    const sent = calls.find((c) => c.url.endsWith("/generate"))?.body as { refs?: unknown[] };
    expect(sent.refs).toHaveLength(3);
  });

  it("sends no refs key at all when nothing was attached", async () => {
    const calls = fakeDrawer({ up: true });
    const { drawOnMyPc } = await load();
    await drawOnMyPc({ prompt: "x", width: 512, height: 512 });
    expect(calls.find((c) => c.url.endsWith("/generate"))?.body).not.toHaveProperty("refs");
  });
});

describe("queueing", () => {
  it("draws one at a time, so WanGP never answers 429 to a second request", async () => {
    vi.stubGlobal("window", {});
    let active = 0;
    let peak = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/health")) return new Response(JSON.stringify({ ok: true, hasWanGP: true }));
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 20));
        active--;
        return new Response(JSON.stringify({ ok: true, image: "data:image/png;base64,X", model: "m" }));
      }),
    );
    const { drawOnMyPc } = await load();
    const all = await Promise.all([1, 2, 3].map((n) => drawOnMyPc({ prompt: "p" + n, width: 512, height: 512 })));
    expect(all.every(Boolean)).toBe(true);
    expect(peak).toBe(1);
  });

  it("a failed draw does not jam the ones behind it", async () => {
    vi.stubGlobal("window", {});
    let n = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/health")) return new Response(JSON.stringify({ ok: true, hasWanGP: true }));
        if (++n === 1) return new Response(JSON.stringify({ ok: false, error: "out of memory" }), { status: 500 });
        return new Response(JSON.stringify({ ok: true, image: "data:image/png;base64,X", model: "m" }));
      }),
    );
    const { drawOnMyPc } = await load();
    const [a, b] = await Promise.allSettled([drawOnMyPc({ prompt: "a", width: 512, height: 512 }), drawOnMyPc({ prompt: "b", width: 512, height: 512 })]);
    expect(a.status).toBe("rejected");
    expect(b.status).toBe("fulfilled");
  });
});

describe("sizeForRatio", () => {
  it("keeps the long side at 1024 in multiples of 16", async () => {
    const { sizeForRatio } = await load();
    expect(sizeForRatio("3:4")).toEqual({ width: 768, height: 1024 });
    expect(sizeForRatio("16:9")).toEqual({ width: 1024, height: 576 });
    expect(sizeForRatio("1:1")).toEqual({ width: 1024, height: 1024 });
  });
  it("never asks for an absurd edge or a broken ratio", async () => {
    const { sizeForRatio } = await load();
    expect(sizeForRatio("100:1").height).toBeGreaterThanOrEqual(256);
    expect(sizeForRatio("nonsense")).toEqual({ width: 1024, height: 1024 });
    expect(sizeForRatio(undefined)).toEqual({ width: 1024, height: 1024 });
  });
});
