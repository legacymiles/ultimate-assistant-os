// ---------------------------------------------------------------------------
// Dropping a photo anywhere on the page.
//
// The ask was "drop a photo anywhere to set the face". The interesting part is
// not the drop - it is the half of the page where dropping makes no sense. Two
// of the five agents cannot wear a photograph at all: the 3D one is a modelled
// head and the local one is whatever LiveTalking is serving on the PC. A drop
// zone that silently swallows a file on those two would be worse than none.
//
// So this module answers one question - who would wear this? - and the page
// does the rest: it keeps the file, says which agent can take it, and offers to
// switch. Nothing is thrown away, and nothing happens silently.
// ---------------------------------------------------------------------------

import type { AgentId, Surface } from "./agents";

/** Which agent would actually wear a dropped photo, if any. */
export function wearer(surface: Surface): AgentId | null {
  if (surface === "anam") return "api-face";
  if (surface === "gemini") return "gemini-live";
  // The combo agent wears an Anam face, built from a photo exactly as the API
  // agent's is — and from the SAME stored face, so a photo dropped on either
  // one is worn by both.
  if (surface === "combo") return "own-face";
  return null;
}

/** The three image types every one of these faces accepts. */
export const DROP_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/**
 * Is this dropped thing a photograph at all?
 *
 * Returns the reason it is not, or null when it is. Deliberately permissive
 * about size - each agent has its own, stricter rules (Anam's 4.5 MB, Google's
 * 704x1280 minimum) and they say so in their own words. This is only the door.
 */
export function checkDrop(file: { type: string; name: string } | null): string | null {
  if (!file) return "Nothing came through with that drop. Try dragging the picture itself.";
  if (!file.type.startsWith("image/")) {
    const what = file.name.split(".").pop();
    return what && what.length <= 5
      ? `That's a .${what.toLowerCase()} file, not a picture. A JPEG, PNG or WebP photo of a face is what he can wear.`
      : "That isn't a picture. A JPEG, PNG or WebP photo of a face is what he can wear.";
  }
  if (!(DROP_TYPES as readonly string[]).includes(file.type)) {
    return "That picture is in a format none of the faces accept. Save it as a JPEG or a PNG and drop it again.";
  }
  return null;
}

/**
 * What the page says the moment a good photo lands.
 *
 * `setUp` is whether that agent is actually ready to take it. It matters: an
 * agent with no key yet shows a paste box, not a face picker, so promising
 * that the photo is on its way to Anam would be a lie you could watch not
 * happen. The photo is kept either way - it is applied the moment the agent
 * is ready - and the sentence says which of the two is true.
 */
export function dropLanded(surface: Surface, name: string, setUp = true): string {
  const who = wearer(surface);
  const short = name.length > 40 ? `${name.slice(0, 37)}…` : name;
  if (who === "api-face") {
    return setUp
      ? `Got ${short}. Sending it to Anam to build his face.`
      : `Got ${short}. He'll wear it as soon as this agent is set up — it's kept until then.`;
  }
  if (who === "gemini-live") {
    return setUp
      ? `Got ${short}. He'll wear it when the session opens.`
      : `Got ${short}. He'll wear it once Google is connected — it's kept until then.`;
  }
  if (who === "own-face") {
    // Worth saying out loud, because this is the agent where a dropped photo
    // does the most: Google will not put the owner's face on an avatar without
    // the allowlist, and Anam will.
    return setUp
      ? `Got ${short}. Sending it to Anam to build the face he'll wear.`
      : `Got ${short}. He'll wear it as soon as both halves are set up — it's kept until then.`;
  }
  return `Got ${short}, but this agent can't wear a photo.`;
}

/**
 * The offer made when the photo landed on an agent that cannot wear one.
 * Null when the current agent can, so the page shows nothing.
 */
export function dropOffer(surface: Surface): { label: string; to: AgentId } | null {
  if (wearer(surface)) return null;
  // The API agent, not Gemini: it is free, it is the one that has worked, and
  // offering the billed agent as the answer to a dropped file would be the
  // kind of nudge towards spending the gate exists to prevent.
  return { label: "Put it on the API agent", to: "api-face" };
}
