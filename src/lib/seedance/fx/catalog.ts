// ---------------------------------------------------------------------------
// The production toolkit — every editing, VFX and finishing technique the
// studio knows, filed under exactly one of the ten categories.
//
// Each technique declares HOW it is realised, because the old effects list
// (src/lib/studio/effects.ts) promised "Finish" entries that were only words in
// a prompt, and a promise the pipeline cannot keep is worse than no entry:
//
//   post      applied for real, after generation, by the bridge's edit renderer
//             (tools/studio-bridge/edit.mjs, ffmpeg). Every post id MUST be
//             implemented there — edit.test.mjs fails otherwise.
//   shoot     written into the generation prompt. The model is asked to film it;
//             it may or may not deliver, and the UI says so.
//   plan      an editing DECISION, not a filter: realised by how shots are
//             planned and cut (a match cut is two compositions and a hard cut).
//   planned   known, wanted, not built yet. Listed so the library is honest
//             about its edges; the director never selects one.
//
// `flash` is how many photosensitive flashes ONE use of the technique adds.
// The edit is capped at 3 flashes in any one second (WCAG 2.3.1 / the Harding
// test threshold) at plan time by qc.ts and again in the renderer.
// `obscures` (0–1) is how much it hides the performer at full intensity; QC
// refuses heavy ones on a singing shot.
// ---------------------------------------------------------------------------

import type { TechniqueCategory } from "../taxonomy";

export type Realisation = "post" | "shoot" | "plan" | "planned";

export interface Technique {
  id: string;
  name: string;
  category: TechniqueCategory;
  realisation: Realisation;
  /** One line: what it is and when a pro reaches for it. */
  note: string;
  /** Flashes per use. 0 for anything that does not blow out or invert the frame. */
  flash: number;
  /** How much of the performer it hides at full intensity, 0–1. */
  obscures: number;
  /** For `shoot`: the physical direction added to the generation prompt. */
  prompt?: string;
  /** Transitions: the length a pro would use, in seconds. */
  defaultSec?: number;
}

const T = (
  id: string,
  name: string,
  category: TechniqueCategory,
  realisation: Realisation,
  note: string,
  extra: Partial<Pick<Technique, "flash" | "obscures" | "prompt" | "defaultSec">> = {},
): Technique => ({ id, name, category, realisation, note, flash: extra.flash ?? 0, obscures: extra.obscures ?? 0, ...extra });

export const TECHNIQUES: Technique[] = [
  // ----- editing --------------------------------------------------------------
  T("hard-cut", "Hard cut", "editing", "post", "The default. Most cuts in a great video are clean."),
  T("jump-cut", "Jump cut", "editing", "post", "Two slices of the same take with time removed between them — restless energy."),
  T("hold", "Long hold", "editing", "post", "One uninterrupted shot across a phrase. Lets an image breathe."),
  T("cross-cut", "Cross-cut", "editing", "post", "Alternate two lines of action to build tension or contrast."),
  T("flash-cut", "Flash cut", "editing", "post", "A 2–6 frame insert from another shot. A visual accent, not a flash of light."),
  T("match-cut", "Match cut", "editing", "plan", "Two shots whose shapes or motion line up across a hard cut. Planned in both prompts."),
  T("cutaway", "Cutaway", "editing", "plan", "Leave the performance for a detail that comments on it, then return."),

  // ----- sync -----------------------------------------------------------------
  T("phrase-sync", "Phrase sync", "sync", "plan", "Big changes land on 4/8-bar phrase lines."),
  T("section-sync", "Section sync", "sync", "plan", "New look, place or composition when the arrangement changes."),
  T("accent-sync", "Accent sync", "sync", "plan", "Selected kicks, snares and vocal hits trigger a cut or an effect — selectively."),
  T("drop-sync", "Drop sync", "sync", "plan", "The drop gets the boldest move in the video."),
  T("beat-sync", "Beat sync", "sync", "plan", "Cutting on individual beats. Used for short bursts only."),

  // ----- transitions ----------------------------------------------------------
  T("dissolve", "Dissolve", "transition", "post", "Soft, time-passing join. Bridges and outros.", { defaultSec: 0.8 }),
  T("dip-black", "Dip to black", "transition", "post", "A breath between sections.", { defaultSec: 0.6 }),
  T("flash-white", "Flash transition", "transition", "post", "Blow out to white and back. One flash.", { flash: 1, defaultSec: 0.25 }),
  T("whip-pan", "Whip pan", "transition", "post", "Horizontal motion-blur snap into the next shot.", { defaultSec: 0.3 }),
  T("swish-pan", "Swish pan", "transition", "post", "Faster, tighter whip — push the next shot in sideways.", { defaultSec: 0.2 }),
  T("zoom-in", "Zoom transition", "transition", "post", "Punch through the centre of frame into the next shot.", { defaultSec: 0.35 }),
  T("push", "Push", "transition", "post", "The next shot shoves the last one off frame.", { defaultSec: 0.35 }),
  T("squeeze", "Squeeze", "transition", "post", "Frame collapses to a line and opens as the next shot.", { defaultSec: 0.3 }),
  T("glitch-cut", "Glitch transition", "transition", "post", "Pixel break-up and RGB tear across the join.", { defaultSec: 0.25 }),
  T("iris", "Shape iris", "transition", "post", "A circle opens the next shot — shape-based, masked.", { defaultSec: 0.5 }),
  T("radial-wipe", "Radial wipe", "transition", "post", "Clock-hand masked wipe.", { defaultSec: 0.5 }),
  T("split-reveal", "Split reveal", "transition", "post", "The frame splits down the middle to reveal the next.", { defaultSec: 0.4 }),
  T("slice", "Slice", "transition", "post", "Horizontal slats carry the next shot in.", { defaultSec: 0.4 }),
  T("morph-dissolve", "Morph dissolve", "transition", "post", "Luminance-distance blend — shapes melt into each other.", { defaultSec: 0.7 }),
  T("light-leak-in", "Light-leak transition", "transition", "post", "Warm leak blooms over the cut.", { defaultSec: 0.6 }),
  T("film-burn", "Film burn", "transition", "post", "Orange burn flares across the join.", { flash: 1, defaultSec: 0.5 }),
  T("blur-through", "Blur transition", "transition", "post", "Defocus out, refocus into the next shot.", { defaultSec: 0.5 }),
  T("object-wipe", "Object wipe", "transition", "shoot", "Something crosses the lens and becomes the cut.", {
    prompt: "the shot ends as a dark foreground object passes close across the lens and fills the frame",
  }),
  T("camera-move-through", "Camera-move transition", "transition", "shoot", "The camera travels through a surface into the next place.", {
    prompt: "the camera pushes forward through a doorway or surface until it fills the frame",
  }),
  T("environment-transform", "Environmental transition", "transition", "shoot", "The world itself changes around the subject.", {
    prompt: "the environment transforms around the subject in one continuous take — walls, light and weather change while the subject stays",
  }),
  T("true-morph", "Morph", "transition", "planned", "Frame-accurate shape morph between two subjects. Needs a flow/morph model."),

  // ----- overlays & compositing -----------------------------------------------
  T("film-grain", "Film grain", "overlay", "post", "Moving grain. Makes generated footage feel shot."),
  T("light-leak", "Light leak", "overlay", "post", "Drifting warm leak, screen-blended.", { obscures: 0.15 }),
  T("scanlines", "Analog scanlines", "overlay", "post", "Thin interlace lines over the picture.", { obscures: 0.1 }),
  T("vignette", "Vignette", "overlay", "post", "Darkened corners pull the eye to the subject."),
  T("letterbox", "Letterbox 2.39", "overlay", "post", "Cinema bars. A statement that this is a film."),
  T("fade-in", "Fade up from black", "overlay", "post", "The film opens out of black. The energy pass puts it on the first beats."),
  T("fade-out", "Fade to black", "overlay", "post", "The picture goes to black on the last note."),
  T("double-exposure", "Double exposure", "overlay", "post", "A second shot screen-blended through the first.", { obscures: 0.45 }),
  T("split-screen", "Split screen", "overlay", "post", "Two shots side by side (or stacked on vertical).", { obscures: 0.3 }),
  T("triptych", "Triptych", "overlay", "post", "Three panels of one moment or three moments.", { obscures: 0.4 }),
  T("smoke", "Smoke / haze", "overlay", "shoot", "Atmosphere in the air.", { prompt: "slow drifting haze in the air catching the light" }),
  T("particles", "Particles", "overlay", "shoot", "Dust, embers or sparks drifting at several depths.", {
    prompt: "fine particles drifting through the air at several depths, some passing close to the lens out of focus",
  }),
  T("bokeh", "Bokeh", "overlay", "shoot", "Out-of-focus points of light behind the subject.", { prompt: "background lights rendered as large soft bokeh discs" }),
  T("dust-scratches", "Dust & scratches", "overlay", "planned", "Projected-print damage. Needs a texture plate library."),

  // ----- grade ----------------------------------------------------------------
  T("cinematic-contrast", "Cinematic contrast", "grade", "post", "Lifted blacks, rolled highlights, gentle S-curve."),
  T("film-emulation", "Film emulation", "grade", "post", "Print-film curve with warm mids and soft shoulder."),
  T("vintage", "Vintage film", "grade", "post", "Faded, warm, slightly green shadows."),
  T("analog-video", "Analog video", "grade", "post", "VHS chroma bleed, soft detail, shifted colour."),
  T("bleach-bypass", "Bleach bypass", "grade", "post", "Desaturated, high-contrast, silvery."),
  T("desaturated", "Desaturated", "grade", "post", "Muted colour, mood over spectacle."),
  T("high-saturation", "High saturation", "grade", "post", "Punchy colour that leaps off the screen."),
  T("neon", "Neon", "grade", "post", "Magenta/cyan push for night and club light."),
  T("warm", "Warm", "grade", "post", "Golden temperature shift."),
  T("cold", "Cold", "grade", "post", "Blue temperature shift."),
  T("teal-orange", "Teal & orange", "grade", "post", "Skin warm, shadows teal — the blockbuster split."),
  T("monochrome", "Monochrome", "grade", "post", "Black and white."),
  T("bw-contrast", "High-contrast B&W", "grade", "post", "Hard black and white, crushed shadows."),
  T("bloom", "Dreamy bloom", "grade", "post", "Highlights glow into their surroundings.", { obscures: 0.1 }),
  T("halation", "Halation", "grade", "post", "Red-orange glow around bright edges, like film."),

  // ----- camera & lens --------------------------------------------------------
  T("punch-in", "Punch-in zoom", "camera", "post", "A sudden digital push on an accent."),
  T("slow-push", "Slow push", "camera", "post", "A gradual creep in across the shot."),
  T("camera-shake", "Camera shake", "camera", "post", "Impact shake on a hit. Use sparingly.", { obscures: 0.1 }),
  T("handheld-drift", "Handheld drift", "camera", "post", "Low, breathing float on a locked-off shot."),
  T("fisheye", "Fisheye", "camera", "post", "Barrel distortion, wide and in-your-face.", { obscures: 0.1 }),
  T("lens-distortion", "Lens warp", "camera", "post", "Subtle barrel/pincushion breathing."),
  T("dutch-tilt", "Dutch tilt", "camera", "post", "Rolled horizon for unease."),
  T("wide-angle", "Wide-angle lens", "camera", "shoot", "Close and wide — the subject big, the world bending.", {
    prompt: "shot on an ultra-wide 14mm lens very close to the subject, perspective exaggerated",
  }),
  T("orbit", "Orbit", "camera", "shoot", "Camera circles the subject.", { prompt: "the camera orbits the subject in a smooth half circle" }),
  T("impossible-move", "Impossible camera move", "camera", "shoot", "A move no rig could make.", {
    prompt: "one continuous impossible camera move that passes through solid objects and changes scale",
  }),
  T("fpv-dive", "FPV drone dive", "camera", "shoot", "A racing drone dives, banks and threads through gaps in one continuous move.", {
    prompt: "an FPV racing-drone camera dives, banks and threads through tight gaps at speed in one continuous move",
  }),

  // ----- motion & time --------------------------------------------------------
  T("speed-ramp", "Speed ramp", "motion", "post", "Slow to fast (or back) inside one shot, landing on the beat."),
  T("slow-motion", "Slow motion", "motion", "post", "Half speed or slower. Emotion, weight, detail."),
  T("fast-motion", "Fast motion", "motion", "post", "Time compressed."),
  T("freeze-frame", "Freeze frame", "motion", "post", "Hold one frame on an accent."),
  T("reverse", "Reverse", "motion", "post", "Time runs backwards."),
  T("stutter", "Stutter", "motion", "post", "A slice repeats like a skipping record."),
  T("frame-skip", "Frame skipping", "motion", "post", "Drop frames for a choppy, staccato cadence."),
  T("motion-trail", "Motion trails", "motion", "post", "Moving things leave fading ghosts.", { obscures: 0.2 }),
  T("frame-blend", "Frame blending", "motion", "post", "Smears motion across neighbouring frames."),
  T("optical-flow-slowmo", "Optical-flow slow motion", "motion", "post", "Interpolated in-between frames — smooth slow motion. Slow to render."),

  // ----- VFX ------------------------------------------------------------------
  T("rgb-split", "RGB split", "vfx", "post", "Channels pulled apart — chromatic aberration.", { obscures: 0.15 }),
  T("glitch", "Glitch burst", "vfx", "post", "A short digital tear: RGB shift, blocks, noise.", { obscures: 0.35 }),
  T("pixelate", "Pixelate", "vfx", "post", "Blocky resolution drop.", { obscures: 0.5 }),
  T("kaleidoscope", "Kaleidoscope", "vfx", "post", "Four-way mirrored frame.", { obscures: 0.6 }),
  T("mirror", "Mirror", "vfx", "post", "Symmetric reflection down the centre.", { obscures: 0.3 }),
  T("feedback", "Feedback loop", "vfx", "post", "Video feedback trails that zoom into themselves.", { obscures: 0.35 }),
  T("strobe", "Strobe", "vfx", "post", "Brightness pulses. Capped hard by the flash budget.", { flash: 2, obscures: 0.2 }),
  T("flash-frame", "Flash frame", "vfx", "post", "A single bright frame on an accent.", { flash: 1 }),
  T("invert-flash", "Invert flash", "vfx", "post", "Two inverted frames on a hit.", { flash: 1, obscures: 0.2 }),
  T("light-burst", "Light burst", "vfx", "post", "A bloom of light swelling from the centre.", { flash: 1, obscures: 0.2 }),
  T("lens-flare", "Lens flare", "vfx", "shoot", "Light source flares across the glass.", { prompt: "a bright light source creates an anamorphic lens flare streaking across frame" }),
  T("volumetric-light", "Volumetric light", "vfx", "shoot", "Shafts of light through haze.", { prompt: "visible volumetric shafts of light cutting through haze" }),
  T("light-streaks", "Light streaks", "vfx", "shoot", "Long-exposure trails of light.", { prompt: "long-exposure light streaks trailing behind moving lights" }),
  T("liquid-distortion", "Liquid distortion", "vfx", "shoot", "The world ripples like water.", { prompt: "the scene ripples and warps like a reflection in disturbed water" }),
  T("scene-transformation", "Scene transformation", "vfx", "shoot", "The set changes into another place mid-shot.", {
    prompt: "the set transforms into a different place mid-shot while the camera keeps moving",
  }),
  // Added 2026-12-24 from the owner's references (the sports hype edit, the gym edit, the painted film).
  T("elemental-fx", "Elemental VFX", "vfx", "shoot", "Fire, water, ice or lightning forming around the subject's motion — the sports-edit power-up.", {
    prompt: "elemental visual effects — ribbons of fire, splashing water, shards of ice or crackling lightning — form around the subject and trace their movement",
    obscures: 0.2,
  }),
  T("glowing-eyes", "Glowing eyes", "vfx", "shoot", "The subject's eyes ignite with light — the moment the power arrives.", {
    prompt: "the subject's eyes glow with intense cyan light that leaves faint wisps as they move",
  }),
  T("color-pop", "Colour pop", "vfx", "shoot", "The world in black and white, only the subject in colour.", {
    prompt: "the whole world is black and white; only the subject stays in full warm colour",
  }),
  T("shatter", "Shatter", "vfx", "shoot", "The frame or the set breaks into flying glass shards on the hit.", {
    prompt: "on the impact the scene shatters into flying shards of glass in slow motion",
    obscures: 0.3,
  }),
  T("speed-lines", "Speed lines", "vfx", "shoot", "Anime speed lines and impact frames burst from the action.", {
    prompt: "anime speed lines and ink impact frames burst outward from the action",
  }),
  T("brushstroke-motion", "Living brushstrokes", "vfx", "shoot", "Every surface is thick paint that keeps moving — a painting that breathes.", {
    prompt: "every surface is built from thick swirling impasto brushstrokes that flow and curl like wind",
  }),
  T("thermal-vision", "Thermal vision", "vfx", "shoot", "Seen through a thermal camera — bodies white-hot in a cold world.", {
    prompt: "seen through a thermal imaging camera, heat-map palette of white, yellow, magenta and deep blue",
  }),
  T("pixel-sort", "Pixel sort", "vfx", "planned", "Bright pixels drag into streaks. Needs a custom pass."),
  T("displacement", "Image displacement", "vfx", "planned", "Picture pushed around by a texture map."),
  T("parallax", "Parallax / 2.5D", "vfx", "planned", "Depth-separated layers moving at different speeds. Needs depth maps."),
  T("depth-fx", "Depth-based effects", "vfx", "planned", "Fog, focus and grade driven by depth."),

  // ----- typography -----------------------------------------------------------
  T("lyric-line", "Lyric line", "typography", "post", "A key line fades in, holds, and leaves on time."),
  T("word-pop", "Word pop", "typography", "post", "Words appear one by one on their sung times."),
  T("title-card", "Title card", "typography", "post", "Artist / title punch at the open."),
  T("kinetic-slide", "Kinetic slide", "typography", "post", "A line slides across on the beat."),

  // ----- montage --------------------------------------------------------------
  T("rapid-montage", "Rapid montage", "montage", "post", "A burst of short slices on the beat — drops and peaks only."),
  T("rhythmic-montage", "Rhythmic montage", "montage", "post", "Cuts every 1–2 bars, building a pattern then breaking it."),
  T("motif-montage", "Motif montage", "montage", "plan", "Repeated visual motif across different places, cut together."),
];

const BY_ID = new Map(TECHNIQUES.map((t) => [t.id, t]));

export const technique = (id: string): Technique | undefined => BY_ID.get(id);

export const postTechniques = (): Technique[] => TECHNIQUES.filter((t) => t.realisation === "post");

export const byCategory = (c: TechniqueCategory): Technique[] => TECHNIQUES.filter((t) => t.category === c);

/** Flashes added by one use of a technique (0 for unknown ids). */
export const flashCost = (id: string): number => BY_ID.get(id)?.flash ?? 0;
