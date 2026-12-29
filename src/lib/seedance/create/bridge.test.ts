import { afterEach, describe, expect, it, vi } from "vitest";
import { vfxState } from "./bridge";

const says = (body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } })));
afterEach(() => vi.unstubAllGlobals());

describe("what this PC can really do", () => {
  it("takes away exactly the effects whose model is missing", async () => {
    says({ vfx: { ok: true, models: { depth: true, pose: false, clean: true } } });
    expect(await vfxState()).toMatchObject({ ok: true, cannot: ["joint-track"] });
  });
  it("takes nothing away when every model is there, or the PC does not say", async () => {
    says({ vfx: { ok: true, models: { depth: true, pose: true, clean: true } } });
    expect((await vfxState()).cannot).toEqual([]);
    says({ vfx: { ok: true } });
    expect((await vfxState()).cannot).toEqual([]);
  });
  it("says so when the renderer is an old copy", async () => {
    says({});
    const v = await vfxState();
    expect([v.ok, /older copy/.test(v.why)]).toEqual([false, true]);
  });
});
