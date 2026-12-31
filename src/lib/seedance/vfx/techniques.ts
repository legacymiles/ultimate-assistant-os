// ---------------------------------------------------------------------------
// The VFX technique system — what the editing AI KNOWS HOW TO DO.
//
// This is deliberately NOT a style library and has no cards. A VFX editing
// style (vfx/styles.ts) says what the viewer sees; a technique here says how
// one part of it is made, when it is right, what footage it needs, where it
// sits in the picture and what to do when the footage cannot carry it. Any
// style, any custom request and any Director project calls the same records.
//
// `effects` are ids the compositor on the PC really renders
// (tools/studio-bridge/vfx — vfx.test.ts keeps the two lists equal), and
// `joins` are its two-shot transitions. A technique nobody can render yet says
// `status: "not-yet"` and names the closest thing that works. The planner may
// never pick one of those, so the studio cannot promise it.
// ---------------------------------------------------------------------------

export type TechniqueFamily =
  | "impact" | "tracking" | "overlay" | "graphics" | "3d" | "environment" | "transition" | "time" | "invisible";

export const FAMILY_NAME: Record<TechniqueFamily, string> = {
  impact: "Impact", tracking: "Subject tracking", overlay: "Overlays", graphics: "Motion graphics", "3d": "3D compositing",
  environment: "Environment", transition: "Transitions", time: "Time and motion", invisible: "Invisible VFX",
};

/** Where it sits. The compositor draws in this order, back to front. */
export type VfxLayer = "time" | "plate" | "behind" | "subject" | "front" | "graphic" | "lens" | "film" | "join";
export const LAYER_ORDER: VfxLayer[] = ["time", "plate", "behind", "subject", "front", "graphic", "lens", "film", "join"];
export const LAYER_MEANS: Record<VfxLayer, string> = {
  time: "re-times the shot itself", plate: "the room behind the performer", behind: "between the room and the performer",
  subject: "on the performer", front: "in front of the performer, with depth", graphic: "drawn graphics, aware of the performer",
  lens: "in the glass", film: "in the film stock", join: "between two shots",
};

export type Blend = "normal" | "screen" | "add" | "multiply" | "displace" | "replace";
/** What has to be true of the shot. */
export type Need = "performer" | "steady-camera" | "shine" | "second-shot" | "open-wall" | "whole";

export interface EffectCall { id: string; params?: Record<string, string | number | boolean> }

export interface VfxTechnique {
  id: string;
  name: string;
  family: TechniqueFamily;
  /** What the viewer sees. */
  what: string;
  /** How it is built, in order. */
  how: string;
  when: string;
  avoid: string;
  layer: VfxLayer;
  blend: Blend;
  needs: Need[];
  /** One use of the technique is all of these together. */
  effects: EffectCall[];
  /** Two-shot transitions it can be. */
  joins?: string[];
  /** hit = fires on a beat and is over; phrase = part of a shot; shot = the whole shot. */
  span: "hit" | "phrase" | "shot";
  hitSec?: number;
  /** Useful strength, quietest to biggest. */
  range: [number, number];
  /** 0 calm … 1 violent: used to match it to the music. */
  force: number;
  /** Counts towards the photosensitive flash limit. */
  flashes?: boolean;
  /** It replaces the whole world of the shot. Placed by moments.ts, on the turns of the song, never by a recipe's shares. */
  setPiece?: true;
  /** A look for the whole film, on every shot, not a moment inside it. */
  whole?: true;
  pairs: string[];
  status: "works" | "partly" | "not-yet";
  /** The honest limit, always present unless it simply works. */
  limit?: string;
  /** Technique to use instead when the shot cannot carry it. */
  instead?: string;
}

type Row = Omit<VfxTechnique, "needs" | "pairs" | "status" | "blend" | "effects"> & Partial<Pick<VfxTechnique, "needs" | "pairs" | "status" | "blend">> & { effects?: (string | EffectCall)[] };
const t = (r: Row): VfxTechnique => ({
  needs: [], pairs: [], status: "works", blend: "normal", ...r,
  effects: (r.effects ?? []).map((e) => (typeof e === "string" ? { id: e } : e)),
});
const FACE = "Wraps the whole outline of the person, not one hand or joint.";

export const TECHNIQUES: VfxTechnique[] = [
  // ----- set pieces: the whole world of the shot changes -------------------------------
  t({ id: "giant-over-city", name: "Giant Over the City", family: "environment", layer: "plate", blend: "replace", span: "shot", range: [1, 1], force: 0.85, needs: ["performer", "whole"], setPiece: true,
    what: "The artist is a thousand feet tall, standing in a city at night with cloud at the waist and streets at their feet.",
    how: "The cut-out is graded into a filmed city in layers: sky behind, air in front, nearer towers over the legs, drifting cloud across the join, city light from below. On a drop they rise out of the skyline.",
    when: "The drop, or the line where the artist says who they are.", avoid: "More than once or twice in a song.", effects: ["colossus"], status: "partly", limit: "Needs a clean cut-out with nobody cut off at the side of the picture. The city is a still photograph with moving air, so its traffic does not move.", instead: "black-water-mirror" }),
  t({ id: "black-water-mirror", name: "Black Water Mirror", family: "environment", layer: "plate", blend: "replace", span: "shot", range: [1, 1], force: 0.3, needs: ["performer", "whole"], setPiece: true,
    what: "They stand waist-deep in endless black water under an eclipse, and the water answers every move upside down.",
    how: "The cut-out is set at a waterline in front of the eclipse; everything above the line is reflected below it through moving ripples, with mist on the far water and light round the body's edge.",
    when: "Quiet verses, breakdowns, the breath before or after a big part.", avoid: "Fast cutting.", effects: ["black-water"], status: "partly", limit: "The ripples spread from where they stand; they do not react to a hand touching the water.", instead: "gravity-room" }),
  t({ id: "screen-pullout", name: "Screen Inside a Screen", family: "environment", layer: "lens", blend: "replace", span: "shot", range: [1, 1], force: 0.5, setPiece: true,
    what: "The camera pulls back and the shot was only a giant screen in a hall, which was a billboard in a city, which was a drive-in in the desert.",
    how: "One unbroken camera move through nested places, the moving shot lighting each floor it stands over.",
    when: "Openings, bridges, the last shot, any line about being watched.", avoid: "A sung close-up that has to stay large.", effects: ["screen-world"] }),
  t({ id: "gravity-room", name: "Room That Rolls Over", family: "environment", layer: "plate", blend: "replace", span: "shot", range: [1, 1], force: 0.75, needs: ["performer"], setPiece: true,
    what: "An endless concrete hall turns right over while the artist stays standing, and its lights go round them.",
    how: "The hall turns and moves forward behind the cut-out with real motion blur; the lit side of the body follows the lights as they pass.",
    when: "Builds, speed changes, fast bars.", avoid: "Soft, still scenes.", effects: ["gravity-hall"], status: "partly", limit: "The artist stays where they were filmed; they do not walk on the walls.", instead: "wide-lens" }),
  t({ id: "army-of-one", name: "Army of One", family: "environment", layer: "plate", blend: "replace", span: "shot", range: [1, 1], force: 0.7, needs: ["performer", "whole"], setPiece: true,
    what: "The camera pulls back and they are standing in ranks of themselves, each a beat apart, out to the horizon.",
    how: "Cut-outs from different moments of the same take stand in receding ranks on a salt flat, each rank smaller, hazier and lit by the red sky, with dust between them.",
    when: "Hooks, gang vocals, doubled lines.", avoid: "Crowd shots.", effects: ["endless-army"], status: "partly", limit: "Every copy comes from the same clip, so they share one set of moves at different times.", instead: "phantom-afterimage" }),
  t({ id: "impossible-place", name: "Impossible Place", family: "environment", layer: "plate", blend: "replace", span: "shot", range: [1, 1], force: 0.35, needs: ["performer"], setPiece: true,
    what: "The wall behind them opens into somewhere that cannot exist: a flooded opera house, a city hanging from the sky, a desert of fallen giants, or a picture you gave.",
    how: "The place spreads out from behind the performer, follows the camera at its own distance and lights them.",
    when: "A new section, a memory, a wish.", avoid: "Two different places in neighbouring shots.", effects: ["world-replace"], status: "partly", limit: "The place is a still picture with moving air. Contact with its floor is not shown.", instead: "black-water-mirror" }),

  // ----- impact ----------------------------------------------------------------
  t({ id: "shockwave-punch-in", name: "Shockwave Punch-In", family: "impact", layer: "lens", blend: "displace", span: "hit", hitSec: 0.95, range: [0.45, 1], force: 0.9,
    what: "A hit slams the frame in and a bent-glass ring races out from the performer, throwing debris.",
    how: "Punch zoom on the hit; a ring displaces the pixels it crosses with a lit crest and split colour; rocks and dust fly at several depths.",
    when: "Kick or 808 that starts a section, a drop, the end of a held pause.", avoid: "Every kick. Twice in a row it stops being an impact.",
    effects: ["shockwave-punch", "debris-burst"], pairs: ["impact-flash-collision", "smoke-pass", "environmental-destruction"] }),
  t({ id: "shockwave-ring", name: "Shockwave Ring", family: "impact", layer: "lens", blend: "displace", span: "hit", hitSec: 0.9, range: [0.3, 0.8], force: 0.6,
    what: "Only the expanding ring of bent air, no debris.", how: "The displacement ring from the performer's centre, kept off the face.",
    when: "Snares and secondary hits after a big one.", avoid: "Shots with nobody and nothing in the middle.", effects: ["shockwave-punch"], pairs: ["bassquake"] }),
  t({ id: "debris-burst", name: "Directional Debris", family: "impact", layer: "front", span: "hit", hitSec: 1.1, range: [0.4, 1], force: 0.85,
    what: "Lit rocks and dust blow outward, some past the lens, some behind the performer.", how: "Tumbling shaded chips with depth, gravity and motion blur, plus a curling dust puff lit by the shot.",
    when: "On a physical action or a drop.", avoid: "Soft or intimate scenes.", effects: ["debris-burst"], pairs: ["shockwave-ring"] }),
  t({ id: "shatterframe-detonation", name: "Shatterframe Detonation", family: "impact", layer: "lens", blend: "replace", span: "hit", hitSec: 1.2, range: [0.6, 1], force: 0.95,
    what: "The picture freezes, cracks into glass and blows out, with the live shot behind it.", how: "Freeze, crack lines grow from the hit point, about 80 lit pieces tumble in perspective over the moving shot.",
    when: "One of the two or three biggest hits in the song.", avoid: "More than once a section.", effects: ["shatterframe"], pairs: ["impact-flash-collision"] }),
  t({ id: "bassquake", name: "Bassquake Distortion", family: "impact", layer: "plate", blend: "displace", span: "phrase", range: [0.3, 1], force: 0.7, needs: ["performer"],
    what: "The room ripples with the bass while the performer stays solid.", how: "Low-frequency displacement of the background only, clocked to the beat.",
    when: "Long 808 notes, rumbling intros.", avoid: "Straight architecture you want believed.", effects: ["bassquake"], pairs: ["smoke-pass"], instead: "shockwave-ring" }),
  t({ id: "impact-flash-collision", name: "Impact Flash Collision", family: "impact", layer: "lens", blend: "add", span: "hit", hitSec: 0.35, range: [0.35, 0.9], force: 0.8, flashes: true,
    what: "A blown-out flash with a directional smear, like a camera taking the hit.", how: "Exposure spike with bloom, a smear along the movement and a fast settle.",
    when: "Snare accents, a cut on a hit.", avoid: "More than three in any second (blocked for safety).", effects: ["impact-flash"], pairs: ["shockwave-punch-in"] }),
  t({ id: "camera-impulse", name: "Camera Impact Impulse", family: "impact", layer: "lens", span: "hit", hitSec: 0.4, range: [0.3, 0.9], force: 0.7,
    what: "The frame is punched sideways and in, then settles.", how: "A decaying push, twist and smear on the hit.", when: "Any strong hit that needs no light or debris.", avoid: "Slow music.",
    effects: ["image-punch"], pairs: ["frame-tear"] }),
  t({ id: "dolly-zoom", name: "Dolly Zoom", family: "impact", layer: "lens", blend: "displace", span: "phrase", range: [0.5, 1], force: 0.55, needs: ["performer"],
    what: "The performer stays the same size while the room behind them swells or falls away.", how: "The room is re-projected at its own depth behind a clean plate, and the cut-out is held still in front of it.", when: "A build into a drop, a realisation in the story.", avoid: "Shots with nothing behind the performer.",
    effects: ["dolly-zoom"], pairs: ["relight-sweep"], instead: "camera-impulse" }),

  // ----- tracking --------------------------------------------------------------
  t({ id: "subject-isolation", name: "Subject Isolation (rotoscope)", family: "tracking", layer: "subject", span: "shot", range: [0, 1], force: 0, needs: ["performer"],
    what: "Nothing by itself: the clean cut-out that everything behind, on or in front of the performer is built with.",
    how: "A cut-out of every frame on the graphics card, edges refined against the picture, smoothed over time and scored; a poor score switches to an effect that needs no cut-out.",
    when: "Any effect that has to pass behind somebody.", avoid: "Tiny or heavily blurred people.", status: "partly", limit: "One main subject or group. Very small, very blurred or smoke-covered people are not found, and the shot then gets a different effect." }),
  t({ id: "voltage-skin-wrap", name: "Voltage Skin Wrap", family: "tracking", layer: "subject", blend: "add", span: "phrase", range: [0.4, 1], force: 0.85, needs: ["performer"],
    what: "Electric arcs crawl along the body's edge, branch into the air and light the skin.", how: "Branching bolts start on the tracked outline and follow it; bloom and a rim of light land on the performer.",
    when: "A line delivered hard, a build, a flex.", avoid: "Bright daylight, where arcs vanish.", effects: ["voltage-wrap"], pairs: ["spark-shower"], status: "partly", limit: FACE, instead: "impact-flash-collision" }),
  t({ id: "fireline-orbit", name: "Fireline Orbit", family: "tracking", layer: "subject", blend: "add", span: "phrase", range: [0.4, 1], force: 0.85, needs: ["performer"],
    what: "Ribbons of fire circle the performer, going behind the back and coming round the front.", how: "A fluid fire simulation fed by two orbiting heads, split into a behind layer and a front layer, with warm light on the skin.",
    when: "Hooks and aggressive verses.", avoid: "Faces filling the frame.", effects: ["fireline-orbit"], pairs: ["ember-pass"], instead: "ember-pass" }),
  t({ id: "cryo-glass-break", name: "Cryo Glass Break", family: "tracking", layer: "subject", span: "phrase", range: [0.6, 1], force: 0.75, needs: ["performer"],
    what: "Frost creeps over the performer, holds, and is knocked off in splinters.", how: "Fine frost grows in from the tracked edges and spares the face, then a real glass burst takes it off.",
    when: "A stop in the music followed by a hit.", avoid: "Shots under two seconds.", effects: ["cryo-break"], pairs: ["time-freeze"], instead: "shatterframe-detonation" }),
  t({ id: "phantom-afterimage", name: "Phantom Afterimage", family: "tracking", layer: "behind", blend: "screen", span: "phrase", range: [0.3, 0.95], force: 0.5, needs: ["performer"],
    what: "See-through copies of the performer trail out to both sides behind them.", how: "The cut-out from earlier frames, offset, stretched and faded, always behind the real body.",
    when: "Movement, ad-libs, doubled vocals. Works quiet for R&B and hard for rap.", avoid: "Crowds.", effects: ["phantom-afterimage"], pairs: ["ghostframe-stutter"], instead: "motion-echo" }),
  t({ id: "motion-echo", name: "Motion Echo", family: "tracking", layer: "lens", blend: "screen", span: "phrase", range: [0.3, 0.8], force: 0.4,
    what: "Whatever moves leaves fading copies of itself.", how: "A decaying buffer of recent frames, lighter where things move.", when: "Dance, sport, hair and fabric.", avoid: "Static shots.", effects: ["motion-echo"] }),
  t({ id: "neon-trails", name: "Subject-Following Neon Trails", family: "tracking", layer: "behind", blend: "add", span: "phrase", range: [0.4, 1], force: 0.65, needs: ["performer"],
    what: "A coloured light stands behind the performer and drags with them as they move.", how: "A long exposure of the last moments behind a soft backlight that wraps round the body. No drawn line.",
    when: "Night footage, dance, fast hands.", avoid: "Bright backgrounds.", effects: ["neon-trails"], pairs: ["lens-sweep"], instead: "motion-echo" }),
  t({ id: "clone-composite", name: "Clone Composite", family: "tracking", layer: "behind", span: "shot", range: [0.6, 1], force: 0.45, needs: ["performer", "steady-camera"],
    what: "Two or three of the artist share the room, each doing something slightly different.", how: "Cut-outs from other moments of the same take, placed at their own depth and size, ordered front to back and lit to match.",
    when: "Doubled vocals, ad-libs, call and response.", avoid: "Performer filling the frame edge to edge.", effects: ["clone-theory"], pairs: ["phantom-afterimage"], instead: "phantom-afterimage" }),
  t({ id: "out-of-frame", name: "Out-of-Frame Cut-Out", family: "tracking", layer: "plate", span: "shot", range: [0.7, 1], force: 0.55, needs: ["performer"],
    what: "The shot shrinks into a hanging picture while the performer stays full size and steps out of it.", how: "Background squeezed into a panel in a dark, out-of-focus version of the same room, cut-out placed over the edge.",
    when: "Hook openings and flex lines.", avoid: "Wide shots with a small person.", effects: ["out-of-frame"], pairs: ["scene-locked-type"], instead: "wide-lens" }),
  t({ id: "wide-lens", name: "Exaggerated Wide Lens", family: "tracking", layer: "lens", blend: "displace", span: "shot", range: [0.3, 0.8], force: 0.4,
    what: "The middle of the frame bulges at you.", how: "Barrel distortion centred on the performer.", when: "Low, close rap performance.", avoid: "Beauty close-ups.", effects: ["wide-lens"] }),
  t({ id: "jewelry-sparkle", name: "Jewellery Shine", family: "tracking", layer: "subject", blend: "add", span: "phrase", range: [0.5, 1], force: 0.35, needs: ["shine"],
    what: "Star glints snap on chains, watches, teeth and rims and ride along with them.", how: "Small, hard, moving highlights are found and tracked, the lit face is left out, and each gets a timed star flare.",
    when: "Jewellery close-ups, luxury lines.", avoid: "Matte outfits in flat light.", effects: ["ice-sparkle"], pairs: ["lens-sweep"], status: "partly", limit: "It finds real glints, it does not know what a watch is. If nothing shines, nothing sparkles, and the report says so.", instead: "lens-sweep" }),
  t({ id: "liquid-chrome", name: "Liquid Chrome Surface", family: "tracking", layer: "subject", blend: "replace", span: "phrase", range: [0.6, 1], force: 0.6, needs: ["performer"],
    what: "The room behind the performer melts into flowing mirror metal.", how: "The picture's own shading becomes a height map; studio strips and the blurred room are reflected in it.",
    when: "Hooks, transformations.", avoid: "Shots that must show where we are.", effects: [{ id: "chrome-skin", params: { target: "background" } }], pairs: ["chrome-orbit-rig"], instead: "glass-ripple" }),
  t({ id: "chrome-body", name: "Chrome Figure", family: "tracking", layer: "subject", blend: "replace", span: "phrase", range: [0.7, 1], force: 0.75, needs: ["performer"],
    what: "The performer becomes a moving liquid-metal statue for a beat.", how: "The same metal, laid on the body instead of the room.",
    when: "One short surprise.", avoid: "Lyrics: the face is covered.", effects: [{ id: "chrome-skin", params: { target: "performer" } }], instead: "chrome-orbit-rig" }),
  t({ id: "elemental-overdrive", name: "Elemental Arena Overdrive", family: "tracking", layer: "subject", blend: "add", span: "phrase", range: [0.6, 1], force: 1, needs: ["performer"],
    what: "Fire, electricity and ice take turns on the performer with embers round them.", how: "Fireline Orbit, Voltage Skin Wrap and Cryo Glass Break as one sequence, one element per hit, never all at once.",
    when: "Combat, sport and the biggest hook.", avoid: "Anything gentle.", effects: ["fireline-orbit", "ember-storm"], pairs: ["voltage-skin-wrap", "cryo-glass-break"], instead: "ember-pass" }),
  t({ id: "hand-light", name: "Light in the Hand", family: "tracking", layer: "front", blend: "add", span: "phrase", range: [0.4, 1], force: 0.45, needs: ["performer"],
    what: "A small light is held in the performer's hand and lights the arm, the face and the room as it moves.", how: "The wrist is tracked as a joint on every frame; the light sits at the hand's real distance and falls off across the surfaces round it.", when: "A gesture on a key word, a dark verse.", avoid: "Hands that are hidden or blurred, bright daylight.",
    effects: ["hand-light"], pairs: ["depth-haze"], status: "partly", limit: "One hand at a time, and it has to be clearly in view. If neither hand can be followed the shot gets a soft light behind the body instead.", instead: "neon-trails" }),
  t({ id: "body-impact", name: "Motion-Triggered Impact", family: "tracking", layer: "lens", blend: "displace", span: "hit", hitSec: 0.7, range: [0.5, 1], force: 0.8, needs: ["performer"],
    what: "The room takes a hit at the instant the performer's own move lands: a stamp, a punch, a hair flip.", how: "The movement of the body is measured frame by frame; the effect slides up to a third of a second off the beat to start on the hardest move.", when: "Dance hits, punches, stamps on the beat.", avoid: "Still performers.",
    effects: [{ id: "shockwave-punch", params: { on: "move" } }], pairs: ["camera-impulse"], instead: "camera-impulse" }),

  // ----- overlays --------------------------------------------------------------
  t({ id: "ember-pass", name: "Ember Pass", family: "overlay", layer: "front", blend: "add", span: "shot", range: [0.3, 1], force: 0.5,
    what: "Glowing embers rise past and behind the performer.", how: "Particles at many depths that ride the camera, blurred when near, hidden behind the cut-out when far.", when: "Night, fire, tension.", avoid: "White studios.", effects: ["ember-storm"], pairs: ["smoke-pass", "light-shafts"] }),
  t({ id: "spark-shower", name: "Spark Shower", family: "overlay", layer: "front", blend: "add", span: "hit", hitSec: 0.9, range: [0.4, 1], force: 0.75,
    what: "Hot sparks burst off the performer and fall.", how: "Streaked particles with real gravity.", when: "Hits, metal, contact.", avoid: "Soft verses.", effects: ["spark-burst"] }),
  t({ id: "smoke-pass", name: "Volumetric Smoke", family: "overlay", layer: "behind", span: "shot", range: [0.3, 1], force: 0.3, needs: ["performer"],
    what: "Smoke rolls along the ground, behind the performer and thinly in front.", how: "Curling smoke in two layers, coloured by the shot's own light, thicker low down, split by the cut-out.", when: "Street, tunnel, stage.", avoid: "Beaches at noon.", effects: ["concrete-smoke"], pairs: ["light-shafts", "ember-pass"], instead: "fog-pass" }),
  t({ id: "fog-pass", name: "Fog Pass", family: "overlay", layer: "front", span: "shot", range: [0.2, 0.7], force: 0.15, what: "Thin fog drifts through the whole shot.", how: "One soft layer, denser with distance down the frame.", when: "Atmosphere on shots with nobody in them.", avoid: "Close faces.", effects: ["fog-frame"], pairs: ["light-shafts"] }),
  t({ id: "light-shafts", name: "Light Shafts", family: "overlay", layer: "behind", blend: "screen", span: "shot", range: [0.3, 1], force: 0.25,
    what: "Beams from the shot's own lights cut through haze behind the performer.", how: "The brightest real light is found, rays are cast from it through moving haze, and the body blocks them.", when: "Backlit stages, windows, headlights.", avoid: "Flat overcast light.", effects: ["light-shafts"], pairs: ["smoke-pass"] }),
  t({ id: "lens-sweep", name: "Prism Lens Sweep", family: "graphics", layer: "lens", blend: "add", span: "phrase", range: [0.3, 1], force: 0.3,
    what: "A blue or amber anamorphic streak starts at a real light and slides across the glass.", how: "Streak, core and ghosts anchored to the brightest light in frame.", when: "Reveals, luxury, night driving.", avoid: "Shots with no light source.", effects: ["lens-sweep"], pairs: ["jewelry-sparkle", "prism-dispersion"] }),
  t({ id: "prism-dispersion", name: "Prism Dispersion", family: "overlay", layer: "lens", blend: "screen", span: "phrase", range: [0.4, 1], force: 0.5,
    what: "Edges split into a spectrum and a rainbow band crosses the frame.", how: "Five wavelengths bent by different amounts, kept off the performer, plus one bright ghost image.", when: "Melodic hooks, psychedelic lines.", avoid: "Text-heavy shots.", effects: ["prism-split"], pairs: ["lens-sweep"] }),
  t({ id: "rgb-separation", name: "RGB Separation", family: "overlay", layer: "lens", blend: "screen", span: "phrase", range: [0.2, 0.9], force: 0.55, what: "Red, green and blue slip apart on the beat.", how: "Channel offsets that pulse and lock.", when: "Aggressive accents.", avoid: "Whole videos of it.", effects: ["rgb-displace"], pairs: ["signal-corruption"] }),
  t({ id: "film-burn-wash", name: "Film Burn Wash", family: "overlay", layer: "film", blend: "add", span: "phrase", range: [0.3, 0.8], force: 0.3, what: "Orange light leaks in from one edge and drains away.", how: "A moving burn mask in film colours, white only at its core.", when: "Memories, section changes, outros.", avoid: "Cold digital looks.", effects: ["film-burn"], pairs: ["analog-finish"] }),
  t({ id: "analog-finish", name: "Analog Film Finish", family: "overlay", layer: "film", span: "shot", range: [0.3, 0.9], force: 0.1, what: "Warm film grain, soft red halation round lights, a slight gate weave.", how: "Halation from highlights, luminance-weighted grain, gentle curve and dust.", when: "Intimate and nostalgic songs.", avoid: "Chrome, HUD and glitch looks.", effects: ["afterglow-film"], pairs: ["film-burn-wash"] }),
  t({ id: "signal-corruption", name: "Signal Corruption", family: "overlay", layer: "film", blend: "displace", span: "phrase", range: [0.3, 1], force: 0.7, what: "Tape damage: tracking bars, line tearing, dropouts and colour bleed.", how: "Line offsets, chroma lag, static and block drops that come in bursts.", when: "Broken, paranoid or underground tracks.", avoid: "Running constantly.", effects: ["signal-damage"], pairs: ["rgb-separation"] }),
  t({ id: "frame-tear", name: "Frame Tear", family: "overlay", layer: "film", blend: "displace", span: "hit", hitSec: 0.5, range: [0.6, 1], force: 0.8, what: "The print is ripped across and the two halves do not line up.", how: "A jagged tear with a white paper edge, the lower half shifted.", when: "Snares in hardcore rap.", avoid: "Back-to-back shots.", effects: ["frame-tear"], pairs: ["distressed-print", "camera-impulse"] }),
  t({ id: "distressed-print", name: "Distressed Print", family: "overlay", layer: "film", blend: "multiply", span: "phrase", range: [0.4, 1], force: 0.6, what: "Photocopied black, scratches and sudden red frames.", how: "Crushed print curve, scratches and grit, red tint on held beats.", when: "Underground, punk and dark rap.", avoid: "Luxury looks.", effects: ["distressed-print"], pairs: ["frame-tear"] }),
  t({ id: "halo-bloom", name: "Halo and Bloom", family: "overlay", layer: "lens", blend: "screen", span: "shot", range: [0.3, 0.9], force: 0.1, what: "A thin ring of light hangs behind the head and highlights bloom softly.", how: "A slow ring placed behind the cut-out, bloom from real highlights and a light rim on the body.", when: "R&B hooks, spiritual or romantic lines.", avoid: "Fast cutting.", effects: ["halo-bloom"], pairs: ["lens-sweep", "suspended-motes"] }),
  t({ id: "liquid-refraction", name: "Liquid Refraction", family: "overlay", layer: "lens", blend: "displace", span: "shot", range: [0.3, 1], force: 0.15, what: "The room bends like it is seen through slow water; the performer stays sharp.", how: "A moving water surface refracts each colour differently, with light on the crests, held off the performer.", when: "Slow R&B, dream verses.", avoid: "Straight product shots.", effects: ["liquid-refraction"], pairs: ["glass-ripple", "suspended-water"] }),
  t({ id: "glass-ripple", name: "Ribbed Glass", family: "overlay", layer: "lens", blend: "displace", span: "phrase", range: [0.4, 1], force: 0.25, what: "Panes of ribbed glass slide in from the sides round the performer.", how: "Vertical lens strips that shift the picture, open in the middle.", when: "Intros, bridges.", avoid: "Handheld chaos.", effects: ["glass-ripple"], pairs: ["liquid-refraction"] }),
  t({ id: "black-white-world", name: "Black and White World", family: "overlay", layer: "film", blend: "replace", span: "shot", range: [0.9, 1], force: 0.1, whole: true, what: "The shot turns black and white; fire, light and lettering laid on it keep their colour.", how: "The footage itself loses its colour before any effect is added, with a little extra contrast.", when: "A whole film, or a verse before a colour hook.", avoid: "Neon and chrome looks.", effects: ["mono-world"], pairs: ["fireline-orbit", "colour-isolate"] }),
  t({ id: "colour-isolate", name: "Colour Isolation", family: "overlay", layer: "film", blend: "replace", span: "shot", range: [0.9, 1], force: 0.15, whole: true, needs: ["performer"], what: "The room goes black and white while the performer stays in full colour.", how: "The cut-out keeps its own colour; everything outside it loses it, with a soft edge.", when: "Making one person the only colour in the world.", avoid: "Shots with nobody in them.", effects: ["colour-isolate"], pairs: ["black-white-world"], instead: "black-white-world" }),

  t({ id: "relight-sweep", name: "Moving Key Light", family: "overlay", layer: "lens", blend: "add", span: "phrase", range: [0.4, 1], force: 0.25,
    what: "A lamp that was never on set crosses the scene: over a cheek, a shoulder, then the wall.", how: "Depth gives every surface a direction; the lamp travels through the scene, falls off with distance and leaves a shadow side.", when: "Plain or flat-lit performance, the first line of a verse.", avoid: "Shots already full of coloured light.",
    effects: ["relight-sweep"], pairs: ["depth-haze"], instead: "light-shafts" }),
  t({ id: "depth-haze", name: "Depth Haze", family: "overlay", layer: "front", blend: "normal", span: "shot", range: [0.3, 0.9], force: 0.15,
    what: "Air gathers in the distance, so the place gets deeper and the performer stands out.", how: "Haze thickens with each point's real distance, takes the background's own colour and drifts slowly.", when: "Streets, landscapes, big rooms.", avoid: "Close-ups against a wall.",
    effects: ["depth-haze"], pairs: ["light-shafts", "relight-sweep"], instead: "fog-pass" }),

  // ----- motion graphics -------------------------------------------------------
  t({ id: "kinetic-graffiti", name: "Kinetic Graffiti Assault", family: "graphics", layer: "graphic", span: "phrase", range: [0.6, 1], force: 0.6, needs: ["performer"],
    what: "A dry brush of paint is dragged across the room behind the performer, with scratches in the film.", how: "Bristle-streaked paint lit by the shot and held behind the cut-out; the scratches change every second frame.",
    when: "Punchlines and hooks.", avoid: "Emotional close-ups.", effects: ["kinetic-graffiti"], pairs: ["graphic-collision"], instead: "scribble-marks" }),
  t({ id: "scribble-marks", name: "Scribble Marks", family: "graphics", layer: "graphic", span: "phrase", range: [0.5, 1], force: 0.5, what: "Scratches in the film, without the outline.", how: "The same brush at fixed places in the frame.", when: "Objects, cars, B-roll.", avoid: "-", effects: ["scribble-frame"] }),
  t({ id: "telemetry-hud", name: "Arena Telemetry HUD", family: "graphics", layer: "graphic", blend: "screen", span: "shot", range: [0.5, 1], force: 0.4, what: "A targeting box that follows the performer, with their real position and speed.", how: "Box, ring and read-outs driven by the measured cut-out and tracked points.", when: "Sport, drill, tech.", avoid: "Love songs.", effects: ["telemetry-hud"], pairs: ["night-surveillance"] }),
  t({ id: "camcorder-hud", name: "Camcorder HUD", family: "graphics", layer: "graphic", span: "shot", range: [0.6, 1], force: 0.1, what: "REC dot, timecode, thirds and corner brackets.", how: "Drawn display with a running clock.", when: "Vlog, travel, behind the scenes.", avoid: "Polished performance.", effects: ["camcorder-hud"] }),
  t({ id: "night-surveillance", name: "Night Vision", family: "graphics", layer: "film", blend: "replace", span: "shot", range: [0.7, 1], force: 0.45, what: "Grainy green night vision with scanlines and a tracking box.", how: "Tube curve, bloom, noise, rolling bar and the HUD.", when: "Drill, stake-out scenes.", avoid: "Daylight.", effects: [{ id: "nightwatch", params: { mode: "night" } }], pairs: ["thermal-camera", "telemetry-hud"] }),
  t({ id: "thermal-camera", name: "Thermal Camera", family: "graphics", layer: "film", blend: "replace", span: "phrase", range: [0.7, 1], force: 0.5, needs: ["performer"], what: "The performer glows hot in a cold blue room.", how: "Heat palette in which the cut-out is warm and the room cold.", when: "Switch-ups between night-vision shots.", avoid: "Long holds.", effects: [{ id: "nightwatch", params: { mode: "thermal" } }], status: "partly", limit: "A picture of heat, not a measurement of it.", instead: "night-surveillance" }),
  t({ id: "laser-grid", name: "Laser Grid", family: "graphics", layer: "behind", blend: "add", span: "phrase", range: [0.5, 1], force: 0.6, what: "Beams from outside the frame cross behind and in front, and a grid bends over the body.", how: "Beams through haze, split by the cut-out; a projected grid shifted by the body's shading.", when: "Dark rooms, tense verses.", avoid: "Bright exteriors.", effects: ["laser-lock"], pairs: ["smoke-pass", "telemetry-hud"] }),
  t({ id: "graphic-collision", name: "Graphic Overlay Collision", family: "graphics", layer: "graphic", span: "phrase", range: [0.6, 1], force: 0.55, what: "One slab of the shot's own colour drives in behind the performer.", how: "The strongest colour in the picture, a hairline and a ruled edge, all held behind the cut-out.", when: "Hook starts, intros of names.", avoid: "Busy backgrounds with small people.", effects: ["graphic-collision"], pairs: ["kinetic-graffiti"] }),
  t({ id: "cutout-collage", name: "Rotoscope Collage", family: "graphics", layer: "graphic", blend: "replace", span: "shot", range: [0.8, 1], force: 0.55, needs: ["performer"], what: "Three moments of the artist cut out with scissors on torn paper and halftone.", how: "Live cut-out in front, two freeze-frame cut-outs that swap on the beat, white edges, shadows, printed room.", when: "Verses with attitude, editorial looks.", avoid: "Every shot: it needs normal shots round it.", effects: ["streetframe-collage"], pairs: ["frame-tear", "scribble-marks"], instead: "graphic-collision" }),

  t({ id: "wall-projection", name: "Projection on the Wall", family: "graphics", layer: "plate", blend: "screen", span: "shot", range: [0.6, 1], force: 0.35,
    what: "A word or another shot plays on a real wall of the location, like a projector was there.", how: "A flat surface is found and planar-tracked, and the picture is laid in its perspective, over its texture, behind the people.", when: "Hooks, key words, a second place inside this one.", avoid: "Shots with no wall, fast cameras.",
    effects: ["wall-projection"], pairs: ["relight-sweep"], status: "partly", limit: "It needs one flat surface that stays in view and can be followed; it leaves the moment the track is lost. Pale on bright walls.", instead: "scene-locked-type" }),

  // ----- 3D --------------------------------------------------------------------
  t({ id: "scene-locked-type", name: "Scene-Locked Typography", family: "3d", layer: "behind", span: "shot", range: [0.7, 1], force: 0.3, what: "Huge solid letters stand in the room behind the performer and stay put when the camera moves.", how: "Lettering in true perspective, lit by the shot, with a shadow behind it; hidden by the performer and by anything nearer than it.", when: "Titles, places, one key word.", avoid: "More than one word at a time.", effects: ["scene-type"], pairs: ["smoke-pass"], status: "partly", limit: "Stands in the solved 3D scene when the camera can be solved; otherwise it is locked to the camera's drift, turn and zoom only." }),
  t({ id: "wallbreak-type", name: "Wallbreak Lettering", family: "3d", layer: "behind", span: "phrase", range: [0.8, 1], force: 0.8, needs: ["performer", "steady-camera"], what: "The wall cracks open and 3D letters push out behind the performer.", how: "Cracks, falling pieces and a hole, with solid letters clipped at the wall's plane.", when: "The hook's key word.", avoid: "Open sky, moving cars.", effects: ["wallbreak-type"], pairs: ["debris-burst"], instead: "scene-locked-type" }),
  t({ id: "chrome-orbit-rig", name: "Chrome Orbit Rig", family: "3d", layer: "front", span: "shot", range: [0.6, 1], force: 0.45, needs: ["performer"], what: "Liquid metal hangs round the performer, behind the back and past the lens.", how: "Ray-traced chrome that reflects the shot, with shadows, focus and occlusion.", when: "Hooks, posed performance.", avoid: "Tight faces.", effects: ["chrome-orbit"], pairs: ["liquid-chrome", "lens-sweep"], instead: "floating-objects" }),
  t({ id: "floating-objects", name: "Floating Objects", family: "3d", layer: "front", span: "shot", range: [0.5, 1], force: 0.3, what: "Polished metal and cut stones hang in the air at different depths, turning.", how: "Solid objects lit from the shot's side, moved by the camera track, softly out of focus when near.", when: "Melodic verses, luxury.", avoid: "Realistic street scenes.", effects: ["floating-solids"], pairs: ["lens-sweep"] }),
  t({ id: "cash-fall", name: "Falling Money", family: "3d", layer: "front", span: "shot", range: [0.5, 1], force: 0.45, what: "Bills tumble through the scene, tiny behind the performer and huge past the lens.", how: "Bent, lit paper notes with depth, focus and occlusion. The note is a drawn prop, not real currency.", when: "Money lines, celebration.", avoid: "Sad songs.", effects: ["cash-fall"], pairs: ["lens-sweep"] }),
  t({ id: "true-camera-solve", name: "3D Camera Solve", family: "3d", layer: "plate", span: "shot", range: [0, 1], force: 0, what: "Nothing by itself: it finds where the real camera was on every frame, so added things keep their place as it travels round them.", how: "Background points are followed, two frames far apart fix the geometry, the rest are placed one by one and the whole path is refined together. It is scored by how far the solved points miss the real ones.", when: "Any effect that has to stand in the room while the camera travels.", avoid: "Locked cameras, which do not need it.", status: "partly", limit: "It needs a background that holds still, and an ordinary lens: on long telephoto shots a placed object can slide. Rain, confetti, moving traffic and warping AI footage give it nothing to lock on to; it then says so, and the flat camera track is used." }),
  t({ id: "grounded-object", name: "Object on the Floor", family: "3d", layer: "behind", span: "shot", range: [0.8, 1], force: 0.35, needs: ["performer"],
    what: "One large metal form stands on the real floor of the shot, and people walk in front of it.", how: "The floor is found in the solved scene, the object is ray-traced standing on it with this room in its surface, a contact shadow and a reflection, and it is hidden by whatever is nearer.", when: "A hero shot, a hook, a luxury look.", avoid: "Shots with no floor in view, crowds.",
    effects: ["grounded-object"], pairs: ["relight-sweep"], status: "partly", limit: "Needs a travelling camera that can be solved and a clear stretch of floor. Where either is missing the shot is left as it was.", instead: "relight-sweep" }),

  // ----- environment -----------------------------------------------------------
  ...(["rain", "snow", "dust", "petals", "confetti"] as const).map((k) => t({
    id: `weather-${k}`, name: `Particle Weather: ${k}`, family: "environment", layer: "front", blend: k === "petals" || k === "confetti" ? "normal" : "screen", span: "shot", range: [0.3, 1],
    force: { rain: 0.45, snow: 0.15, dust: 0.1, petals: 0.12, confetti: 0.5 }[k],
    what: { rain: "Rain falls through the whole depth of the shot.", snow: "Slow snow at many depths.", dust: "Dust floats in the light.", petals: "Petals tumble past the performer.", confetti: "Confetti showers the scene." }[k],
    how: "Particles with depth that ride the camera; far ones pass behind the performer.",
    when: { rain: "Night streets, heartbreak.", snow: "Quiet, wide, cold.", dust: "Sun through windows, empty rooms.", petals: "Love songs.", confetti: "Wins." }[k], avoid: "Changing weather inside one scene.", effects: [`weather-${k}`],
  })),
  t({ id: "world-replacement", name: "World Replacement Composite", family: "environment", layer: "plate", blend: "replace", span: "shot", range: [0.9, 1], force: 0.4, needs: ["performer", "steady-camera"], what: "The performer is now somewhere else.", how: "Cut-out over a new place that moves with the camera, with colour and light matched and light wrapped round the edge.", when: "Switch-ups, dream sections.", avoid: "Feet on a visible floor.", effects: ["world-replace"], pairs: ["smoke-pass", "weather-dust"], status: "partly", limit: "Uses still places that ship with the studio, or one of your own shots. Feet and floor contact are only shadowed, not solved.", instead: "fog-pass" }),
  t({ id: "set-extension", name: "Seamless Set Extension", family: "environment", layer: "plate", blend: "replace", span: "shot", range: [0.7, 1], force: 0.2, needs: ["steady-camera"], what: "The top of the location grows into a bigger sky or skyline.", how: "A second place blended in above the real set along a soft edge, camera-locked and colour-matched.", when: "Establishing shots.", avoid: "Ceilings and tight rooms.", effects: ["set-extension"], pairs: ["fog-pass"], status: "not-yet", limit: "Switched off: the added edges came out soft and mirrored. It needs an AI that paints new scenery, which this PC does not run inside an edit.", instead: "world-replacement" }),
  t({ id: "reality-tear", name: "Reality Tear Portal", family: "environment", layer: "plate", blend: "replace", span: "phrase", range: [0.6, 1], force: 0.65, what: "The air behind the performer rips open on another shot or place.", how: "A jagged opening with curled, lit edges and bent light, held behind the cut-out.", when: "Switch-ups, memories breaking in.", avoid: "Shots under a second.", effects: ["reality-portal"], pairs: ["debris-burst"] }),
  t({ id: "gravity-defiance", name: "Gravity Defiance", family: "environment", layer: "front", span: "shot", range: [0.5, 1], force: 0.4, what: "Pieces of the ground lift off and rise past the performer.", how: "Solid rocks in the floor's own colour, with depth, shadows and dust.", when: "Builds before a drop, slow bridges.", avoid: "Beds and sofas.", effects: ["gravity-defiance"], pairs: ["fog-pass"] }),
  t({ id: "environmental-destruction", name: "Environmental Destruction", family: "environment", layer: "plate", span: "phrase", range: [0.7, 1], force: 0.9, needs: ["performer", "steady-camera"], what: "The wall behind the performer cracks and pieces fall out.", how: "Cracks spread from a hit point locked to the wall, chunks drop and leave holes, with dust.", when: "Drops.", avoid: "Open sky.", effects: ["fracture"], pairs: ["shockwave-punch-in"], instead: "shatterframe-detonation" }),
  t({ id: "environment-melt", name: "Environment Melt", family: "environment", layer: "lens", blend: "displace", span: "phrase", range: [0.5, 1], force: 0.35, needs: ["performer"], what: "The room drips and stretches like wax while the performer stays whole.", how: "Growing downward displacement of the background only.", when: "Psychedelic bridges, comedowns.", avoid: "Clean product shots.", effects: ["meltdown"], pairs: ["liquid-refraction"], instead: "liquid-refraction" }),

  // ----- transitions -----------------------------------------------------------
  t({ id: "whip-zoom-collision", name: "Whip-Zoom Collision", family: "transition", layer: "join", span: "hit", hitSec: 0.42, range: [0.6, 1], force: 0.8, needs: ["second-shot"], what: "One continuous push leaves the first shot and lands in the second.", how: "Both shots share the same zoom, twist and blur, aimed from performer to performer.", when: "Fast sections.", avoid: "Ballads.", joins: ["whip-zoom"] }),
  t({ id: "time-rip-stutter", name: "Time-Rip Stutter", family: "transition", layer: "join", span: "hit", hitSec: 0.5, range: [0.6, 1], force: 0.85, needs: ["second-shot"], what: "Strips of the two shots fight until the new one wins.", how: "Bands hold and slip at different times in both shots.", when: "Glitchy switch-ups.", avoid: "Slow songs.", joins: ["time-rip"] }),
  t({ id: "liquid-lens-bridge", name: "Liquid Lens Bridge", family: "transition", layer: "join", span: "phrase", hitSec: 0.9, range: [0.5, 1], force: 0.15, needs: ["second-shot"], what: "A swell of water crosses the frame and the next shot surfaces out of it.", how: "The same wave refracts both shots and carries the edge between them.", when: "Slow R&B.", avoid: "Hard hits.", joins: ["liquid-bridge"] }),
  t({ id: "reality-warp-tunnel", name: "Reality Warp Tunnel", family: "transition", layer: "join", span: "phrase", hitSec: 0.7, range: [0.6, 1], force: 0.6, needs: ["second-shot"], what: "The shot is pulled into a tunnel and the next shot is the way out.", how: "The outgoing picture becomes the tunnel's walls; the incoming one opens at its end.", when: "Section changes.", avoid: "Back to back.", joins: ["warp-tunnel"] }),
  t({ id: "shatter-transition", name: "Shatter Through", family: "transition", layer: "join", span: "hit", hitSec: 0.75, range: [0.7, 1], force: 0.9, needs: ["second-shot"], what: "The last frame breaks like a window and the next shot was behind it.", how: "Glass pieces of the outgoing shot fly over the incoming one.", when: "Drops.", avoid: "Quiet cuts.", joins: ["shatter-through"] }),
  t({ id: "particle-transition", name: "Particle Reveal", family: "transition", layer: "join", span: "phrase", hitSec: 0.8, range: [0.5, 1], force: 0.4, needs: ["second-shot"], what: "The shot blows away as grains of itself.", how: "Each grain keeps its colour and flies off, uncovering the next shot.", when: "Endings, disappearances.", avoid: "Very dark shots.", joins: ["particle-reveal"] }),
  t({ id: "dimensional-opening", name: "Dimensional Opening", family: "transition", layer: "join", span: "phrase", hitSec: 0.8, range: [0.6, 1], force: 0.65, needs: ["second-shot"], what: "The picture is torn down the middle and pulled apart on the next one.", how: "Two torn edges with thickness and light, the incoming shot settling behind.", when: "Switch-ups.", avoid: "Every section.", joins: ["reality-rip"] }),
  t({ id: "melt-morph-transition", name: "Melt Morph", family: "transition", layer: "join", span: "phrase", hitSec: 1, range: [0.5, 1], force: 0.3, needs: ["second-shot"], what: "One shot flows into the shape of the next.", how: "Matching parts are found between the shots, both are poured along that path and drip as they swap.", when: "Similar framings.", avoid: "Two faces of different people.", joins: ["melt-morph"], status: "partly", limit: "Matches shapes and tones, not named objects: a face is not matched to a face on purpose." }),
  t({ id: "prism-transition", name: "Prism Shift", family: "transition", layer: "join", span: "hit", hitSec: 0.6, range: [0.5, 1], force: 0.45, needs: ["second-shot"], what: "The two shots pass through each other as red, green and blue.", how: "Each colour swaps at its own moment under a moving spectrum.", when: "Melodic hooks.", avoid: "Film looks.", joins: ["prism-shift"] }),
  t({ id: "light-transition", name: "Light Burn", family: "transition", layer: "join", blend: "add", span: "phrase", hitSec: 0.8, range: [0.5, 1], force: 0.25, needs: ["second-shot"], what: "Film burns to orange and white and the next shot is there.", how: "A burn covers both shots across the change.", when: "Memories, warm songs.", avoid: "Cold digital looks.", joins: ["light-burn"] }),
  t({ id: "mask-transition", name: "Silhouette Reveal", family: "transition", layer: "join", span: "phrase", hitSec: 0.7, range: [0.6, 1], force: 0.45, needs: ["second-shot"], what: "The next shot plays inside the performer, who grows until it fills the frame.", how: "The tracked cut-out is the window; without a performer it is a circle.", when: "Into a new place.", avoid: "Crowds.", joins: ["cutout-reveal"] }),
  t({ id: "collage-glitch", name: "Collage Glitch", family: "transition", layer: "join", span: "hit", hitSec: 0.75, range: [0.7, 1], force: 0.75, flashes: true, needs: ["second-shot"], what: "Pieces of the next shot glitch onto the screen, its person lands as white light, and the pieces lock together into the new picture.", how: "Panes and loose windows cut from the moving next shot arrive on twos, slip out of register, and line up when the last one lands.", when: "Loud sections and drops.", avoid: "Quiet verses.", joins: ["collage-glitch"] }),
  t({ id: "window-cascade", name: "Window Cascade", family: "transition", layer: "join", span: "phrase", hitSec: 0.9, range: [0.6, 1], force: 0.5, needs: ["second-shot"], what: "Small pictures of the next shot slide in one after another, and the biggest opens until it is the frame.", how: "Three windows on the side the performer is not on, each a few frames behind the last, with a soft shadow.", when: "Verses that are lifting.", avoid: "The very quiet parts.", joins: ["window-cascade"] }),
  t({ id: "figure-first", name: "Figure First", family: "transition", layer: "join", span: "phrase", hitSec: 1.5, range: [0.5, 1], force: 0.1, needs: ["second-shot"], what: "The next shot's person comes up slowly inside this one, and then their world opens out around them.", how: "The tracked cut-out fades in over a softening picture; a cloud-edged mask opens from the body outward.", when: "Intros, quiet verses, breakdowns.", avoid: "Hard hits.", joins: ["figure-first"] }),
  t({ id: "silhouette-flash", name: "Silhouette Flash", family: "transition", layer: "join", blend: "add", span: "hit", hitSec: 0.3, range: [0.6, 1], force: 0.6, flashes: true, needs: ["second-shot"], what: "The performer glows solid white for a few frames and the cut hides inside.", how: "White cut-out with bloom on both sides of the cut.", when: "Montages on the beat.", avoid: "More than three a second.", joins: ["flash-silhouette"] }),
  t({ id: "camera-matched-cut", name: "Camera-Matched Cut", family: "transition", layer: "join", span: "hit", range: [0, 1], force: 0.3, status: "partly", needs: ["second-shot"], what: "A cut hidden by two shots that move the same way.", how: "The way each camera travels is measured in both clips. Where they agree the first shot speeds up along that path and the second arrives already moving, with a shutter's worth of blur.", when: "Travel, walking shots.", avoid: "Opposite moves.", hitSec: 0.36, limit: "Only where two neighbouring shots already move the same way. It never re-films or re-frames either clip.", joins: ["match-move"], instead: "whip-zoom-collision" }),

  // ----- time ------------------------------------------------------------------
  t({ id: "time-freeze", name: "Time Freeze", family: "time", layer: "time", span: "phrase", range: [0.6, 1], force: 0.5, what: "The performer stops dead, then the shot catches up.", how: "A held frame inside the shot with the rest re-timed so the cut still lands.", when: "A stop in the beat; before a shatter.", avoid: "Lip-synced lines.", effects: ["time-freeze"], pairs: ["suspended-motes", "shatterframe-detonation"] }),
  t({ id: "ghostframe-stutter", name: "Ghostframe Stutter", family: "time", layer: "time", span: "phrase", range: [0.4, 1], force: 0.75, what: "Frames repeat and overlap like a skipping record.", how: "Short groups of frames repeat with an offset copy laid over.", when: "Hi-hat rolls, ad-libs.", avoid: "Lip-synced lines.", effects: ["ghostframe-stutter"], pairs: ["phantom-afterimage"] }),
  t({ id: "reverse-pull", name: "Reverse Pull", family: "time", layer: "time", span: "phrase", range: [0.6, 1], force: 0.45, what: "The movement is sucked backwards for a moment.", how: "Part of the shot plays in reverse with an ease at both ends.", when: "Risers and reversed cymbals.", avoid: "Speech.", effects: ["reverse-pull"], pairs: ["gravity-defiance"] }),
  t({ id: "frame-skip", name: "Frame Skipping", family: "time", layer: "time", span: "phrase", range: [0.4, 1], force: 0.6, what: "Motion turns choppy, like a low-frame-rate camera.", how: "Frames are held in twos to fours.", when: "Surveillance, underground looks.", avoid: "Smooth R&B.", effects: ["frame-skip"], pairs: ["night-surveillance"] }),
  t({ id: "slow-time", name: "Speed Remap", family: "time", layer: "time", span: "shot", range: [0.3, 1], force: 0.1, what: "The shot runs slow, or ramps between slow and fast.", how: "The cut's own speed setting; the editor blends neighbouring frames.", when: "Slow R&B, before a drop.", avoid: "Footage already at its limit.", status: "partly", limit: "Frames are blended, not invented: there is no AI frame interpolation, so very slow motion looks soft." }),
  t({ id: "suspended-motes", name: "Suspended Particles", family: "time", layer: "front", blend: "screen", span: "shot", range: [0.3, 1], force: 0.05, what: "Glowing specks hang almost still in the air.", how: "Slow particles at many depths, behind and in front.", when: "Breaths, bridges, R&B verses.", avoid: "Rain and fire scenes.", effects: ["suspended-motes"], pairs: ["suspended-water", "silk-drift"] }),
  t({ id: "suspended-water", name: "Suspended Water", family: "time", layer: "front", span: "shot", range: [0.4, 1], force: 0.08, what: "Water drops hang in the air, each showing the room upside down.", how: "Every drop is a small lens over the real picture, with depth; none hangs over the face.", when: "Frozen moments.", avoid: "Fast cutting.", effects: ["suspended-water"], pairs: ["time-freeze", "suspended-motes"] }),
  t({ id: "silk-drift", name: "Floating Fabric", family: "time", layer: "front", span: "shot", range: [0.4, 1], force: 0.06, what: "Lengths of silk float round the performer, folding slowly.", how: "Simulated ribbons, lit and see-through, passing behind and in front but never over the face.", when: "Slow love songs.", avoid: "Street scenes.", effects: ["silk-drift"], pairs: ["suspended-motes", "halo-bloom"] }),
  t({ id: "double-exposure", name: "Double Exposure", family: "time", layer: "subject", blend: "screen", span: "shot", range: [0.4, 1], force: 0.15, needs: ["performer"], what: "Another moment plays inside the performer's outline while the room fades pale.", how: "Another shot or an earlier moment, masked by the cut-out, with a drifting ghost beside it.", when: "Memory, longing.", avoid: "Jokes, flexes.", effects: ["double-exposure"], pairs: ["phantom-afterimage", "light-transition"], instead: "soft-exposure" }),
  t({ id: "soft-exposure", name: "Soft Layered Exposure", family: "time", layer: "lens", blend: "screen", span: "shot", range: [0.3, 0.7], force: 0.1, what: "Two pictures breathe over each other.", how: "A second moment screened over the whole shot.", when: "Shots with nobody in them.", avoid: "Busy pictures.", effects: ["exposure-frame"] }),
  t({ id: "rack-focus", name: "Focus Pull", family: "time", layer: "lens", span: "phrase", range: [0.5, 1], force: 0.15,
    what: "Focus travels from one thing to another inside the shot, and the rest goes soft like real glass.", how: "Every point is blurred by its distance from the focus plane, with bright points opening into discs, and the plane is moved on the word.", when: "Quiet lines, details, a face found behind an object.", avoid: "Flat shots where everything is at one distance.",
    effects: ["rack-focus"], pairs: ["depth-haze"] }),
  t({ id: "ai-interpolation", name: "AI Motion Interpolation", family: "time", layer: "time", span: "shot", range: [0, 1], force: 0, status: "not-yet", what: "New in-between frames for perfect slow motion.", how: "Needs an interpolation model that is not installed.", when: "-", avoid: "-", limit: "Not available. Slow motion blends real frames.", instead: "motion-echo" }),

  // ----- invisible -------------------------------------------------------------
  t({ id: "clean-plate", name: "Clean Plate Illusion", family: "invisible", layer: "plate", blend: "replace", span: "shot", range: [1, 1], force: 0, needs: ["performer", "steady-camera"], what: "The person is gone and the room behind them is still there.", how: "The wall is rebuilt from other moments of the same shot when it was visible; what was never seen is filled in and reported as a guess.", when: "Removing the main subject, making an empty B-roll plate.", avoid: "Subjects that never move.", effects: ["clean-plate"], status: "partly", limit: "Removes the main moving subject only. Whatever was hidden for the whole shot is a guess, and the report says how much." }),
  t({ id: "light-match-finish", name: "Light Match Finish", family: "invisible", layer: "subject", span: "shot", range: [0, 1], force: 0, what: "Added things look like they were in the room.", how: "Built into every composite: the shot's light colour, level and side are measured and given to each added element, with light wrapped on the performer's edge.", when: "Always, by itself.", avoid: "-" }),
  t({ id: "object-removal", name: "Object Removal", family: "invisible", layer: "plate", span: "shot", range: [1, 1], force: 0, what: "One marked thing is gone from the shot.", how: "The marked area is followed, rebuilt from moments when the background behind it was visible, and what was never seen is painted by a fill model.", when: "A small thing on a plain background.", avoid: "Large things, things that cross a face, busy backgrounds.", effects: ["object-removal"], status: "partly", limit: "The thing has to be marked by hand, and the studio's page has no way to mark it yet, so no edit picks this by itself. On moving or detailed backgrounds the patch can still be seen.", instead: "clean-plate" }),
  t({ id: "reflection-correction", name: "Reflection Correction", family: "invisible", layer: "plate", span: "shot", range: [0, 1], force: 0, status: "not-yet", what: "Crew and lights vanish from mirrors and glass.", how: "Needs manual roto tools.", when: "-", avoid: "-", limit: "Not available." }),
];

const BY_ID = new Map(TECHNIQUES.map((x) => [x.id, x]));
export const techniqueById = (id: string): VfxTechnique | undefined => BY_ID.get(id);

/** May the planner use it? A technique with neither an effect nor a join is knowledge only. */
export const canRender = (x: VfxTechnique): boolean => x.status !== "not-yet" && (x.effects.length > 0 || !!x.joins?.length);

export const techniquesFor = (family: TechniqueFamily): VfxTechnique[] => TECHNIQUES.filter((x) => x.family === family);

/** Everything the studio can execute today, from the simplest to the partly there. */
export const renderable = (): VfxTechnique[] => TECHNIQUES.filter((x) => canRender(x) && (x.effects.length > 0 || !!x.joins?.length));

/** What is still missing, in plain words, for the owner's "what needs development" list. */
export const capabilityGaps = (): { name: string; limit: string; instead?: string }[] =>
  TECHNIQUES.filter((x) => x.status !== "works").map((x) => ({ name: x.name, limit: x.limit ?? "", instead: x.instead ? techniqueById(x.instead)?.name : undefined }));

// ---------------------------------------------------------------------------
// Custom requests: "make it look like the room is underwater, with sparks on
// the snare" → the techniques that do it. Words first, so it works with no AI
// and no network; an AI planner may re-rank the same list but can never add to
// it, because only ids in this file can be rendered.
// ---------------------------------------------------------------------------

const WORDS: Record<string, RegExp> = {
  "shockwave-punch-in": /shock ?wave|sonic boom/i, "debris-burst": /debris|rubble|explo|blow(s|n)? up/i, "shatterframe-detonation": /shatter|broken glass|smash/i,
  bassquake: /bass ?quake|bass.*(ripple|shake)|room (shakes?|ripples?)/i, "impact-flash-collision": /\bflash(es)?\b/i, "camera-impulse": /punch(es|y)?\b|camera hit/i,
  "voltage-skin-wrap": /electric|lightning|voltage|bolt/i, "fireline-orbit": /\bfire\b|flames?/i, "cryo-glass-break": /\bice\b(?! ?(d|chain))|frozen solid|freez\w+ (him|her|them|me)/i,
  "phantom-afterimage": /after ?image|ghost|silhouettes?/i, "neon-trails": /neon|glow(ing)? (trail|outline|edge)/i, "clone-composite": /clones?|multiple (of )?(me|versions|copies)|twins?/i,
  "out-of-frame": /out of (the )?frame|pop(s|ping)? out/i, "jewelry-sparkle": /jewel|chain|diamond|iced|watch|sparkl|grill/i, "liquid-chrome": /liquid (chrome|metal)|chrome (wall|room)|mercury/i,
  "chrome-orbit-rig": /chrome (ring|orb)|orbit(ing)? (ring|object)/i, "ember-pass": /ember/i, "spark-shower": /\bsparks?\b/i, "smoke-pass": /smok(e|y)/i, "fog-pass": /\bfog|mist\b/i, "light-shafts": /light (shaft|beam|ray)|god ?rays/i,
  "lens-sweep": /lens flare|anamorphic|flare/i, "prism-dispersion": /prism|rainbow|spectr/i, "rgb-separation": /\brgb\b|chromatic/i, "film-burn-wash": /film burn|light leak/i, "analog-finish": /film (look|grain)|vintage|analog|super ?8|16 ?mm/i,
  "signal-corruption": /glitch|vhs|static|corrupt/i, "frame-tear": /\btorn|tear(s|ing)?\b(?! ?(drop|s in))/i, "distressed-print": /distress|photocop|grung/i, "halo-bloom": /halo|angel/i, "liquid-refraction": /under ?water|liquid|water(y)? (look|refraction|warp)/i, "glass-ripple": /ribbed glass|glass (panel|distort)/i,
  "colour-isolate": /(only|just) (me|him|her|them|the (singer|rapper|artist|dancer|performer)) in colou?r|(me|singer|rapper|artist|dancer|performer) (stays?|in|keeps?) (in )?(full )?colou?r|colou?r (pop|splash|isolat)|selective colou?r/i, "black-white-world": /black (and|&|n) white|\bb ?& ?w\b|monochrom|noir\b/i,
  "kinetic-graffiti": /graffiti|scribble|doodle|hand.?drawn|marker/i, "telemetry-hud": /\bhud\b|telemetry|tracking box|target/i, "camcorder-hud": /camcorder|\brec\b|vlog/i, "night-surveillance": /night ?vision|surveillance|cctv/i, "thermal-camera": /thermal|heat (map|camera)/i, "laser-grid": /laser/i,
  "graphic-collision": /graphic shapes|halftone|geometric/i, "collage-glitch": /collage (glitch|transition)|glitch(y|ing)? (collage|pieces)|pieces? (of the )?(next )?(shot|frame|video)s?.{0,20}(glitch|together)/i, "window-cascade": /picture.in.picture|pop.?up windows?|small windows?/i, "cutout-collage": /collage(?! (glitch|transition))|cut.?outs?|scrapbook/i, "scene-locked-type": /3d (text|type|letter|word)|text behind|title behind/i, "wallbreak-type": /(text|letters?|words?|type).*(wall|break)/i, "floating-objects": /floating (object|gem|symbol|star|heart)|things float/i, "cash-fall": /money|cash|bills|dollar/i,
  "weather-rain": /\brain(ing|y)?\b/i, "weather-snow": /snow/i, "weather-dust": /\bdust/i, "weather-petals": /petal|flower/i, "weather-confetti": /confetti/i, "world-replacement": /(change|replace|new|different) (the )?(background|world|place|location)|put (me|him|her|them) in/i, "set-extension": /(bigger|extend).*(sky|set|city|skyline)/i,
  "giant-over-city": /\bgiant|colossus|colossal|tower(s|ing)? over|size of a (building|skyscraper)|godzilla/i, "black-water-mirror": /(standing|waist.?deep|walk(ing)?|float(ing)?) (in|on) (the )?(black |dark |still )?water|eclipse/i,
  "screen-pullout": /screen (in|inside|within) a screen|billboard|inception|pulls? back to reveal/i, "gravity-room": /room (that )?(roll|spin|turn|flip|rotat)\w*|(rolling|spinning|rotating) (room|hall|hallway)|walk(ing)? on (the )?(walls?|ceiling)/i,
  "army-of-one": /army|thousands? of (me|them|him|her)|endless (copies|me)/i, "impossible-place": /surreal|impossible (place|world)|another (world|planet)|dream ?(world|scape)|magical (place|castle|world)/i,
  "reality-tear": /portal|rift|rip(s|ped)? open/i, "gravity-defiance": /gravity|levitat|rocks? (rise|float)/i, "environmental-destruction": /(wall|building|room).*(crack|crumbl|collaps|destroy)|destruction/i, "environment-melt": /melt/i,
  "time-freeze": /time freez|freeze ?frame|freeze time/i, "ghostframe-stutter": /stutter/i, "reverse-pull": /revers|rewind/i, "suspended-water": /water ?drop|droplet/i, "suspended-motes": /particles? (hang|float|suspend)|floating particles|fireflies/i, "silk-drift": /silk|fabric|cloth/i, "double-exposure": /double exposure|memor(y|ies)/i, "clean-plate": /remove (me|him|her|them|the person|the people)|empty room|clean plate/i,
  "whip-zoom-collision": /whip/i, "hand-light": /(light|glow|orb|energy|flame|magic).{0,24}\b(in|from|on) (my|his|her|their|the) (hand|palm|finger)s?/i, "body-impact": /(when|as|every time) (i|he|she|they) (stomp|stamp|punch|kick|jump|land|hit|clap)s?/i,
  "dolly-zoom": /dolly ?zoom|vertigo|hitchcock|jaws shot/i, "relight-sweep": /re-?light|moving light|light (sweeps?|passes|moves) (across|over)|better light(ing)?|dramatic light/i, "depth-haze": /\bhaz(e|y)\b|atmospheric depth|depth haze/i, "rack-focus": /rack focus|focus pull|pull focus|shallow (focus|depth)|bokeh/i,
  "wall-projection": /project(ion|ed|or)?\b.{0,20}\b(wall|building|door)|on the wall/i, "grounded-object": /(sculpture|statue|monolith|sphere|cube|ring|object).{0,20}(on|standing on) the (floor|ground)/i, "camera-matched-cut": /match(ed)?[- ]?(cut|move)|seamless transition/i, "liquid-lens-bridge": /liquid transition/i, "reality-warp-tunnel": /tunnel transition|warp tunnel|wormhole/i, "melt-morph-transition": /morph/i,
};
const NOT = /\b(no|not|without|don'?t (?:want|add|use)|never|remove the|less)\s+(?:any\s+|the\s+|more\s+)?([\w\s]{3,24})/gi;

/** Techniques a person's own words ask for, in the order they said them. "no glitches" counts as no. */
export function techniquesFromWords(text: string): VfxTechnique[] {
  const banned = [...text.matchAll(NOT)].map((m) => m[2]);
  const said = text.replace(NOT, " ");
  return Object.entries(WORDS)
    .filter(([id, re]) => !banned.some((b) => re.test(b)) && re.test(id === "clean-plate" ? text : said))
    .map(([id]) => ({ t: techniqueById(id)!, at: text.search(WORDS[id]) }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.t);
}
