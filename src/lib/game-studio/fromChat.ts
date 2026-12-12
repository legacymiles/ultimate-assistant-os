// ---------------------------------------------------------------------------
// Jarvis chat → Game Studio. Pure: picks what a chat turn attached that Game
// Studio can keep as references (pictures, and the frames a video was sent
// as), and builds the request body. The chat tool posts it to /api/game-studio
// — the same `request` op Claude Code's game_request reaches, so one game has
// one project whichever door it came in by.
// ---------------------------------------------------------------------------

import type { ChatMedia } from "@/lib/new-jarvis/chatMedia";
import type { RecreationMode } from "./types";

const MAX_IMAGES = 8;

/** Data-URL pictures from the turn: images first, then video frames, at most eight. */
export function referenceImages(media: readonly ChatMedia[] = []): string[] {
  const urls: string[] = [];
  const order = [...media].sort((a, b) => (a.kind === "image" ? 0 : 1) - (b.kind === "image" ? 0 : 1));
  for (const m of order) {
    for (const part of m.parts as unknown as { type?: string; image_url?: { url?: string } }[]) {
      const url = part?.type === "image_url" ? part.image_url?.url : undefined;
      if (url && /^data:image\/(png|jpe?g|webp);base64,/.test(url)) urls.push(url);
      if (urls.length >= MAX_IMAGES) return urls;
    }
  }
  return urls;
}

export interface GameRequestBody {
  op: "request";
  text: string;
  title?: string;
  mode?: RecreationMode;
  forWhom?: string;
  images: string[];
}

export function gameRequestBody(args: Record<string, unknown>, media: readonly ChatMedia[] = []): GameRequestBody {
  const text = String(args.request ?? args.idea ?? "").trim();
  if (text.length < 3) throw new Error("Say what game to make or change, in a line or more.");
  const mode = args.mode === "faithful" || args.mode === "creative" ? (args.mode as RecreationMode) : undefined;
  const title = typeof args.title === "string" && args.title.trim() ? args.title.trim().slice(0, 80) : undefined;
  const forWhom = typeof args.for_whom === "string" && args.for_whom.trim() ? args.for_whom.trim().slice(0, 80) : undefined;
  return { op: "request", text: text.slice(0, 4000), ...(title ? { title } : {}), ...(mode ? { mode } : {}), ...(forWhom ? { forWhom } : {}), images: referenceImages(media) };
}

/** Where Game Studio shows a project. */
export function projectUrl(id: string): string {
  return `/apps/game-studio?section=projects&p=${encodeURIComponent(id)}`;
}
