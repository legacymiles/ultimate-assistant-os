// ---------------------------------------------------------------------------
// Create → Director.
//
// "Director mode →" used to be a bare link: the look, the cut, the idea and the
// whole planned board stayed on the Create screen, and the editor opened blank.
// You set everything twice.
//
// This is the thing that travels. It is a HANDOFF, not a sync:
//
//   * written when the owner leaves Create for the Director, read once on the
//     other side, then cleared. Nothing keeps the two screens in step
//     afterwards, because they are not two views of one thing — Create is where
//     a film is decided, the Director is where it is edited.
//   * it never silently replaces work. A Director with an untouched reel takes
//     it straight away; a Director with a reel in it is OFFERED the plan and
//     the owner says yes. `isUntouched` is what tells those two apart.
//   * the audio file does not travel — a File cannot be serialised, and an
//     object URL dies with the page that made it. The song's NAME and LENGTH
//     do, so the timeline is the right width and says which track it is, and
//     the Director asks for the file back in one press. Saying that plainly
//     beats a reel that looks loaded and cannot play.
//
// Everything here is pure except the three storage helpers at the bottom.
// ---------------------------------------------------------------------------

import { cutName, lookName } from "./filmSetup";
import type { DirectorPreset } from "./presets/types";
import { promptsFromScore } from "./reel";
import type { Score } from "./score";
import { RENDERING_STYLES, type RenderingStyleId } from "./taxonomy";
import { laidFrom, pacingOf, type StoryState } from "./treatment/story";
import type { AspectRatio, Reel, UserClip } from "./types";

/** Device-local and one-shot, so it is plain localStorage, never synced. */
export const HANDOFF_KEY = "mv-handoff:v1";

/**
 * How long a handoff is worth offering.
 *
 * A link clicked a week ago is not a plan the owner is holding in their head
 * any more; offering it then is a surprise, not a convenience.
 */
export const FRESH_HOURS = 24;

export interface HandoffSong {
  name: string;
  durationSec: number;
}

export interface CreateHandoff {
  /** When Create wrote it, ISO. Read back by `isFresh`. */
  at: string;
  /** The whole film in a sentence — the reel-wide direction. */
  idea: string;
  aspect: AspectRatio;
  /** Unset means the director chooses, exactly as "auto" does on Create. */
  look?: RenderingStyleId;
  /** A preset id, or a mix id (`mix:a+b@62`). One field either way. */
  cut?: string;
  /** Name and length only. The file itself is asked for again. */
  song?: HandoffSong;
  /** The planned board, when Create got as far as one. */
  score?: Score;
  /** Their own videos (they live on the PC, so only the list travels) and the story as it was agreed. */
  clips?: UserClip[];
  story?: StoryState;
}

const isLook = (v: unknown): v is RenderingStyleId =>
  typeof v === "string" && RENDERING_STYLES.some((s) => s.id === v);

export interface HandoffInput {
  /** Create's `saved.presetId` — a style id or a mix id. */
  presetId?: string;
  /** Create's `saved.look`, where "auto" means the director chooses. */
  look?: RenderingStyleId | "auto";
  aspect?: AspectRatio;
  idea?: string;
  song?: HandoffSong;
  score?: Score;
  clips?: UserClip[];
  story?: StoryState;
  now?: Date;
}

/**
 * What Create knows, in the shape the Director reads.
 *
 * "auto" and empty strings become absent rather than travelling as a value:
 * the Director's rails already mean "unset = the director chooses", and a
 * literal "auto" stored in `reel.look` would be a look id that does not exist.
 */
export function buildHandoff(input: HandoffInput): CreateHandoff {
  const out: CreateHandoff = {
    at: (input.now ?? new Date()).toISOString(),
    idea: (input.idea ?? "").trim(),
    aspect: input.aspect ?? "16:9",
  };
  if (input.look && input.look !== "auto" && isLook(input.look)) out.look = input.look;
  if (input.presetId) out.cut = input.presetId;
  if (input.song?.name) {
    out.song = { name: input.song.name, durationSec: Math.max(0, input.song.durationSec) };
  }
  if (input.clips?.length) out.clips = input.clips;
  if (input.story) out.story = input.story;
  // With their own videos the shots are cut from the story once it is accepted; a board for filming would only be in the way.
  if (input.score && input.score.shots.length && !input.clips?.length) out.score = input.score;
  return out;
}

/** Does this handoff say anything at all? An empty one is never offered. */
export function isEmpty(h: CreateHandoff): boolean {
  return !h.idea && !h.look && !h.cut && !h.song && !h.score && !h.story && !h.clips?.length;
}

export function isFresh(h: CreateHandoff, now = new Date()): boolean {
  const at = Date.parse(h.at);
  if (!Number.isFinite(at)) return false;
  const hours = (now.getTime() - at) / 3_600_000;
  return hours >= 0 && hours <= FRESH_HOURS;
}

/**
 * The one line the offer shows: what will arrive, in names, not ids.
 *
 * Shot count first when there is a board, because that is the part the owner
 * would hate to lose; the rails after it.
 */
export function handoffSummary(h: CreateHandoff, presets: DirectorPreset[]): string {
  const parts: string[] = [];
  if (h.story) parts.push(`your story "${h.story.card.title}"`);
  if (h.clips?.length) parts.push(`${h.clips.length} video${h.clips.length === 1 ? "" : "s"}`);
  if (h.score) parts.push(`${h.score.shots.length} shot${h.score.shots.length === 1 ? "" : "s"}`);
  const look = lookName(h.look);
  if (look) parts.push(look);
  const cut = cutName(h.cut, presets);
  if (cut) parts.push(cut);
  if (h.song) parts.push(h.song.name);
  return parts.length ? parts.join(" · ") : "the idea you wrote";
}

/**
 * Is there nothing in this reel worth protecting?
 *
 * Deliberately generous about what counts as work: a written word, a reference
 * image, one camera rail, a song, a lip-sync range or a second shot all make a
 * reel the owner's. Only the state a blank Director opens in is "untouched".
 */
export function isUntouched(reel: Reel): boolean {
  if (reel.direction.trim()) return false;
  if (reel.song) return false;
  if (reel.lipsync.length) return false;
  if (reel.look || reel.cut || reel.story) return false;
  if (Object.keys(reel.cinema).length) return false;
  if (reel.prompts.length > 1) return false;
  const only = reel.prompts[0];
  if (!only) return true;
  return !only.prompt.trim() && !only.refs.length && !Object.keys(only.cinema).length;
}

/**
 * The handoff, laid onto a reel.
 *
 * A field Create did not answer leaves the reel's own alone, so bringing a
 * plan in can only add. The board, when there is one, replaces the shots —
 * that IS the plan arriving, and `isUntouched` is what stops it landing on top
 * of something.
 */
export function applyHandoff(reel: Reel, h: CreateHandoff): Reel {
  const next: Reel = { ...reel, aspectRatio: h.aspect ?? reel.aspectRatio };
  if (h.idea) next.direction = h.idea;
  if (h.look) next.look = h.look;
  if (h.cut) next.cut = h.cut;
  if (h.song) {
    // No url and no peaks: the Director shows the track's name and length and
    // asks for the file, rather than pretending it can play.
    next.song = { name: h.song.name, type: "", durationSec: h.song.durationSec };
  }
  if (h.score) {
    if (h.score.name) next.name = h.score.name;
    if (h.score.logline) next.direction = h.score.logline;
    next.aspectRatio = h.score.aspectRatio;
    next.prompts = promptsFromScore(h.score);
    next.lipsync = h.score.lipsync.map((l) => ({ ...l }));
  }
  if (h.clips?.length) next.clips = [...(reel.clips ?? []).filter((c) => !h.clips!.some((x) => x.id === c.id)), ...h.clips];
  if (h.story) {
    next.story = h.story;
    if (h.score) {
      next.directions = pacingOf(h.story.card.chapters);
      next.laid = laidFrom(h.story);
    } else next.laid = undefined;
  }
  next.updated_at = new Date().toISOString();
  return next;
}

// ---------------------------------------------------------------------------
// Storage. Thin on purpose — the decisions are all above.
// ---------------------------------------------------------------------------

export function writeHandoff(h: CreateHandoff): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HANDOFF_KEY, JSON.stringify(h));
  } catch {
    // A full or blocked store costs the handoff, never the navigation.
  }
}

export function readHandoff(): CreateHandoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    const h = JSON.parse(raw) as CreateHandoff;
    if (!h || typeof h.at !== "string") return null;
    return h;
  } catch {
    return null;
  }
}

export function clearHandoff(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(HANDOFF_KEY);
  } catch {
    // Nothing to do: a handoff that cannot be cleared is still only offered
    // while it is fresh.
  }
}

// ---------------------------------------------------------------------------

/** "a", "a and b", "a, b and c" — a list a person reads, not a join. */
function joinWords(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * What saying yes would cost, in plain words.
 *
 * Only what would actually CHANGE: a rail the handoff agrees with is not a
 * change, so the line shortens as the two sides converge. The shots come
 * first because they are the part that is lost rather than moved, and the
 * count is in it — "all 7 shots" is a different decision from "the one shot".
 *
 * An offer with nothing to cost still says so, because a bar that warns about
 * nothing teaches the owner to stop reading the bar.
 */
export function handoffWarning(h: CreateHandoff, reel: Reel): string {
  const changes: string[] = [];

  if (h.score) {
    const n = reel.prompts.length;
    const shots = n === 1 ? "the one shot" : `all ${n} shots`;
    changes.push(
      reel.lipsync.length
        ? `replace ${shots} on this timeline and the lip sync on them`
        : `replace ${shots} on this timeline`,
    );
  }

  const rails: string[] = [];
  if (h.look && h.look !== reel.look) rails.push("the art style");
  if (h.cut && h.cut !== reel.cut) rails.push("the VFX editing style");
  if (rails.length) changes.push(`change ${joinWords(rails)}`);

  if (h.song && h.song.name !== reel.song?.name) changes.push("swap the track");

  const direction = h.score?.logline || h.idea;
  if (direction && direction !== reel.direction) changes.push("rewrite the one-line direction");

  const aspect = h.score?.aspectRatio ?? h.aspect;
  if (aspect && aspect !== reel.aspectRatio) changes.push(`switch the shape to ${aspect}`);

  if (!changes.length) return "Nothing here would change — this reel already matches it.";
  return `It would ${joinWords(changes)}.`;
}
