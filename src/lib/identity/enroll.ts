// ---------------------------------------------------------------------------
// Auto-enrolment — every photo added to a person's profile is offered to face
// recognition, instead of sitting there doing nothing.
//
// The bug this fixes: a photo only reaches recognition when it carries
// `ref: true` AND the person's `faceConsent` is granted. Three of the four
// ways a picture gets into a profile (the gallery's "Add photos", the Images
// library picker, Jarvis dropping one in) set neither — so adding four photos
// of your son changed nothing at all, silently.
//
// What happens now, for every photo in every person profile:
//
//   candidate  a profile photo that is not yet a reference and has not been
//              turned down. Derived, never written: the photos already sitting
//              in a profile become candidates the moment this ships, so the
//              backlog catches up by itself.
//   read       what vision made of it — one clear face, several faces, or not
//              a face at all (a logo, a document, a screenshot, a pet). Stored
//              on the photo so it is read once, not once per screen.
//   confirmed  the owner said yes: `ref: true`, consent switched on if it was
//              off, and the next syncIdentity() builds the template and hands
//              it to Camera Autopilot everywhere.
//   declined   the owner said no: remembered on the photo, never asked again.
//
// A read is a SUGGESTION. Vision pre-ticks the clear faces and pre-unticks the
// logos, and the owner always has the last word — which is the whole reason
// there is a confirm step and not just an auto-flag.
//
// Pure: no storage, no window, no fetch. The same rules run in the browser, in
// a route and in tests.
// ---------------------------------------------------------------------------

import type { Change, Media, ProfileNode, ProfilesData } from "@/lib/profiles/types";
import { eligibleMedia, isIdentity } from "./registry";

/** How many candidates one screening round reads. Vision calls cost money. */
export const SCREEN_BATCH = 12;

/** What a vision read can conclude about a picture. */
export type FaceRead = "face" | "group" | "notface" | "unknown";

/** A read the owner should act on, with the reason shown on the confirm card. */
export interface Screened {
  mediaId: string;
  read: FaceRead;
  why: string;
}

/**
 * Is this photo waiting to be offered to recognition? Eligible, not already a
 * reference, and not one the owner has turned down.
 */
export function isCandidate(m: Media): boolean {
  return eligibleMedia(m) && m.ref !== true && m.faceAsk?.state !== "declined";
}

/** The photos in one profile waiting on an answer, profile order (newest first). */
export function candidates(n: ProfileNode): Media[] {
  return n.kind === "person" ? n.media.filter(isCandidate) : [];
}

/** Candidates that have never been read by vision — the next screening round. */
export function unread(n: ProfileNode): Media[] {
  return candidates(n).filter((m) => !m.faceAsk?.read).slice(0, SCREEN_BATCH);
}

/**
 * Which candidates should arrive pre-ticked. A clear single face: yes. A group
 * shot, a logo or a document: no, but still listed with its reason, because a
 * wrong read the owner can see and overrule is better than a silent drop.
 * Never read yet: yes — the owner is looking straight at the picture.
 */
export function suggested(m: Media): boolean {
  const read = m.faceAsk?.read;
  return read === "face" || read === "unknown" || !read;
}

export interface PendingPerson {
  id: string;
  name: string;
  /** Everything waiting on an answer. */
  media: Media[];
  /** Of those, the ones that arrive ticked. */
  suggested: string[];
  /** Face recognition is already switched on for them. */
  consent: boolean;
  /** Photos already working as references. */
  refCount: number;
}

/** Everyone with photos waiting on an answer, the fullest queue first. */
export function pending(data: ProfilesData | null): PendingPerson[] {
  if (!data?.nodes) return [];
  const out: PendingPerson[] = [];
  for (const n of Object.values(data.nodes)) {
    if (!isIdentity(n)) continue;
    const media = candidates(n);
    if (!media.length) continue;
    out.push({
      id: n.id,
      name: n.name,
      media,
      suggested: media.filter(suggested).map((m) => m.id),
      consent: Boolean(n.faceConsent?.granted),
      refCount: n.media.filter((m) => m.ref && eligibleMedia(m)).length,
    });
  }
  return out.sort((a, b) => b.media.length - a.media.length || a.name.localeCompare(b.name));
}

/** How many photos across every profile are waiting on an answer. */
export function pendingCount(data: ProfilesData | null): number {
  return pending(data).reduce((n, p) => n + p.media.length, 0);
}

/** Write what vision made of each picture onto the picture. */
export function screenChanges(nodeId: string, reads: Screened[], at = new Date().toISOString()): Change[] {
  return reads
    .filter((r) => r.mediaId && r.read)
    .map((r) => ({
      op: "patch_media" as const,
      node: nodeId,
      media: r.mediaId,
      patch: { faceAsk: { state: "pending" as const, read: r.read, why: r.why.slice(0, 160), at } },
    }));
}

/**
 * The owner's answer. Accepted photos become references and, when this is the
 * first yes for that person, switch their face recognition on — otherwise a
 * confirmed photo would still sit unused behind a second switch, which is the
 * trap this whole feature exists to remove. Declined photos are remembered so
 * they are never offered again.
 */
export function confirmChanges(
  n: ProfileNode,
  accept: string[],
  decline: string[],
  at = new Date().toISOString(),
): Change[] {
  const ok = new Set(accept);
  const no = new Set(decline.filter((id) => !ok.has(id)));
  const byId = new Map(n.media.map((m) => [m.id, m]));
  const changes: Change[] = [];
  for (const id of ok) {
    if (!isCandidate(byId.get(id) ?? ({} as Media))) continue;
    changes.push({ op: "patch_media", node: n.id, media: id, patch: { ref: true, faceAsk: undefined } });
  }
  for (const id of no) {
    if (!isCandidate(byId.get(id) ?? ({} as Media))) continue;
    const prev = byId.get(id)?.faceAsk;
    changes.push({
      op: "patch_media",
      node: n.id,
      media: id,
      patch: { faceAsk: { state: "declined", read: prev?.read, why: prev?.why, at } },
    });
  }
  // Consent last, so the log reads "4 photos, then recognition on".
  if (ok.size && !n.faceConsent?.granted) changes.push({ op: "patch_node", node: n.id, patch: { faceConsent: { granted: true, at, by: "owner" } } });
  return changes;
}

/** The line under the confirm card: what saying yes will actually do. */
export function confirmSummary(p: PendingPerson, accept: string[]): string {
  const n = accept.length;
  if (!n) return `Nothing selected — ${p.name} stays as they are.`;
  const photos = `${n} photo${n === 1 ? "" : "s"}`;
  if (!p.consent) return `${photos} become ${p.name}'s face references and face recognition switches on for them. Camera Autopilot starts looking for them in new pictures.`;
  if (!p.refCount) return `${photos} become ${p.name}'s face references. Camera Autopilot starts looking for them in new pictures.`;
  return `${photos} ${n === 1 ? "joins" : "join"} ${p.name}'s ${p.refCount} existing reference${p.refCount === 1 ? "" : "s"}. Camera Autopilot uses the clearest six.`;
}
