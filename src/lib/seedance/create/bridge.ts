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
import { BRIDGE } from "@/lib/studio/render";

export interface EditView {
  status: "queued" | "rendering" | "done" | "error";
  stage?: string;
  progress: number;
  warnings: string[];
  error?: string;
  position?: number;
  seconds?: number;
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

/** Poll an edit until it is cut; resolves with a playable URL for this session. */
export async function watchEdit(id: string, onView: (v: EditView) => void, maxMinutes = 30): Promise<string> {
  const deadline = Date.now() + maxMinutes * 60_000;
  while (Date.now() < deadline) {
    await sleep(1500);
    const v = (await (await fetch(`${BRIDGE}/edit/${id}`)).json()) as EditView;
    onView(v);
    if (v.status === "error") throw new Error(v.error ?? "The edit failed.");
    if (v.status === "done") {
      const blob = await (await fetch(`${BRIDGE}/edit/${id}/file`)).blob();
      return URL.createObjectURL(blob);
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
