// "Use my own video" for the Local agent — the rules, kept pure so the wording
// and the limits are tested.
//
// The owner drops a short clip of themselves; Jarvis's PC helper turns it into
// a LiveTalking face (tools/jarvis-bridge/own-face.mjs) and the Local agent
// wears it: their real footage, only the mouth redrawn. The video goes from
// this browser to the helper on 127.0.0.1 and nowhere else.

/** What the file picker offers. Phones record MP4 or MOV; browsers record WebM. */
export const ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-m4v,video/x-matroska,.mp4,.mov,.m4v,.webm,.mkv";

/** Same cap as the helper (own-face.mjs MAX_BYTES). */
export const MAX_BYTES = 200 * 1024 * 1024;
export const MIN_SECONDS = 5;
export const MAX_SECONDS = 60;
export const BEST_MIN_SECONDS = 15;
export const BEST_MAX_SECONDS = 30;

export type Wear = "alex" | "own";
export type OwnState = "idle" | "preparing" | "building" | "ready" | "failed";

/** What POST /face/own/status answers. */
export interface OwnStatus {
  state: OwnState;
  problem: string;
  /** 0–100 while it works, null otherwise. */
  progress: number | null;
  /** Why Alex is away while it works, or "". */
  note: string;
  /** The saved choice. */
  wear: Wear;
  /** What a start actually puts on: "own" only when chosen AND made. */
  wearing: Wear;
  /** A finished face from the owner's video is on the PC. */
  hasOwn: boolean;
  seconds: number;
  clipSeconds: number;
}

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv)$/i;

/** A video by its type, or by its name when the browser gave no type (common for .mov on Windows). */
export function isVideo(type: string, name: string): boolean {
  if (type) return type.startsWith("video/");
  return VIDEO_EXT.test(name);
}

/** The Content-Type the upload carries: the file's own, or one the helper accepts. */
export function uploadType(type: string, name: string): string {
  if (type.startsWith("video/")) return type;
  if (/\.mov$/i.test(name)) return "video/quicktime";
  if (/\.webm$/i.test(name)) return "video/webm";
  if (/\.mkv$/i.test(name)) return "video/x-matroska";
  return "video/mp4";
}

export interface VideoCheck {
  ok: boolean;
  /** Why it can't be used. */
  problem?: string;
  /** Usable, but not ideal. */
  hint?: string;
}

/**
 * Can this file be sent? `seconds` is what the browser read from it, or null
 * when it couldn't (the helper checks again with ffprobe, so null is allowed).
 */
export function checkVideo(file: { type: string; name: string; size: number }, seconds: number | null): VideoCheck {
  if (!isVideo(file.type, file.name)) return { ok: false, problem: "That isn't a video. Choose a video file — MP4, MOV or WebM." };
  if (!file.size) return { ok: false, problem: "That video is empty. Choose it again." };
  if (file.size > MAX_BYTES) {
    return { ok: false, problem: `That video is ${Math.round(file.size / 1024 / 1024)} MB; the most is 200 MB. Use a shorter clip — 15–30 seconds is plenty.` };
  }
  if (seconds !== null && Number.isFinite(seconds)) {
    if (seconds < MIN_SECONDS) {
      return { ok: false, problem: `That clip is only ${seconds.toFixed(1)} seconds. Use 15–30 seconds of you looking at the camera.` };
    }
    if (seconds > MAX_SECONDS) {
      return { ok: false, problem: `That clip is ${Math.round(seconds)} seconds. Use one under a minute — 15–30 seconds is best.` };
    }
    if (seconds < BEST_MIN_SECONDS) return { ok: true, hint: "Short clips work, but 15–30 seconds looks more natural." };
    if (seconds > BEST_MAX_SECONDS) return { ok: true, hint: "Only the first 30 seconds are used." };
  }
  return { ok: true };
}

/** The one line under the drop area for where the build is. */
export function statusLine(s: Pick<OwnStatus, "state" | "problem" | "progress" | "wearing"> | null): string {
  if (!s) return "";
  switch (s.state) {
    case "preparing":
      return "Getting your video ready on your PC…";
    case "building": {
      const p = s.progress ?? 0;
      if (p < 30) return "Reading every frame of your video…";
      if (p < 85) return "Finding your face in every frame…";
      return "Saving your face — nearly done…";
    }
    case "failed":
      return s.problem || "Making your face didn't work. Try another video.";
    case "ready":
      return wearLine(s.wearing);
    default:
      return "";
  }
}

/** Which face the Local agent wears, in words. */
export function wearLine(wearing: Wear): string {
  return wearing === "own" ? "The Local agent is wearing your face." : "The Local agent is wearing Alex's face.";
}

/** Progress 0–1 for the bar: the upload is the first tenth, the build the rest. */
export function barValue(uploaded: number | null, s: Pick<OwnStatus, "state" | "progress"> | null): number {
  if (uploaded !== null) return Math.max(0, Math.min(1, uploaded)) * 0.1;
  if (!s) return 0;
  if (s.state === "preparing") return 0.1;
  if (s.state === "building") return 0.1 + ((s.progress ?? 0) / 100) * 0.9;
  return s.state === "ready" ? 1 : 0;
}

/** A failed call to the helper, as something the owner can act on. */
export function helperProblem(status: number, message: string): string {
  if (status === 404) return "Jarvis's PC helper is an older version that can't make faces yet. Restart it (or this PC) once and it picks this up.";
  if (status === 0 || status === 401) return "Jarvis's PC helper isn't connected, so your video can't reach your PC.";
  return message || "Your PC couldn't take that video. Try again.";
}

/** Busy states, polled every 2 s. */
export function isWorking(state: OwnState | undefined): boolean {
  return state === "preparing" || state === "building";
}
