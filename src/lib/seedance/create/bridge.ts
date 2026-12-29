// ---------------------------------------------------------------------------
// The edit half of the local bridge, for the browser.
//
// /film (src/lib/studio/film.ts) renders the shots on the owner's GPU; /edit
// (tools/studio-bridge/edit.mjs) cuts them — or, with no film yet, cuts
// stand-in cards into a free animatic in about a minute. Both live on the
// bridge at 127.0.0.1:42010, which a deployed page can still reach because the
// owner's own browser is the one making the call.
// ---------------------------------------------------------------------------

import type { CoverageSlot, Edl } from "../direction/edl";
import { reportCaught } from "@/lib/site-errors/client";
export { BRIDGE } from "@/lib/studio/render";
import { BRIDGE } from "@/lib/studio/render";
import type { ClipLook } from "../vfx/look";
import type { Capability } from "../vfx/craft";
import type { VfxOutcome } from "./vfxEdit";

export interface EditView {
  status: "queued" | "rendering" | "done" | "error";
  stage?: string;
  progress: number;
  warnings: string[];
  error?: string;
  position?: number;
  seconds?: number;
  /** What the renderer is doing this second, in words. */
  say?: string;
  /** What the compositor really did, once done; absent when the cut asked for no effects. */
  vfx?: VfxOutcome;
  /** True when the same cut without its effects can be fetched to compare. */
  before?: boolean;
}

export type BridgeState = "ok" | "offline" | "outdated";

/**
 * Whether the bridge is up AND new enough to cut. A bridge started before
 * /edit existed answers /health but 404s the edit — that is "restart it", not
 * "start it", and the owner should be told which.
 */
export async function bridgeState(): Promise<BridgeState> {
  try {
    const res = await fetchHealth();
    const h = (await res.json()) as { ok?: boolean; edit?: boolean };
    if (!h.ok) return "offline";
    return h.edit ? "ok" : "outdated";
  } catch {
    return "offline";
  }
}

/**
 * Whether this PC can put VFX into the picture. A renderer from before the
 * compositor would cut the film and silently drop every effect, so a VFX style
 * asks this first and never calls that result finished.
 */
const NEEDS: Record<string, Capability[]> = { depth: ["depth-map", "surface-light"], pose: ["joint-track"], clean: ["inpaint"] };

export async function vfxState(): Promise<{ ok: boolean; why: string; cannot: Capability[] }> {
  try {
    const h = (await (await fetchHealth()).json()) as { vfx?: { ok: boolean; why?: string; models?: Record<string, boolean> } };
    if (!h.vfx) return { ok: false, cannot: [], why: "Your PC's renderer is an older copy that can cut but can't composite effects. Run tools/studio-bridge/install-autostart.cmd from the current copy of the hub once: it replaces the old one." };
    // A model that is not on this PC takes away exactly the effects that stand on it, and the plan leaves them out.
    const cannot = Object.entries(NEEDS).flatMap(([model, caps]) => (h.vfx!.models?.[model] === false ? caps : []));
    return { ok: h.vfx.ok, why: h.vfx.why ?? "", cannot };
  } catch {
    return { ok: false, cannot: [], why: BRIDGE_HELP.offline };
  }
}

const looked = new Map<string, ClipLook>();

/**
 * What is in each clip, as the PC saw it: people, faces, camera, light. Reads
 * once per clip and remembers. A clip that cannot be read is simply missing
 * from the answer: the edit still works, it just knows less about it.
 */
export async function looksOf(ids: string[], onProgress: (done: number, total: number) => void = () => {}, maxMinutes = 8): Promise<Map<string, ClipLook>> {
  const want = [...new Set(ids)];
  const waiting = new Set(want.filter((id) => !looked.has(id)));
  const deadline = Date.now() + maxMinutes * 60_000;
  while (waiting.size && Date.now() < deadline) {
    await Promise.all([...waiting].map(async (id) => {
      try {
        const res = await fetch(`${BRIDGE}/clip/${id}/look`, { signal: AbortSignal.timeout(8000) });
        const v = (await res.json()) as { status?: string; look?: ClipLook; error?: string };
        if (v.look) looked.set(id, v.look);
        if (v.look || v.status === "error" || !res.ok) waiting.delete(id);
        if (v.status === "error") reportCaught(new Error(v.error ?? "clip not read"), "seedance-studio/footage/look");
      } catch (e) {
        reportCaught(e, "seedance-studio/footage/look");
        waiting.delete(id);
      }
    }));
    onProgress(want.length - waiting.size, want.length);
    if (waiting.size) await sleep(1500);
  }
  return new Map(want.flatMap((id) => (looked.has(id) ? [[id, looked.get(id)!] as const] : [])));
}

export const BRIDGE_HELP: Record<Exclude<BridgeState, "ok">, string> = {
  offline:
    "Your PC's free renderer isn't running. Double-click tools/studio-bridge/install-autostart.cmd once — it starts now "
    + "and every time you sign in — then press the button again.",
  outdated:
    "Your PC's renderer is an older copy that can't edit yet. Run tools/studio-bridge/install-autostart.cmd from the "
    + "current copy of the hub — it replaces the old one and starts with the editor — then press the button again.",
};

export async function startEdit(body: {
  edl: Edl;
  coverage: CoverageSlot[];
  filmId?: string;
  animatic?: boolean;
  soundtrack?: string;
  /** Per slot, one of the user's clips on the PC (POST /clip) and where in it to start. */
  clips?: { slot: number; clipId: string; fromSec: number }[];
  /** The person's own picture of a place (data URL): what "@place" in the cut means. */
  place?: string;
}): Promise<string> {
  const res = await fetch(`${BRIDGE}/edit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!data.id) throw new Error(data.error ?? "The renderer refused the edit.");
  return data.id;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface FinishedEdit {
  id: string;
  /** A playable URL for this session. */
  url: string;
  /** The same cut without its effects, to compare against. */
  beforeUrl: string | null;
  vfx: VfxOutcome | null;
  warnings: string[];
}

/** Poll an edit until it is cut; resolves with a playable URL for this session. */
export const watchEdit = async (id: string, onView: (v: EditView) => void, maxMinutes = 30): Promise<string> => (await watchEditFull(id, onView, maxMinutes, false)).url;

/** The same, with the before picture and the compositor's own account of what it did. */
export async function watchEditFull(id: string, onView: (v: EditView) => void, maxMinutes = 60, compare = true): Promise<FinishedEdit> {
  const deadline = Date.now() + maxMinutes * 60_000;
  while (Date.now() < deadline) {
    await sleep(1500);
    const v = (await (await fetch(`${BRIDGE}/edit/${id}`)).json()) as EditView;
    onView(v);
    if (v.status === "error") throw new Error(v.error ?? "The edit failed.");
    if (v.status === "done") {
      const get = async (what: string) => {
        const res = await fetch(`${BRIDGE}/edit/${id}/${what}`);
        if (!res.ok) throw new Error("The finished video couldn't be fetched from your PC. Press the button again: the cut is kept.");
        return URL.createObjectURL(await res.blob());
      };
      return { id, url: await get("file"), beforeUrl: compare && v.before ? await get("before") : null, vfx: v.vfx ?? null, warnings: v.warnings };
    }
  }
  throw new Error("The edit is taking far longer than it should — check the renderer window.");
}

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** A photo shrunk to a reference the renderer can carry (longest side ≤ 1024). */
export async function shrinkImage(file: File, max = 1024): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(`Couldn't open ${file.name}.`));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * /health, patient enough for a renderer that is busy: a bridge mid-render
 * used to take seconds to answer and was reported as switched off. Two tries,
 * 6 s each, before saying it is not there.
 */
async function fetchHealth(): Promise<Response> {
  try {
    return await fetch(`${BRIDGE}/health`, { signal: AbortSignal.timeout(6000) });
  } catch {
    return fetch(`${BRIDGE}/health`, { signal: AbortSignal.timeout(6000) });
  }
}
