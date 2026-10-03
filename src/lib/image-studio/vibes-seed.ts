// ---------------------------------------------------------------------------
// Image Studio — the five hand-written agents, as rows of the vibe registry.
//
// This is what makes one registry possible rather than two. The agents keep
// every word of their briefs; all they gain is a place on the ladder, so the
// matcher can answer "this is basically your Nostalgia agent" through exactly
// the same code path it uses for a vibe someone named last week.
//
// It is also the keyless library: with no Supabase configured, this is what
// the Vibe Library shows and what the matcher matches against.
// ---------------------------------------------------------------------------

import { AGENTS } from "./agents";
import type { Vibe } from "./vibes";

/**
 * Where each built-in sits on the ladder.
 *
 * Hand-written rather than derived from the pitch: the pitch is marketing copy
 * aimed at the owner, and the rungs are what a vision model is asked to
 * compare an image against. Each `vibe` is a sentence for the same reason the
 * validator insists on one.
 */
const RUNGS: Record<string, { family: string; style: string; vibe: string }> = {
  nostalgia: {
    family: "photography",
    style: "vintage consumer film",
    vibe: "an amateur snapshot on period consumer film, grain and colour shift intact, nothing modern in frame",
  },
  glamour: {
    family: "photography",
    style: "editorial portrait",
    vibe: "sultry magazine-grade portrait lighting with deliberate shadow and styled wardrobe, suggestive but never explicit",
  },
  "family-portrait": {
    family: "photography",
    style: "formal group portrait",
    vibe: "everyone arranged and lit for the photograph you would actually frame and hang",
  },
  "cartoon-real": {
    family: "photography",
    style: "photoreal character translation",
    vibe: "a drawn character rendered as a real person photographed on location, keeping their silhouette and palette",
  },
  "gta-life": {
    family: "illustration",
    style: "satirical game-cover art",
    vibe: "an unhinged action set-piece in saturated satirical cover art with hard outlines and heavy contrast",
  },
};

export function seedVibes(): Vibe[] {
  return AGENTS.map((a) => {
    const rung = RUNGS[a.id] ?? {
      family: "photography",
      style: a.name.toLowerCase(),
      // Only reached if an agent is added without a rung. Still a sentence.
      vibe: `${a.pitch} rendered as its own distinct look`,
    };
    return {
      id: a.id,
      name: a.name,
      family: rung.family,
      style: rung.style,
      vibe: rung.vibe,
      brief: a.brief,
      styleBlock: a.styleBlock,
      aspect: a.aspect,
      model: a.model,
      hue: a.hue,
      icon: a.icon,
      kind: "builtin",
      uses: 0,
      datasetCount: 0,
      coverPath: null,
      createdBy: null,
      createdAt: 0,
    } satisfies Vibe;
  });
}
