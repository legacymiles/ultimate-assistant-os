import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The module caches its drawer probes, so each test gets a fresh copy.
async function load() {
  vi.resetModules();
  return import("./pcDraw");
}

const PIC = "data:image/png;base64,AAAA";
const NB = "data:image/png;base64,NANOBANANA";
const FLUX = "data:image/png;base64,FLUXDRAWN";

interface Setup {
  gflow?: "up" | "down" | "fails" | "steps-down";
  flux?: "up" | "down";
  engine?: "gflow" | "flux";
  /** Has Flow's upload agreement been given? Default no, as on a fresh profile. */
  uploads?: boolean;
}

/** A fake PC: gflow on 3392, WanGP on 3391. Records every call. */
function fakePc({ gflow = "up", flux = "up", engine, uploads = false }: Setup = {}) {
  const calls: { url: string; body?: Record<string, unknown> }[] = [];
  vi.stubGlobal("window", { dispatchEvent() {} });
  vi.stubGlobal("localStorage", { getItem: () => engine ?? null, setItem() {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : undefined });
      const isGflow = url.includes(":3392");
      const state = isGflow ? gflow : flux;
      if (state === "down") throw new Error("connection refused");
      if (url.endsWith("/health"))
        return new Response(JSON.stringify({ ok: true, hasWanGP: true, model: "flux2_klein_4b", ...(isGflow ? { uploads } : {}) }));
      if (isGflow) {
        if (gflow === "fails") return new Response(JSON.stringify({ ok: false, error: "Flow said no" }), { status: 500 });
        const lane = gflow === "steps-down" ? "wangp" : "flow";
        // Answer with as many pictures as were asked for, labelled the way the
        // real engine labels them: the lead on Nano Banana 3, the rest on 2.1.
        const want = Number((init?.body ? JSON.parse(init.body) : {}).count) || 1;
        const images = Array.from({ length: want }, (_unused, i) => ({
          image: `${NB}${i || ""}`,
          lane,
          label: i === 0 ? "Nano Banana 3 (1K)" : "Nano Banana 2.1",
        }));
        return new Response(JSON.stringify({ ok: true, drawn: want, images }));
      }
      return new Response(JSON.stringify({ ok: true, image: FLUX, ms: 5, model: "flux2_klein_4b" }));
    }),
  );
  return calls;
}
const drew = (calls: { url: string }[], port: string) => calls.some((c) => c.url.includes(port) && c.url.endsWith("/draw") || c.url.includes(port) && c.url.endsWith("/generate"));

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("engine choice", () => {
  it("draws with gflow (Nano Banana) by default, and never wakes the card", async () => {
    const calls = fakePc();
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "a man walking with a monkey", width: 1024, height: 576 });
    expect(out?.engine).toBe("gflow");
    expect(out?.image).toBe(NB);
    expect(out?.label).toBe("Nano Banana 3 (1K) via gflow");
    expect(drew(calls, ":3391")).toBe(false);
  });

  it("sends a photo to Flux while Flow has not been allowed to accept uploads", async () => {
    const calls = fakePc();
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "me riding a bike", width: 768, height: 1024, refs: [PIC] });
    expect(out?.engine).toBe("flux");
    expect(out?.label).toBe("Flux 2 Klein on your PC");
    expect(out?.refsUsed).toBe(1);
    expect(out?.note).toMatch(/allow-uploads/);
    expect(drew(calls, ":3392")).toBe(false);
    expect((calls.find((c) => c.url.endsWith(":3391/generate"))?.body as { refs: unknown[] }).refs).toEqual([{ image: PIC }]);
  });

  it("sends the photo to gflow once uploads are allowed, so Nano Banana keeps the character", async () => {
    const calls = fakePc({ uploads: true });
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "the same man, on a beach", width: 1024, height: 576, refs: [PIC] });
    expect(out?.engine).toBe("gflow");
    expect(out?.refsUsed).toBe(1);
    expect(out?.note).toBeUndefined();
    expect(drew(calls, ":3391")).toBe(false);
    expect((calls.find((c) => c.url.endsWith(":3392/draw"))?.body as { refs: string[] }).refs).toEqual([PIC]);
  });

  it("treats an older gflow with no uploads field as not allowed, rather than guessing yes", async () => {
    // A gflow from before 23 Dec answers /health without `uploads`. Reading
    // that as yes would send it a photo it drops in silence.
    const calls = fakePc();
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "me on a bike", width: 1024, height: 576, refs: [PIC] });
    expect(out?.engine).toBe("flux");
    expect(drew(calls, ":3392")).toBe(false);
  });

  it("still uses gflow for a plain prompt even when uploads are not allowed", async () => {
    const calls = fakePc();
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "a lighthouse", width: 1024, height: 576 });
    expect(out?.engine).toBe("gflow");
    expect(drew(calls, ":3391")).toBe(false);
  });

  it("honours the switch back to Flux and never touches gflow", async () => {
    const calls = fakePc({ engine: "flux" });
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "x", width: 512, height: 512 });
    expect(out?.engine).toBe("flux");
    expect(calls.some((c) => c.url.includes(":3392"))).toBe(false);
  });

  it("uses Flux quietly when gflow is not running", async () => {
    fakePc({ gflow: "down" });
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "x", width: 512, height: 512 });
    expect(out?.engine).toBe("flux");
    expect(out?.note).toBeUndefined();
  });

  it("says Flux drew it when gflow's own ladder stepped down to the card", async () => {
    fakePc({ gflow: "steps-down" });
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "x", width: 512, height: 512 });
    expect(out?.engine).toBe("flux");
    expect(out?.label).toBe("Flux 2 Klein on your PC");
    expect(out?.label).not.toMatch(/banana/i);
  });

  it("steps down to Flux, with a note, when a gflow draw fails", async () => {
    fakePc({ gflow: "fails" });
    const { drawOnMyPc } = await load();
    const out = await drawOnMyPc({ prompt: "x", width: 512, height: 512 });
    expect(out?.engine).toBe("flux");
    expect(out?.note).toMatch(/Flow said no/);
  });

  it("throws a sentence, not null, when gflow fails and the card is off", async () => {
    fakePc({ gflow: "fails", flux: "down" });
    const { drawOnMyPc } = await load();
    await expect(drawOnMyPc({ prompt: "x", width: 512, height: 512 })).rejects.toThrow(/Flow said no.*WanGP/);
  });

  it("returns null, not an error, when neither engine is reachable", async () => {
    fakePc({ gflow: "down", flux: "down" });
    const { drawOnMyPc } = await load();
    expect(await drawOnMyPc({ prompt: "x", width: 512, height: 512 })).toBeNull();
  });
});

describe("Flux lane details", () => {
  it("sends at most three references and drops anything that is not a picture", async () => {
    const calls = fakePc({ engine: "flux" });
    const { drawOnMyPc, MAX_PC_REFS } = await load();
    const out = await drawOnMyPc({ prompt: "x", width: 512, height: 512, refs: [PIC, PIC, "https://evil.example/a.png", PIC, PIC] });
    expect(MAX_PC_REFS).toBe(3);
    expect(out?.refsUsed).toBe(3);
    expect((calls.find((c) => c.url.endsWith(":3391/generate"))?.body as { refs: unknown[] }).refs).toHaveLength(3);
  });

  it("sends no refs key at all when nothing was attached", async () => {
    const calls = fakePc({ engine: "flux" });
    const { drawOnMyPc } = await load();
    await drawOnMyPc({ prompt: "x", width: 512, height: 512 });
    expect(calls.find((c) => c.url.endsWith(":3391/generate"))?.body).not.toHaveProperty("refs");
  });
});

describe("queueing", () => {
  it("draws one at a time, so neither engine ever answers 429 to a second request", async () => {
    vi.stubGlobal("window", { dispatchEvent() {} });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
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
        return new Response(JSON.stringify({ ok: true, images: [{ image: NB, lane: "flow", label: "NB" }] }));
      }),
    );
    const { drawOnMyPc } = await load();
    const all = await Promise.all([1, 2, 3].map((n) => drawOnMyPc({ prompt: "p" + n, width: 512, height: 512 })));
    expect(all.every(Boolean)).toBe(true);
    expect(peak).toBe(1);
  });

  it("a failed draw does not jam the ones behind it", async () => {
    vi.stubGlobal("window", { dispatchEvent() {} });
    vi.stubGlobal("localStorage", { getItem: () => "flux", setItem() {} });
    let n = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/health")) return new Response(JSON.stringify({ ok: true, hasWanGP: true }));
        if (++n === 1) return new Response(JSON.stringify({ ok: false, error: "out of memory" }), { status: 500 });
        return new Response(JSON.stringify({ ok: true, image: FLUX, model: "m" }));
      }),
    );
    const { drawOnMyPc } = await load();
    const [a, b] = await Promise.allSettled([drawOnMyPc({ prompt: "a", width: 512, height: 512 }), drawOnMyPc({ prompt: "b", width: 512, height: 512 })]);
    expect(a.status).toBe("rejected");
    expect(b.status).toBe("fulfilled");
  });
});

describe("reshaping gflow's fixed 16:9", () => {
  it("crops the centre of a landscape picture to a portrait frame", async () => {
    const { cropBox } = await load();
    expect(cropBox(1344, 756, 768, 1024)).toEqual({ x: 389, y: 0, w: 567, h: 756 });
  });
  it("leaves a picture already the right shape alone", async () => {
    const { cropBox } = await load();
    expect(cropBox(1344, 756, 1024, 576)).toEqual({ x: 0, y: 0, w: 1344, h: 756 });
  });
  it("crops height, not width, when the frame is wider than the picture", async () => {
    const { cropBox } = await load();
    const b = cropBox(1000, 1000, 2000, 1000);
    expect(b.w).toBe(1000);
    expect(b.h).toBe(500);
  });
  it("tells Flow to compose for tall and square frames, and says nothing for wide ones", async () => {
    const { frameHint } = await load();
    expect(frameHint(768, 1024)).toMatch(/vertical portrait/);
    expect(frameHint(1024, 1024)).toMatch(/square/);
    expect(frameHint(1024, 576)).toBe("");
  });
});

describe("gflow prompts", () => {
  it("flattens line breaks, which Flow's prompt box would read as Enter", async () => {
    const { oneLine } = await load();
    expect(oneLine("a man walking with a monkey\n\nAspect ratio 3:4. Generate one image.\r\nNo text.")).toBe(
      "a man walking with a monkey Aspect ratio 3:4. Generate one image. No text.",
    );
  });

  it("never sends gflow a newline", async () => {
    const calls = fakePc();
    const { drawOnMyPc } = await load();
    await drawOnMyPc({ prompt: "line one\n\nline two", width: 1024, height: 576 });
    const sent = calls.find((c) => c.url.endsWith(":3392/draw"))?.body as { prompt: string };
    expect(sent.prompt).not.toMatch(/[\r\n]/);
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

describe("the drawer probe the banners read", () => {
  it("reports gflow, and whether it will take a photo, so a banner never promises what a draw will not do", async () => {
    fakePc({ uploads: true });
    const { probeAnyDrawer } = await load();
    const d = await probeAnyDrawer(true);
    expect(d.engine).toBe("gflow");
    expect(d.uploads).toBe(true);
  });

  it("says a photo cannot go to gflow until Flow's upload terms are accepted", async () => {
    fakePc({ uploads: false });
    const { probeAnyDrawer } = await load();
    const d = await probeAnyDrawer(true);
    expect(d.engine).toBe("gflow");
    expect(d.uploads).toBe(false);
  });

  it("reports Flux as able to take a photo when Flux is the one drawing", async () => {
    fakePc({ engine: "flux" });
    const { probeAnyDrawer } = await load();
    const d = await probeAnyDrawer(true);
    expect(d.engine).toBe("flux");
    expect(d.uploads).toBe(true);
  });

  it("reports nothing reachable as no engine and no uploads", async () => {
    fakePc({ gflow: "down", flux: "down" });
    const { probeAnyDrawer } = await load();
    const d = await probeAnyDrawer(true);
    expect(d.up).toBe(false);
    expect(d.engine).toBeNull();
    expect(d.uploads).toBe(false);
  });
});

describe("why a picture is not what you asked for", () => {
  it("repeats gflow's own reason when gflow steps down to Flux", async () => {
    const { stepDownNote } = await load();
    const note = stepDownNote(["Nano Banana 3 has already drawn today, so this set leads on 2.1."]);
    expect(note).toContain("already drawn today");
    expect(note).toContain("Flux 2 Klein");
  });

  it("still says something useful when gflow gives no reason", async () => {
    const { stepDownNote } = await load();
    expect(stepDownNote([])).toMatch(/Flux 2 Klein/);
    expect(stepDownNote()).toMatch(/likeness/);
  });

  it("keeps gflow's words on a failure instead of the bare fallback", async () => {
    const { gflowFailure } = await load();
    const said = gflowFailure({ error: "Nothing was drawn.", notes: ["Flow signed this profile out."] }, "gflow didn't return a picture.");
    expect(said).toBe("Nothing was drawn. Flow signed this profile out.");
  });

  it("falls back to our sentence only when gflow said nothing at all", async () => {
    const { gflowFailure } = await load();
    expect(gflowFailure({}, "gflow didn't return a picture.")).toBe("gflow didn't return a picture.");
  });
});

describe("the switch", () => {
  it("defaults to gflow and remembers Flux", async () => {
    vi.stubGlobal("window", { dispatchEvent() {} });
    let stored: string | null = null;
    vi.stubGlobal("localStorage", { getItem: () => stored, setItem: (_k: string, v: string) => { stored = v; } });
    const { preferredEngine, setPreferredEngine } = await load();
    expect(preferredEngine()).toBe("gflow");
    setPreferredEngine("flux");
    expect(preferredEngine()).toBe("flux");
  });
});

describe("a set of pictures is ONE set (the matching fix, 2026-12-24)", () => {
  // The flaw this closes: asking for four pictures by calling the drawer four
  // times made each one its own set, so nothing referenced anything and the
  // four looked like four different cameras.
  it("asks gflow once for the whole set, not once per picture", async () => {
    const calls = fakePc();
    const { drawSetOnMyPc } = await load();
    const out = await drawSetOnMyPc({ prompt: "a fox in four seasons", width: 1024, height: 1024 }, 4);
    expect(out).toHaveLength(4);
    expect(calls.filter((c) => c.url.endsWith(":3392/draw"))).toHaveLength(1);
    expect((calls.find((c) => c.url.endsWith(":3392/draw"))?.body as { count: number }).count).toBe(4);
  });

  it("labels each picture with the model that really drew it", async () => {
    fakePc();
    const { drawSetOnMyPc } = await load();
    const out = await drawSetOnMyPc({ prompt: "a fox", width: 1024, height: 1024 }, 3);
    expect(out.map((o) => o.label)).toEqual([
      "Nano Banana 3 (1K) via gflow",
      "Nano Banana 2.1 via gflow",
      "Nano Banana 2.1 via gflow",
    ]);
  });

  it("hands each picture over as it is ready, so a screen can show them arriving", async () => {
    fakePc();
    const { drawSetOnMyPc } = await load();
    const seen: number[] = [];
    await drawSetOnMyPc({ prompt: "a fox", width: 1024, height: 1024 }, 3, (_img, i) => seen.push(i));
    expect(seen).toEqual([0, 1, 2]);
  });

  it("carries the owner's photo into the set once uploads are allowed", async () => {
    const calls = fakePc({ uploads: true });
    const { drawSetOnMyPc } = await load();
    const out = await drawSetOnMyPc({ prompt: "this man, three ways", width: 1024, height: 1024, refs: [PIC] }, 3);
    expect(out.every((o) => o.refsUsed === 1)).toBe(true);
    expect((calls.find((c) => c.url.endsWith(":3392/draw"))?.body as { refs: string[] }).refs).toEqual([PIC]);
  });

  it("one picture is not a set, and still steps down to Flux on its own", async () => {
    const calls = fakePc({ gflow: "down" });
    const { drawSetOnMyPc } = await load();
    const out = await drawSetOnMyPc({ prompt: "a fox", width: 1024, height: 1024 }, 1);
    expect(out).toHaveLength(1);
    expect(out[0].engine).toBe("flux");
    expect(drew(calls, ":3391")).toBe(true);
  });

  it("draws the set on Flux when Flow is not there at all", async () => {
    const calls = fakePc({ gflow: "down" });
    const { drawSetOnMyPc } = await load();
    const out = await drawSetOnMyPc({ prompt: "a fox", width: 1024, height: 1024 }, 3);
    expect(out).toHaveLength(3);
    expect(out.every((o) => o.engine === "flux")).toBe(true);
    expect(calls.filter((c) => c.url.endsWith(":3391/generate"))).toHaveLength(3);
  });

  it("does NOT ask Flow again after a failed set -- that would spend the day's pool twice", async () => {
    // Flow may already have charged for part of a set that then failed.
    // Re-asking per picture is how one request costs two days of quota.
    const calls = fakePc({ gflow: "fails" });
    const { drawSetOnMyPc } = await load();
    const out = await drawSetOnMyPc({ prompt: "a fox", width: 1024, height: 1024 }, 3);
    expect(calls.filter((c) => c.url.endsWith(":3392/draw"))).toHaveLength(1);
    expect(out).toHaveLength(3);
    expect(out.every((o) => o.engine === "flux")).toBe(true);
    expect(out[0].note).toMatch(/Flux 2 Klein drew them instead/);
  });

  it("never asks for more than the ceiling, however many were requested", async () => {
    const calls = fakePc();
    const { drawSetOnMyPc, MAX_SET } = await load();
    await drawSetOnMyPc({ prompt: "a fox", width: 1024, height: 1024 }, 99);
    expect((calls.find((c) => c.url.endsWith(":3392/draw"))?.body as { count: number }).count).toBe(MAX_SET);
  });

  it("waits longer for a bigger set, and still has a ceiling", async () => {
    const { setTimeoutMs } = await load();
    expect(setTimeoutMs(4)).toBeGreaterThan(setTimeoutMs(1));
    expect(setTimeoutMs(1)).toBe(setTimeoutMs(0));
    expect(setTimeoutMs(99)).toBeLessThanOrEqual(30 * 60 * 1000);
  });
});
