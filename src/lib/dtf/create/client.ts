// ---------------------------------------------------------------------------
// DTF Studio › Create — the browser half.
//
// The routes, and the drawing pipeline that only a browser can run:
//
//   brief ──drawPrompt──▶ drawOnMyPc (gflow / Flux 2 on the owner's PC, free)
//         ──cutout──────▶ real alpha (alpha.ts), trimmed, MEASURED
//         ──upload──────▶ a DTF asset (kind "ai"), the same store the garment
//                         editor and the print queue already read
//
// Why the browser draws: the site runs on a Cloudflare Worker that cannot
// reach 127.0.0.1 on the owner's PC; the tab can (docs/images.md). When the
// tab can't reach a drawer either — a phone, another computer — `drawDesign`
// returns `{ unreachable }` and the page offers to file the brief in In Queue
// (`app:dtf-studio`) instead of a dead end.
// ---------------------------------------------------------------------------

import { reportCaught } from "@/lib/site-errors/client";
import { drawOnMyPc, probeAnyDrawer, probeGflowState } from "@/lib/images/pcDraw";
import { fileRequest } from "@/lib/studio-home/fileRequest";
import { api as dtfApi, ApiError } from "../client";
import { alphaReport, cutBackground, inkCount, trimBox, type AlphaReport } from "./alpha";
import { dissolveIntoShirt } from "./fade";
import type { Question } from "./interview";
import { halftoneFades } from "../halftone";
import { drawPrompt, hexToRgb, printPixels, type DrawPrompt } from "./brief";
import { briefSummary } from "./queueText";
import type { CreateMode, Design, DesignBrief, DesignVersion, ShirtStyle } from "./types";

async function json<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, body.error || `Something went wrong (${res.status}).`);
  return body;
}

const post = <T>(url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => json<T>(r));

export interface ArtistReply {
  reply: string;
  question: string | null;
  ideas: string[];
  brief: DesignBrief | null;
  card: { label: string; value: string }[];
  /** The quick multiple-choice questions, when the call asked for them. */
  questions?: Question[];
  notes: string[];
  offline?: boolean;
}

export interface StyleReply {
  style: ShirtStyle;
  reply: string;
  changed: string[];
  notes: string[];
  offline?: boolean;
}

export const createApi = {
  chat: (body: {
    mode: CreateMode;
    message: string;
    history: { role: "user" | "assistant"; content: string }[];
    brief: DesignBrief | null;
    drawn: boolean;
    shirtColor?: string;
    styleId?: string;
    referenceAssetIds: string[];
    brain?: string;
    /** Send the quick questions with the idea. */
    interview?: boolean;
  }) => post<ArtistReply>("/api/dtf/me/create/chat", body),
  style: (body: { message: string; referenceAssetIds: string[]; current: ShirtStyle | null; brain?: string }) => post<StyleReply>("/api/dtf/me/create/style", body),
  styles: () => fetch("/api/dtf/me/create/styles", { cache: "no-store" }).then((r) => json<{ styles: ShirtStyle[]; signedIn: boolean }>(r)),
  styleAction: (body: Record<string, unknown>) => post<{ style: ShirtStyle | null; styles: ShirtStyle[] }>("/api/dtf/me/create/styles", body),
  designs: () => fetch("/api/dtf/me/create/designs", { cache: "no-store" }).then((r) => json<{ designs: Design[] }>(r)),
  designAction: (body: Record<string, unknown>) => post<{ design: Design | null }>("/api/dtf/me/create/designs", body),
  check: (body: { image: string; expected: string[] }) => post<SpellCheck>("/api/dtf/me/create/check", body),
};

/** Where a saved asset is served from (owner-checked by the route). */
export const assetUrl = (id: string) => `/api/dtf/assets/${id}`;

// ----- pixels in the browser -------------------------------------------------------

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That picture couldn't be opened."));
    img.src = src;
  });
}

export interface Cutout {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  report: AlphaReport;
  background: string;
  inks: number;
  /** Set when the background was deliberately left in place, with the reason in plain words. */
  kept?: string;
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture couldn't be encoded."))), "image/png"));
}

/**
 * Cut the background out of a drawn picture and trim the empty space.
 * `fadeInto` = a shirt colour: the scene is kept and its edges dissolve into it.
 * `force` = the person pressed "Remove background" on a picture that looked
 * clear already: the border colour is keyed out regardless.
 */
export async function cutout(src: string, key?: string, opts: { trim?: boolean; force?: boolean; fadeInto?: string } = {}): Promise<Cutout> {
  const img = await loadImage(src);
  const c = canvasOf(img.naturalWidth, img.naturalHeight);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const px = { data: data.data, width: c.width, height: c.height };
  const shirt = opts.fadeInto ? hexToRgb(opts.fadeInto) : null;
  let kind: string;
  let kept: string | undefined;
  if (shirt) {
    dissolveIntoShirt(px, shirt);
    kind = "fade";
  } else ({ kind, kept } = cutBackground(px, key ? (hexToRgb(key) ?? undefined) : undefined, { force: opts.force }));
  ctx.putImageData(data, 0, 0);
  let report = alphaReport(px);
  let out = c;
  if (opts.trim !== false && report.box) {
    const t = trimBox(report, c.width, c.height);
    if (t.w < c.width || t.h < c.height) {
      out = canvasOf(t.w, t.h);
      out.getContext("2d")!.drawImage(c, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
      const trimmed = out.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, t.w, t.h);
      report = alphaReport({ data: trimmed.data, width: t.w, height: t.h });
    }
  }
  const ink = out.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, out.width, out.height);
  const blob = await toBlob(out);
  return { blob, dataUrl: out.toDataURL("image/png"), width: out.width, height: out.height, report, background: kind, kept, inks: inkCount({ data: ink.data, width: out.width, height: out.height }) };
}

/** Measure a PNG that is already saved — "alpha ✓" on every card is this, not a claim. */
export async function measure(src: string): Promise<AlphaReport> {
  const img = await loadImage(src);
  const c = canvasOf(img.naturalWidth, img.naturalHeight);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  return alphaReport({ data: d.data, width: c.width, height: c.height });
}

/** Recolour: swap one ink for another on the opaque pixels near it. A version, never an overwrite. */
export async function recolor(src: string, from: string, to: string, tolerance = 70): Promise<Blob> {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  if (!a || !b) throw new Error("Pick two colours.");
  const img = await loadImage(src);
  const c = canvasOf(img.naturalWidth, img.naturalHeight);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] === 0) continue;
    const dist = Math.sqrt((p[i] - a[0]) ** 2 + (p[i + 1] - a[1]) ** 2 + (p[i + 2] - a[2]) ** 2);
    if (dist > tolerance) continue;
    // Keep the shading: move by the difference, not to a flat colour.
    p[i] = Math.max(0, Math.min(255, p[i] + b[0] - a[0]));
    p[i + 1] = Math.max(0, Math.min(255, p[i + 1] + b[1] - a[1]));
    p[i + 2] = Math.max(0, Math.min(255, p[i + 2] + b[2] - a[2]));
  }
  ctx.putImageData(d, 0, 0);
  return toBlob(c);
}

/** Crop to a box (fractions 0-1 of the picture). */
export async function crop(src: string, box: { x: number; y: number; w: number; h: number }): Promise<Blob> {
  const img = await loadImage(src);
  const x = Math.round(box.x * img.naturalWidth);
  const y = Math.round(box.y * img.naturalHeight);
  const w = Math.max(8, Math.round(box.w * img.naturalWidth));
  const h = Math.max(8, Math.round(box.h * img.naturalHeight));
  const c = canvasOf(w, h);
  c.getContext("2d")!.drawImage(img, x, y, w, h, 0, 0, w, h);
  return toBlob(c);
}

/**
 * The print-ready PNG: the artwork scaled to its print size at 300 DPI, with a
 * pHYs chunk saying so, transparency kept. Never flattened onto any colour.
 */
export async function exportPrintPng(src: string, widthCm: number, heightCm: number, dpi = 300): Promise<{ blob: Blob; width: number; height: number; upscale: number }> {
  const img = await loadImage(src);
  const want = printPixels({ widthCm, heightCm }, dpi);
  // Fit inside the print box, keep the art's own aspect.
  const scale = Math.min(want.width / img.naturalWidth, want.height / img.naturalHeight);
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const c = canvasOf(w, h);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  // A fade prints as dots, never as half-clear pixels (halftone.ts).
  const px = ctx.getImageData(0, 0, w, h);
  if (halftoneFades(px.data, w, h, dpi).changed) ctx.putImageData(px, 0, 0);
  const { withPhys } = await import("../png");
  const raw = new Uint8Array(await (await toBlob(c)).arrayBuffer());
  const blob = new Blob([withPhys(raw, dpi) as Uint8Array<ArrayBuffer>], { type: "image/png" });
  return { blob, width: w, height: h, upscale: scale };
}

// ----- drawing a design ----------------------------------------------------------------

export interface DrawnVersion {
  version: DesignVersion;
  preview: string;
  report: AlphaReport;
  /** The edges melt into the shirt (asked for, or because it could not be cut out). */
  faded: boolean;
  inks: number;
  note?: string;
  prompt: DrawPrompt;
}

export type DrawResult = { ok: true; drawn: DrawnVersion[] } | { ok: false; unreachable: true; why: string } | { ok: false; unreachable: false; why: string };

/** Data URLs of the reference pictures, for the drawer (portraits need the face). */
export async function refsAsDataUrls(ids: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const id of ids.slice(0, 3)) {
    try {
      const blob = await fetch(assetUrl(id)).then((r) => (r.ok ? r.blob() : null));
      if (!blob) continue;
      out.push(await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(blob);
      }));
    } catch {
      // A reference that won't load is skipped; the draw still happens.
    }
  }
  return out;
}

/**
 * Draw `count` versions of a brief, each cut to real alpha and saved as an
 * asset. Calls `onOne` as each lands so the page shows them arriving.
 */
export type SpellCheck = { ran: true; ok: boolean; missing: string[]; nearMisses: string[]; read: string } | { ran: false; why: string };

/**
 * Proof-read a drawn artwork against the confirmed words. The art is laid on
 * mid-grey first — a transparent PNG reads as black to a vision model and its
 * dark outlines vanish — and sent at ≤ 1024 px as a JPEG.
 */
export async function checkWords(src: string, expected: string[]): Promise<SpellCheck> {
  const img = await loadImage(src);
  const scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  const g = c.getContext("2d")!;
  g.fillStyle = "#8a8f98";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return createApi.check({ image: c.toDataURL("image/jpeg", 0.9), expected });
}

export async function drawDesign(
  brief: DesignBrief,
  style: ShirtStyle | null,
  opts: { count: number; refIds: string[]; startVariant?: number; note?: string; onOne?: (v: DrawnVersion) => void },
): Promise<DrawResult> {
  const drawer = await probeAnyDrawer();
  if (!drawer.up) return { ok: false, unreachable: true, why: drawer.why || "Nothing on your PC is answering, so it can't draw right now." };
  const refs = opts.refIds.length ? await refsAsDataUrls(opts.refIds) : [];
  // With Flow signed out, gflow could only hand this to Flux at 1280x720 and crop
  // the print shape out of it (635x720 measured). Asked directly, Flux draws the
  // real shape at the size drawSize chose — about four times the pixels.
  const gflow = await probeGflowState(true);
  const engine = gflow.up && gflow.signedOut ? ("flux" as const) : undefined;
  const drawn: DrawnVersion[] = [];
  let lastErr = "";
  for (let i = 0; i < Math.max(1, Math.min(4, opts.count)); i++) {
    const variant = (opts.startVariant ?? 0) + i;
    const prompt = drawPrompt(brief, style, variant, { refs: refs.length });
    try {
      let out = await drawOnMyPc({ prompt: prompt.prompt, negative: prompt.negative, width: prompt.width, height: prompt.height, refs, seed: (Date.now() % 100000) + variant, engine });
      if (!out) return { ok: false, unreachable: true, why: "Your PC stopped answering mid-way." };
      // The picture is drawn whole, cool backdrop and all. Removal is a
      // guardrail run AFTER, and only when there is a flat backdrop around the
      // design that cuts cleanly (owner, 29 Dec 2026: "make the image without
      // the background removal, only use it if needed after the image is
      // created"). A design that runs to the edges, or a backdrop that bleeds
      // into the subject, is kept whole and the page offers Remove background.
      let cut = prompt.finish === "fade" ? await cutout(out.image, undefined, { fadeInto: prompt.key.hex }) : brief.transparent ? await cutout(out.image, prompt.key.hex) : await cutout(out.image, undefined, { trim: false });
      // A picture that runs to its edges cannot be cut out, and left whole it prints
      // as a hard box. Its edges melt into the shirt instead; the original is kept.
      if (brief.transparent && cut.background === "none") cut = await cutout(out.image, undefined, { fadeInto: brief.shirtColor });
      const wasCut = brief.transparent && cut.background !== "none";
      if (brief.transparent && !cut.report.realAlpha) {
        lastErr = cut.kept ?? "This one runs to the edges, so it was kept whole — press Remove background if it needs to sit on the shirt without a backdrop.";
      }
      // When a cut happened, the uncut original is kept too, so "Restore background" is one press.
      let rawAssetId: string | undefined;
      if (wasCut) {
        try {
          const raw = await (await fetch(out.image)).blob();
          rawAssetId = (await dtfApi.upload(raw, "ai", `${brief.subject || "design"} (with background).png`.slice(0, 80))).asset.id;
        } catch (err) {
          // The cut version still saves; only the one-press restore is lost, and that is logged.
          reportCaught(err, "dtf-create/keep-original");
        }
      }
      const { asset } = await dtfApi.upload(cut.blob, "ai", `${brief.subject || "design"}.png`.slice(0, 80));
      const version: DesignVersion = {
        id: `ver_${Math.random().toString(36).slice(2, 10)}`,
        assetId: asset.id,
        width: cut.width,
        height: cut.height,
        note: opts.note ?? (variant ? `variation ${variant}` : "drawn"),
        drawnBy: out.label,
        transparentShare: Math.round(cut.report.transparentShare * 1000) / 1000,
        rawAssetId,
        createdAt: new Date().toISOString(),
      };
      const one: DrawnVersion = { version, preview: cut.dataUrl, report: cut.report, faded: cut.background === "fade", inks: cut.inks, note: [out.note, brief.transparent && !cut.report.realAlpha ? lastErr : ""].filter(Boolean).join(" ") || undefined, prompt };
      drawn.push(one);
      opts.onOne?.(one);
    } catch (err) {
      lastErr = err instanceof Error ? err.message : "The drawing failed.";
      if (err instanceof ApiError && err.status === 401) return { ok: false, unreachable: false, why: "Sign in to keep your artwork." };
    }
  }
  if (!drawn.length) return { ok: false, unreachable: false, why: lastErr || "Nothing came back from your PC." };
  return { ok: true, drawn };
}

/** Save an upload (a reference or a photo) as a DTF asset the routes can read. */
export async function uploadRef(file: File): Promise<string> {
  const { asset } = await dtfApi.upload(file, "reference", file.name.slice(0, 80));
  return asset.id;
}

/** Phone / PC off: the brief goes to In Queue so the PC draws it later. Never a dead end. */
export async function queueBrief(brief: DesignBrief, style: ShirtStyle | null, refIds: string[]): Promise<"filed" | "already"> {
  const pictures = refIds.length ? await refsAsDataUrls(refIds) : [];
  return fileRequest("app:dtf-studio", briefSummary(brief, style), pictures);
}
