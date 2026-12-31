import { describe, expect, it } from "vitest";
import { Busy, fillOnce, startSiteMedia } from "./site-media.mjs";

const conn = { hub: "http://hub.test", token: "t" };
const job = { site: "roam", id: "hero", kind: "image", prompt: "a street at dusk", width: 1024, height: 768 };
const art = async () => ({ bytes: Buffer.from("x"), ext: "jpg", type: "image/jpeg", engine: "Flux 2" });
const all = async () => ({ can: ["image", "video"] });

/** A hub that hands out one job and remembers what it was told. */
function hub(over = {}) {
  const said = [];
  const fetchImpl = async (url, init) => {
    if (init.method === "PUT") { said.push("PUT"); return new Response(null, { status: over.put ?? 200 }); }
    const b = JSON.parse(init.body);
    said.push(b.op + (b.error ? `:${b.error}` : ""));
    return Response.json(b.op === "claim" ? { job: over.empty ? null : job } : b.op === "sign" ? { url: "http://store.test/f" } : { ok: true });
  };
  return { said, fetchImpl };
}
const run = (h, more = {}) => fillOnce({ conn, fetchImpl: h.fetchImpl, able: all, image: art, onLog: () => {}, ...more });

describe("site media on the PC", () => {
  it("claims, draws, uploads and says it is done", async () => {
    const h = hub();
    expect(await run(h)).toMatchObject({ done: true });
    expect(h.said).toEqual(["claim", "sign", "PUT", "done"]);
  });

  it("asks for nothing when this PC cannot draw", async () => {
    const h = hub();
    expect(await run(h, { able: async () => ({ can: [], why: "the card is busy" }) })).toEqual({ idle: true, why: "the card is busy" });
    expect(h.said).toEqual([]);
  });

  it("puts the slot back, uncharged, when the card turned busy", async () => {
    const h = hub();
    await run(h, { image: async () => { throw new Busy("the card is busy"); } });
    expect(h.said).toEqual(["claim", "release"]);
  });

  it("reports a failed drawing and a failed upload", async () => {
    const a = hub();
    await run(a, { image: async () => { throw new Error("out of memory"); } });
    expect(a.said).toEqual(["claim", "fail:out of memory"]);
    const b = hub({ put: 500 });
    await run(b);
    expect(b.said).toEqual(["claim", "sign", "PUT", "fail:storage → 500"]);
  });

  it("keeps going after an error and says the same thing once", async () => {
    const lines = [];
    const stop = startSiteMedia({ startMs: 0, findHub: () => conn, onLog: (x) => lines.push(x), fill: async () => { throw new Error("offline"); } });
    await new Promise((r) => setTimeout(r, 30));
    stop();
    expect(lines).toEqual(["paused: offline"]);
  });
});

describe("drawVideo: gflow video goes first", () => {
  const job = { prompt: "a kite", width: 832, height: 480 };
  const art = (engine) => ({ engine });
  const out = Object.assign(new Error("out of credits"), { out: true });
  const run = async (over) => {
    const { drawVideo } = await import("./site-media.mjs");
    return drawVideo(job, { ready: async () => true, flow: async () => art("flow"), h3: async () => art("h3"), h3Up: async () => true, onLog: () => {}, ...over });
  };
  it("uses Flow while an account has credits", async () => {
    expect((await run({})).engine).toBe("flow");
  });
  it("uses H3 when no account has credits, or when Flow fails", async () => {
    expect((await run({ ready: async () => false })).engine).toBe("h3");
    expect((await run({ flow: async () => { throw out; } })).engine).toBe("h3");
  });
  it("puts the slot back in line when Flow is out and H3 is not running", async () => {
    const { Busy } = await import("./site-media.mjs");
    await expect(run({ flow: async () => { throw out; }, h3Up: async () => false })).rejects.toBeInstanceOf(Busy);
    await expect(run({ flow: async () => { throw new Error("bad prompt"); }, h3Up: async () => false })).rejects.toThrow("bad prompt");
  });
});
