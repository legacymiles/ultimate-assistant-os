// ---------------------------------------------------------------------------
// Music Video Studio — a music-video cutting room.
//
// Three lanes, and only three:
//
//   Video prompts  The film. An ordered run of prompt blocks laid end to end
//                  from the top of the song. THIS IS THE ONLY PLACE A PROMPT
//                  LIVES — the prompt, the camera deck, the reference images.
//   Song           The waveform, and the clock everything is measured on.
//   Lip sync       Plain ranges on the song. They carry no prompt and no look;
//                  they only say "sing here". A video block that overlaps one
//                  is lip-synced to that slice of the audio. Everything else
//                  plays under the music.
// ---------------------------------------------------------------------------

import type { StoryState } from "./treatment/story";
import type { Setting } from "./treatment/watch";
import type { CinemaSelection } from "@/lib/studio/cinema";
import type { RenderingStyleId } from "./taxonomy";
import type { DirectionBlock, Performer } from "./direction/vfxBlocks";

export type AspectRatio = "16:9" | "9:16" | "1:1";

export type BlockStatus = "idle" | "generating" | "done" | "error";

/** How a clip was produced. "seedance" = real model; "placeholder" = no key. */
export type GenEngine = "seedance" | "placeholder";

export interface MediaRef {
  id: string;
  name: string;
  kind: "image" | "video";
  /** MIME type. */
  type: string;
  /** Object/data URL — session-only, never persisted. */
  url?: string;
}

/** One block on the Video prompts lane. Everything a shot is lives here. */
export interface VideoPrompt {
  id: string;
  /** Free text. Camera moves live in here as "#dolly-in" tokens. */
  prompt: string;
  /** This block's overrides on the reel deck. rail id → option id. */
  cinema: CinemaSelection;
  /**
   * This moment's own film setup. Unset = inherited from the reel, which is
   * what makes a prompt an ENHANCEMENT of the film rather than a new film.
   */
  look?: RenderingStyleId;
  cut?: string;
  /** The first image is the block's own artwork until a clip is rendered. */
  refs: MediaRef[];
  durationSec: number;
  /**
   * One of the owner's own videos for this shot. Set, the shot is edited from
   * that footage (from `fromSec` in it) and nothing is generated for it.
   */
  clip?: { clipId: string; fromSec: number } | null;
  /**
   * Effects put on this shot by hand (vfx/techniques.ts ids). Unset = the VFX
   * editing style decides; an empty list = keep this shot clean.
   */
  vfx?: string[];
  // ----- render result (session-only) -----
  status: BlockStatus;
  videoUrl?: string;
  posterHue?: number;
  engine?: GenEngine;
  error?: string;
}

/** One range on the Lip sync lane. No prompt — it is a decision about audio. */
export interface LipRange {
  id: string;
  startSec: number;
  durationSec: number;
  /** Who performs here (Reel.performers). Unset = the reel's first performer, or a generated singer. */
  performerId?: string | null;
  /** False = kept on the timeline but switched off. */
  enabled?: boolean;
}

/**
 * A video the owner added, copied to their PC (studio bridge POST /clip). The
 * file stays on the PC; the reel keeps its id, name, length and a small frame.
 */
export interface UserClip {
  /** The PC's clip id ("c…"). */
  id: string;
  name: string;
  durationSec: number;
  width: number;
  height: number;
  /** A small JPEG of one frame (data URL, ≤ 160 px wide) for the tray. */
  thumb?: string;
  /** How busy it is, 0–1 per half second, measured on the PC. Busy footage goes on the drops. */
  motion?: number[];
  /** What is in it, in words, read once from three small frames (treatment/watch.ts). */
  about?: string;
  setting?: Setting;
  /** Somebody sings or plays to camera in it. */
  performs?: boolean;
  /** It already has a visual effect in it, so the edit adds no big one on top. */
  busy?: boolean;
}

/** One finished generated piece of the timeline, kept on the PC (bridge clip id). */
export interface SegmentRender {
  /** vfxBlocks Segment.key — when it changes, the piece is out of date. */
  key: string;
  clipId: string;
  fromSec: number;
  toSec: number;
  durationSec: number;
  at: string;
}

export interface Song {
  name: string;
  type: string;
  /** Object URL — session-only. */
  url?: string;
  durationSec: number;
  /** Normalised 0–1 peaks for the waveform. Session-only, recomputed on load. */
  peaks?: number[];
}

export interface Reel {
  id: string;
  name: string;
  /** The whole film in a sentence. Every block inherits it. */
  direction: string;
  /** The reel-level camera deck. A block's own `cinema` overrides a rail. */
  cinema: CinemaSelection;
  /**
   * Film setup — what the picture is, and how it is cut. Every prompt on the
   * timeline inherits both; a prompt that sets its own wins for that moment.
   * Unset means the director chooses, exactly as on the Create screen.
   */
  look?: RenderingStyleId;
  cut?: string;
  aspectRatio: AspectRatio;
  song: Song | null;
  prompts: VideoPrompt[];
  lipsync: LipRange[];
  /** VFX Direction Blocks: the owner directing a stretch of the song (vfxBlocks.ts). */
  directions?: DirectionBlock[];
  /** Who can sing: performance videos and pictures, assigned on Lip Sync Blocks. */
  performers?: Performer[];
  /** The owner's own videos, on their PC — edited into the film. */
  clips?: UserClip[];
  /** Pieces already generated, by segment key — regenerate one without losing the rest. */
  renders?: SegmentRender[];
  /** The story as it was told and changed (treatment/story.ts), and what the timeline was laid from. */
  story?: StoryState;
  laid?: string;
  /** The last finished cut of the whole timeline (bridge edit id), to preview again. */
  lastEdit?: { id: string; at: string } | null;
  created_at: string;
  updated_at: string;
}

/** A video block once its place in the run has been measured. */
export interface PlacedPrompt {
  block: VideoPrompt;
  index: number;
  startSec: number;
  durationSec: number;
  /** Seconds of this block covered by a lip-sync range. */
  lipSec: number;
  /** True when the block sings rather than plays under the music. */
  lipSynced: boolean;
}

export interface Interval {
  startSec: number;
  durationSec: number;
}

/** Response shape from POST /api/seedance (stage "generate"). */
export interface GenerateResult {
  status: "done" | "error";
  engine: GenEngine;
  videoUrl?: string;
  posterHue?: number;
  error?: string;
}
