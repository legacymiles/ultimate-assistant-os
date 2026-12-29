// ---------------------------------------------------------------------------
// What is in the person's own videos, in words.
//
// The PC already measures each clip (vfx/look.ts: people, camera, light), but a
// number cannot say "a couple in a car at night". A story cut from somebody's
// footage needs that sentence, and the effects need the PLACE: nothing burns
// under water, and nobody sets off fireworks inside a car.
//
// Three small frames per clip are read once and the answer stays with the clip.
// ---------------------------------------------------------------------------

export type Setting = "underwater" | "vehicle" | "indoors" | "outdoors" | "stage" | "studio" | "sky" | "unknown";
export const SETTINGS: Setting[] = ["underwater", "vehicle", "indoors", "outdoors", "stage", "studio", "sky", "unknown"];

export interface ClipWords {
  id: string;
  /** Who, doing what, where. One sentence. */
  about: string;
  setting: Setting;
  /** Somebody singing or performing to camera. */
  performs: boolean;
  feeling: string;
  /** The clip already has a spectacle of its own in it (fire, lightning, creatures, things flying). It needs no more. */
  busy?: boolean;
}

/** Clips read in one question. More than this and the answers start to blur together. */
export const WATCH_BATCH = 5;

export function watchMessages(strips: { id: string; image: string }[]) {
  return [
    { role: "system", content: "You reply with JSON only, no prose, no code fence." },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `Each picture is one video clip: its beginning, middle and end, left to right. A film editor will cut a story from your notes and cannot see the clips, so say only what is really there.
There are ${strips.length} clips, in this order: ${strips.map((_, i) => `clip ${i + 1}`).join(", ")}.
For each: "about" = who (age, build, hair, clothes, so the same person can be recognised in another clip), what they do from beginning to end, and where, in one sentence under 40 words; "setting" = one of ${SETTINGS.join("|")}; "performs" = true only if somebody is clearly singing, rapping or playing to camera; "busy" = true if the picture already contains a visual effect or spectacle (fire, lightning, magic, glowing or flying things, impossible events); "feeling" = two words.
Reply {"clips":[{"n":1,"about":"","setting":"","performs":false,"busy":false,"feeling":""}]}`,
        },
        ...strips.map((s) => ({ type: "image_url", image_url: { url: s.image } })),
      ],
    },
  ];
}

export function cleanWatch(raw: unknown, ids: string[]): ClipWords[] {
  const list = (raw as { clips?: unknown } | null)?.clips;
  if (!Array.isArray(list)) return [];
  const out = new Map<string, ClipWords>();
  for (const r of list as Record<string, unknown>[]) {
    const id = ids[Number(r?.n) - 1];
    const about = typeof r?.about === "string" ? r.about.replace(/\s+/g, " ").trim().slice(0, 320) : "";
    if (!id || about.length < 8 || out.has(id)) continue;
    out.set(id, {
      id, about, setting: SETTINGS.includes(r.setting as Setting) ? (r.setting as Setting) : "unknown", performs: r.performs === true, busy: r.busy === true,
      feeling: typeof r.feeling === "string" ? r.feeling.trim().slice(0, 40) : "",
    });
  }
  return [...out.values()];
}
