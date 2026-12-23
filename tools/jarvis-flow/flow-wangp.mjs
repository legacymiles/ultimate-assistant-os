// ---------------------------------------------------------------------------
// The fallback lane: Flux 2 Klein on the owner's own graphics card.
//
// When both Flow pools are dry a set used to come back SHORT -- the step
// printed SKIPPED and the caller got four images where it asked for six. That
// is the worst failure this tool can have, because it is silent at the point
// it matters: a build carries on with a gap in it.
//
// This is deliberately NOT in flow-draw.mjs. That file is the only one that
// knows Flow's UI and is expected to be rewritten every month or two as Flow
// moves; this one talks to a local HTTP service with a contract that does not
// move. Keeping them apart means a Flow redesign cannot break the fallback.
//
// The transport already exists: tools/wangp-image is a long-lived helper on
// 127.0.0.1:3391 holding ONE Python worker with the model pinned in RAM --
// ~128 s for the first picture and ~18 s for every one after, which is why it
// is a service and not a script. We do not reimplement any of that; we POST.
// ---------------------------------------------------------------------------

import http from "node:http";

/** Where the drawer listens. Loopback by definition -- never a public host. */
export const DRAWER = process.env.JARVIS_FLOW_DRAWER || "http://127.0.0.1:3391";

/** A probe must never hold a set up; the helper answers in milliseconds when up. */
const PROBE_MS = 4000;

/** Cold start is ~128 s on the owner's card. Ten minutes is the helper's own ceiling. */
const DRAW_MS = 10 * 60 * 1000;

/**
 * POST and wait, on node:http rather than fetch.
 *
 * fetch (undici) gives up after 300 s waiting for response HEADERS, whatever
 * AbortSignal says -- and the drawer sends no headers until the picture is
 * finished. So every render over five minutes died with "the drawer stopped
 * answering", while the helper was in fact still drawing happily: measured at
 * 5m11s on a loaded machine, and invisible before that only because a warm
 * render takes 18 s.
 *
 * tools/h3-lab-worker/lib/wangp.mjs carries this same warning in its header,
 * for the same reason. A generation gets no socket timeout at all; only the
 * overall ceiling applies.
 */
function postJson(url, payload, { timeoutMs }) {
  const body = Buffer.from(JSON.stringify(payload));
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: u.hostname,
        port: u.port || 80,
        path: u.pathname,
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": body.length },
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode || 0, text: data }));
      },
    );
    // No socket timeout: the whole point is to hold one request open for
    // minutes. The ceiling below is the only limit.
    req.setTimeout(0);
    const ceiling = setTimeout(() => req.destroy(new Error(`no answer in ${Math.round(timeoutMs / 60000)} minutes`)), timeoutMs);
    req.on("error", (err) => {
      clearTimeout(ceiling);
      reject(err);
    });
    req.on("close", () => clearTimeout(ceiling));
    req.end(body);
  });
}

/**
 * 16:9, to match what Flow hands back (~1344x756), at a size a 6 GB card
 * finishes rather than dies on. The styleprint gallery renders 1024x1280
 * (1.31 MP) on this same machine, so 0.92 MP here has room to spare.
 */
export function sizeFor(size = "1k", { withRefs = false } = {}) {
  // A reference image costs VRAM on top of the render itself, and this card has
  // 6 GB. Measured 2026-12-23: 1280x720 with one reference fails outright --
  // "unsufficient VRAM", WanGP's own spelling -- while 960x544 draws in 19s.
  // So a reference quietly lowers the ceiling rather than failing the picture;
  // a smaller picture that exists beats a bigger one that does not.
  if (withRefs) return { width: 960, height: 544 };
  return size === "2k" ? { width: 1920, height: 1088 } : { width: 1280, height: 720 };
}

/**
 * Turn image bytes into a data URL the helper will accept as a reference.
 *
 * This is what keeps a set looking like one set when it crosses lanes: the
 * Nano Banana 3 lead is handed to Flux exactly as it is handed to 2.1, so a
 * fallback image is a continuation of the set rather than a stranger in it.
 */
export function asDataUrl(bytes, contentType = "image/jpeg") {
  if (!bytes?.length) return "";
  const type = /^image\//.test(contentType) ? contentType : "image/jpeg";
  return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}

/** Is the drawer up, and can it take a job right now? Never throws. */
export async function probe() {
  try {
    const res = await fetch(`${DRAWER}/health`, { signal: AbortSignal.timeout(PROBE_MS) });
    if (!res.ok) return { up: false, busy: false, model: "", why: `the drawer answered ${res.status}` };
    const d = await res.json();
    if (!d?.ok || !d?.hasWanGP) {
      return { up: false, busy: false, model: "", why: "the helper is running but WanGP is not behind it — start WanGP in Pinokio" };
    }
    return { up: true, busy: Boolean(d.busy), model: String(d.model || ""), loaded: Boolean(d.loaded), why: "" };
  } catch {
    return {
      up: false,
      busy: false,
      model: "",
      why: `nothing is answering at ${DRAWER} — start it with: node tools/wangp-image/server.mjs (and WanGP in Pinokio)`,
    };
  }
}

/** The helper returns a data URL; we want bytes and the extension to save them under. */
export function decodeDataUrl(dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!m) return null;
  const type = m[1].toLowerCase();
  return {
    bytes: Buffer.from(m[2], "base64"),
    contentType: type,
    // The helper's own README: WanGP returns JPEG even when the path says .png,
    // so the declared type is the truth and the extension follows it.
    ext: type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg",
  };
}

/**
 * Draw one picture locally.
 *
 * `refs` are data URLs (at most three, the helper's limit). A 429 means the
 * card is already busy with someone else's render -- it draws one at a time --
 * so we wait once rather than failing the step, because the alternative is the
 * short set this whole module exists to prevent.
 */
export async function drawWithWanGP({ prompt, refs = [], seed = -1, size = "1k" }, { onWait } = {}) {
  const { width, height } = sizeFor(size, { withRefs: refs.length > 0 });
  const payload = {
    prompt,
    negative: "",
    width,
    height,
    seed,
    ...(refs.length ? { refs: refs.slice(0, 3).map((image) => ({ image })) } : {}),
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let res;
    try {
      res = await postJson(`${DRAWER}/generate`, payload, { timeoutMs: DRAW_MS });
    } catch (err) {
      throw new Error(
        `the drawer stopped answering part-way through (${err.message}) — the render may still be running; check ${DRAWER}/health before retrying`,
      );
    }

    if (res.status === 429) {
      if (attempt === 0) {
        onWait?.("the card is busy with another render — waiting 60s");
        await new Promise((r) => setTimeout(r, 60_000));
        continue;
      }
      throw new Error("the card is still busy with another render");
    }

    let data = {};
    try {
      data = JSON.parse(res.text);
    } catch {
      data = {};
    }
    if (res.status >= 400 || !data?.ok || !data?.image) {
      throw new Error(String(data?.error || "the picture could not be drawn on your PC"));
    }
    const img = decodeDataUrl(data.image);
    if (!img) throw new Error("the drawer returned something that was not an image");
    return { ...img, ms: Number(data.ms) || 0, model: String(data.model || "flux2_klein_4b") };
  }
  throw new Error("the card is still busy with another render");
}
