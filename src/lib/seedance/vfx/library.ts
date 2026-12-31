// ---------------------------------------------------------------------------
// THE STANDING VFX LIBRARY (the owner, 2026-12-31: "make sure to save this
// library and use these vfx as needed in all vfx editing styles in my site").
//
// Their list, kept whole: every transition and every compositing technique they
// named, each tied to what this studio really does about it.
//
//   built    a technique here does exactly this
//   nearest  not made as such; the technique named is the closest real thing
//   missing  nobody can do it here, and it says what would be needed
//
// Rule from the same text: "If the editing engine does not support an operation,
// do not pretend it has been performed." So nothing is marked built without an id
// the compositor can draw; library.test.ts checks every one. The 30 styles reach
// these through STYLE_JOINS (styles.ts) and their recipes.
// ---------------------------------------------------------------------------

export type LibraryState = "built" | "nearest" | "missing";
export interface LibraryEntry {
  name: string;
  state: LibraryState;
  /** Technique ids (techniques.ts), the best first. Empty only when missing. */
  use: string[];
  note?: string;
}

const b = (name: string, ...use: string[]): LibraryEntry => ({ name, state: "built", use });
const near = (name: string, use: string | string[], note: string): LibraryEntry => ({ name, state: "nearest", use: [use].flat(), note });
const no = (name: string, note: string): LibraryEntry => ({ name, state: "missing", use: [], note });

/** The owner's 66 transitions, in their order. The position in the list is their number. */
export const TRANSITIONS_66: LibraryEntry[] = [
  // 1–17 camera and motion
  b("Horizontal whip pan", "whip-carry"),
  b("Vertical whip pan", "whip-carry"),
  b("Diagonal whip pan", "whip-carry"),
  b("Whip zoom", "whip-zoom-collision"),
  b("Crash zoom", "crash-zoom"),
  near("Snap zoom", "crash-zoom", "The same move without its overshoot is not made on its own."),
  b("Directional motion blur", "whip-carry", "camera-matched-cut"),
  near("Speed ramp", ["reverse-snap", "camera-matched-cut"], "The cut can speed a clip up or down; one curve that runs across both shots is only made inside these two."),
  near("Motion smear", ["datamosh", "whip-carry"], "Smears come from the pan or from the next shot's movement, not from one body."),
  b("Spin or barrel roll", "roll-over"),
  b("Rotational camera", "mirror-turn", "roll-over"),
  b("Push-through", "fly-through", "frame-through"),
  near("Pull-through", ["portal-close"], "The camera goes in, never out through something."),
  b("Optical zoom-through", "whip-zoom-collision", "crash-zoom"),
  b("Focus pull", "focus-handoff"),
  b("Rack-focus blur", "focus-handoff"),
  b("Camera roll", "roll-over"),
  // 18–33 masks and mattes
  b("Iris reveal", "iris-portal"),
  b("Expanding portal", "iris-portal"),
  b("Closing portal", "portal-close"),
  near("Foreground object wipe", "body-wipe", "People are cut out by themselves; a pillar or a car has nobody to mark it."),
  b("Moving subject wipe", "body-wipe"),
  b("Roto silhouette wipe", "mask-transition", "figure-first"),
  b("Geometric shape wipe", "bevel-wipe", "facet-wipe"),
  b("Diagonal mask wipe", "bevel-wipe"),
  b("Animated polygon wipe", "facet-wipe"),
  b("Luma matte", "light-reveal"),
  b("Alpha matte", "figure-first", "mask-transition"),
  b("Gradient matte", "light-reveal"),
  b("Split-panel wipe", "split-open", "panel-shift"),
  b("Multi-panel collapse", "panel-shift", "collage-glitch"),
  b("Shutter blades", "shutter-blades"),
  b("Film strip", "film-strip"),
  // 34–52 space, matter and light
  b("3D tunnel fly-through", "reality-warp-tunnel"),
  b("Portal fly-through", "iris-portal"),
  near("Doorway or window", "frame-through", "The opening is drawn; a real door in the shot is not found by itself."),
  b("Mirror or reflection", "mirror-turn"),
  b("Glass shatter", "shatter-transition"),
  b("Liquid displacement", "liquid-lens-bridge"),
  near("Water ripple", "liquid-lens-bridge", "One wave crosses; rings from a drop are not made."),
  b("Smoke", "smoke-transition"),
  b("Ink dispersal", "ink-bloom"),
  b("Particle disintegration", "particle-transition"),
  b("Particle reconstruction", "particle-build"),
  near("Dust or debris", ["smoke-transition", "particle-transition"], "On purpose: loose rubble that comes from nowhere is on the never list."),
  b("Light sweep", "light-sweep"),
  b("Flash frame", "silhouette-flash", "light-burst"),
  b("Lens-flare wipe", "flare-wipe"),
  b("Film burn", "light-transition"),
  near("Foreground environmental occlusion", "body-wipe", "Only people can cross the lens."),
  b("Darkness to scene", "dark-rise"),
  b("Environmental transformation", "figure-match", "split-open"),
  // 53–66 digital, time and graphic
  b("Digital glitch", "collage-glitch", "time-rip-stutter"),
  b("Datamosh", "datamosh"),
  b("Pixel sort", "pixel-sort"),
  b("RGB separation", "prism-transition"),
  b("Chromatic displacement", "prism-transition"),
  b("Digital scanline", "scan-lock"),
  b("Image distortion", "melt-morph-transition", "liquid-lens-bridge"),
  b("Freeze frame", "freeze-lift"),
  b("Clone echo", "echo-handoff"),
  b("Match-cut collage", "collage-glitch", "figure-match"),
  b("Graphic match", "figure-match"),
  near("Typography wipe", ["wallbreak-type", "bevel-wipe"], "Big lettering can break in and leave, but a letter does not open onto the next shot in the studio yet."),
  b("Morph", "melt-morph-transition"),
  b("Reverse motion", "reverse-snap"),
];

/** Their technique library, by the headings they gave it. */
export const TECHNIQUE_LIBRARY: { group: string; items: LibraryEntry[] }[] = [
  { group: "Masking, layering and depth", items: [
    b("Foreground, middle and background separation", "depth-haze", "rack-focus"), b("Depth-map camera moves", "dolly-zoom"), near("2.5D parallax and camera projection", ["dolly-zoom", "fly-through"], "Two layers, the people and the room, not a rebuilt scene."),
    b("Rotoscoping and subject isolation", "colour-isolate"), b("Background replacement", "world-replacement"), b("Animated cut-outs", "cutout-collage", "freeze-lift"), b("Planar tracking", "wall-projection"), b("3D camera tracking", "grounded-object"), b("Subject tracking", "telemetry-hud"),
    b("Luma, alpha and gradient mattes", "light-reveal", "mask-transition"), b("Iris, portal and geometric masks", "iris-portal", "bevel-wipe"), near("Object removal", "object-removal", "The thing has to be marked by hand and the page has no way to mark it yet."), no("Set extension", "Needs an AI that paints new scenery."),
  ] },
  { group: "Dimensional", items: [
    b("3D objects in the room", "floating-objects", "chrome-orbit-rig"), b("Impossible places", "impossible-place", "gravity-room"), b("Giants and scale", "giant-over-city"), b("Tunnels", "reality-warp-tunnel"), b("3D and perspective type", "scene-locked-type", "wallbreak-type"), b("Clones and armies", "clone-composite", "army-of-one"),
    near("Bullet time", "time-freeze", "Time stops, but one camera filmed it, so it cannot travel round the person."), b("Thermal", "thermal-camera"), no("X-ray", "Needs a 3D body that follows the person."), b("Portals in the scene", "reality-tear"), b("Breaking walls", "environmental-destruction"),
  ] },
  { group: "Particles and matter", items: [
    b("Dust, embers and sparks", "weather-dust", "ember-pass", "spark-shower"), b("Smoke and fog", "smoke-pass", "fog-pass"), b("Fire and lightning", "fireline-orbit", "voltage-skin-wrap"), b("Lasers and light trails", "laser-grid", "neon-trails"), b("Shockwaves", "shockwave-ring"), b("Glass and concrete", "cryo-glass-break", "debris-burst"),
    b("Rain and snow", "weather-rain", "weather-snow"), b("Water", "suspended-water", "liquid-refraction"), b("Liquid metal", "liquid-chrome"), near("Heat haze", "liquid-refraction", "Bends the room like water, slower than hot air."),
  ] },
  { group: "Performer", items: [
    b("Pop-out", "out-of-frame"), b("Trails and echoes", "phantom-afterimage", "motion-echo"), b("Freeze-frame cut-out", "freeze-lift"), b("Body as liquid or light", "chrome-body", "silhouette-flash"), b("Light held in the hand", "hand-light"), b("Another film inside the outline", "double-exposure"), no("Digital doubles", "Would mean inventing a person's face or body, which this studio does not do."),
  ] },
  { group: "Light and lens", items: [
    b("Flares and streaks", "lens-sweep", "flare-wipe"), b("God rays", "light-shafts"), b("Moving light", "relight-sweep", "light-sweep"), b("Leaks and burns", "film-burn-wash", "light-transition"), b("Colour separation", "rgb-separation", "prism-dispersion"), b("Lens bend", "wide-lens"), b("Focus pulls", "rack-focus", "focus-handoff"), b("Exposure bloom", "light-burst"),
  ] },
  { group: "Graphics and typography", items: [
    b("Kinetic drawing and type", "kinetic-graffiti", "scene-locked-type"), b("HUD", "telemetry-hud"), b("REC and viewfinder", "camcorder-hud"), b("Surveillance", "night-surveillance"), b("Picture in picture", "window-cascade"), b("Split screen and panels", "panel-shift"), b("Collage", "cutout-collage", "collage-glitch"), b("Film strip", "film-strip"), b("Geometric overlays", "graphic-collision"),
  ] },
];

/** How an effect lives on screen, start to end. */
export const LIFECYCLE = ["anticipation", "entrance", "build", "impact", "resolution", "exit"] as const;

/** What the music asks for. The planner already obeys these (plan.ts TIER); an AI director is told them. */
export const TIMING: { heard: string; do: string }[] = [
  { heard: "a sharp hit", do: "one flash, one impact, or a match cut" },
  { heard: "a build", do: "rising movement or a mask that keeps opening, cuts getting shorter" },
  { heard: "a drop", do: "the place changes, through a portal, a burst or a ramp" },
  { heard: "a soft passage", do: "restraint: long shots, slow masks, focus and light" },
];

/** Every effect answers these before it is laid. */
export const INTEGRATION = ["Where does it come from?", "What is it attached to?", "What passes in front of it?", "What light and shadow does it share with the room?", "Is it blurred like everything else that moves?", "How does it arrive and how does it leave?", "Would removing it make the edit better?"];

export const NEVER = [
  "shaking on every beat", "flashing without a stop", "a transition on every cut", "the same zoom, ramp or transition again and again", "rocks, money, stars or explosions that nothing in the shot explains",
  "particles on every shot", "graphics that ignore depth", "objects with no shadow and no light on them", "a mask with a visible edge", "an effect across somebody's face", "a plain zoom filter called a 3D transition",
];

export const libraryCount = (list: LibraryEntry[]) => ({ built: list.filter((x) => x.state === "built").length, nearest: list.filter((x) => x.state === "nearest").length, missing: list.filter((x) => x.state === "missing").length });

/** The library in a few lines, for a language model that directs an edit. */
export function standardsBrief(): string {
  return [
    "EDITING STANDARDS. Think like a music video VFX supervisor: one move that is perfect beats ten cheap ones.",
    ...TIMING.map((t) => `- On ${t.heard}: ${t.do}.`),
    "- Do not cut on every beat. Mix long, medium and fast shots, and design each transition from the end of one shot and the start of the next.",
    `- An effect has ${LIFECYCLE.join(", ")}.`,
    `- Never: ${NEVER.join("; ")}.`,
  ].join("\n");
}
