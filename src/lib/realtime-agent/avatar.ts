// ---------------------------------------------------------------------------
// Give him your own face.
//
// Anam can build an avatar out of one photograph — `POST /v1/avatars`, with
// either a file or a public URL — and every plan includes it, the free one
// included. The result is an ordinary avatar with an id, which is what the
// session's `personaConfig.avatarId` already takes. So "upload a face" is not a
// new kind of session: it is one extra call before the one we already make.
//
// Two things about it are worth knowing before reading the code:
//
//   * Creation is not instant. The docs do not say whether the 201 waits, and
//     several of the returned fields are documented as null while it is still
//     generating. So this treats it as asynchronous and polls, which is correct
//     either way — a finished avatar simply polls once.
//   * A photo can be REFUSED, and for reasons a person can act on: too wide a
//     crop, a face the moderation filter will not take. Each of those has its
//     own code, and turning them into one "upload failed" would throw away the
//     only part of the answer that helps.
//
// Everything here is pure, so both of those are tested without a key.
// ---------------------------------------------------------------------------

export const AVATARS_CREATE_URL = "https://api.anam.ai/v1/avatars";

/** What Anam accepts, from their create-avatar reference (read Dec 7 2026). */
export const PHOTO_LIMITS = {
  types: ["image/jpeg", "image/png", "image/webp"] as const,
  /** 4.5 MB, their number exactly. */
  maxBytes: 4_500_000,
  /** The avatar model used for a photo. Cara 2 and 3 cannot be created from one. */
  model: "cara-4.1-express",
  /** The free plan's image-moderation quota: ten a day, five a minute. */
  freePerDay: 10,
} as const;

export function limitsLine(): string {
  return "A JPEG, PNG or WebP under 4.5 MB. Head and shoulders, facing the camera, plain background — that is what it builds from.";
}

/** A name for the face, inside Anam's 3–50 characters, never empty. */
export function avatarName(raw: string): string {
  const s = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, 50);
  if (s.length >= 3) return s;
  return "My face";
}

/** Why this file cannot be sent, in words that say what to do. Null when it can. */
export function checkPhoto(file: { type?: string; size?: number; name?: string }): string | null {
  const type = (file.type || "").toLowerCase();
  const size = file.size ?? 0;
  if (!type.startsWith("image/")) return "That isn't a picture. Pick a photo of a face — JPEG, PNG or WebP.";
  if (!(PHOTO_LIMITS.types as readonly string[]).includes(type)) {
    return "Anam takes JPEG, PNG or WebP. Save it as one of those and try again.";
  }
  if (size <= 0) return "That file is empty.";
  if (size > PHOTO_LIMITS.maxBytes) {
    const mb = (size / 1_000_000).toFixed(1);
    return `That photo is ${mb} MB and the limit is 4.5 MB. A smaller copy of the same picture works.`;
  }
  return null;
}

/**
 * Anam's refusal codes, turned into something a person can act on.
 *
 * These are the documented ones. An unknown code is not guessed at — it falls
 * through to a line that says the photo was refused and offers the one action
 * that always helps, which is a different photo.
 */
export function photoRefusal(code: string | undefined, status: number): string {
  switch ((code || "").toLowerCase()) {
    case "framing_too_wide":
      return "The face is too small in that photo. Crop it closer — head and shoulders filling most of the frame.";
    case "moderation_blocked":
    case "outpaint_content_blocked":
      return "Anam wouldn't build a face from that picture. Try a plain head-and-shoulders photo of one adult, facing the camera.";
    case "image_unprocessable":
      return "Anam couldn't read that image. A clear, unfiltered photo — no heavy compression or blur — usually works.";
    case "creation_in_progress":
      return "A face is already being built. Give it a moment and it'll appear.";
    case "creation_busy":
    case "moderation_rate_limited":
      return "Anam is busy building faces right now. Wait a few seconds and press it again.";
    default:
      break;
  }
  if (status === 403) return "This Anam account can't build custom faces. The gallery faces still work.";
  if (status === 429) return "That's today's limit for building faces — ten a day on the free plan. The ones you've made still work.";
  if (status === 401) return "Anam refused the key while building that face.";
  return "Anam refused that photo. A different head-and-shoulders picture is the thing most likely to work.";
}

/** One avatar, as both the gallery and the create call return it. */
export interface Avatar {
  id: string;
  name: string;
  /** A still of the finished face, when Anam has one. */
  image: string | null;
  /** Null while Anam is still building it — which is how "not ready" is known. */
  ready: boolean;
}

/**
 * Read Anam's avatar object. Their field is `displayName`, not `name`, and the
 * build-is-finished signal is not a status field but `videoUrl` turning from
 * null into a URL — so that is what `ready` reads.
 */
export function readAvatar(raw: unknown): Avatar | null {
  const o = raw as {
    id?: unknown;
    displayName?: unknown;
    name?: unknown;
    imageUrl?: unknown;
    portraitImageUrl?: unknown;
    videoUrl?: unknown;
  } | null;
  if (!o || typeof o.id !== "string" || !o.id) return null;
  const name =
    typeof o.displayName === "string" && o.displayName
      ? o.displayName
      : typeof o.name === "string" && o.name
        ? o.name
        : o.id;
  const image =
    typeof o.portraitImageUrl === "string" && o.portraitImageUrl
      ? o.portraitImageUrl
      : typeof o.imageUrl === "string" && o.imageUrl
        ? o.imageUrl
        : null;
  return { id: o.id, name, image, ready: typeof o.videoUrl === "string" && o.videoUrl.length > 0 };
}

/** How long to keep asking whether a face has finished building. */
export const BUILD_POLL_MS = 4_000;
/** Anam's own FAQ says under two minutes; stop asking at three and say so. */
export const BUILD_GIVE_UP_MS = 180_000;

export function buildingLine(elapsedMs: number): string {
  if (elapsedMs < 20_000) return "Building his face from your photo — this takes about a minute.";
  if (elapsedMs < 75_000) return "Still building. Anam says under two minutes, and it usually is.";
  return "Nearly there — it's taken longer than usual, but it hasn't failed.";
}
