// ---------------------------------------------------------------------------
// Effects — the video skills that are neither a workflow nor a camera move.
//
// A workflow (@) is a whole piece with its own rounds. A camera move (#) is how
// the camera travels. What was missing was everything else a director adds to a
// shot: how it joins the next one, what the air is doing, what the finish is.
// Those are one line of physical direction each, so they are a list, not a
// skill file per entry.
//
// They travel in the prompt as /tokens ("/rain-storm /match-cut"), the same way
// moves travel as #tokens: only ids cross the wire, and the direction each one
// stands for is read from this catalog on the server.
//
// Nothing here is post-processing. There is no upscaler or frame interpolator
// on the local renderer, so "Finish" entries are things the model can be asked
// to SHOOT, never a promise to process the file afterwards.
// ---------------------------------------------------------------------------

export type EffectFamily = "Rig" | "Transition" | "Environment" | "Finish";

export interface Effect {
  id: string;
  name: string;
  note: string;
  family: EffectFamily;
  /** Visible, physical direction. What the render prompt must actually say. */
  prompt: string;
  /** "join" needs a shot on both sides of it; it means nothing in one lone clip. */
  scope: "shot" | "join";
}

export const EFFECTS: Effect[] = [
  // Rigs the # moves don't cover
  { id: "car-grip-pov", name: "Car grip POV", note: "Lens bolted to the bodywork", family: "Rig", scope: "shot", prompt: "car-mounted grip shot: the camera is suction-mounted low on the car's front quarter panel, the bodywork holding one edge of frame perfectly still while the road streaks past underneath, wheel and suspension working visibly, fine vibration in the frame, reflections sliding along the paint." },
  { id: "helmet-cam", name: "Helmet cam", note: "Wide, breathing, first person", family: "Rig", scope: "shot", prompt: "helmet-camera point of view: an ultra-wide lens at eye height with curved edges, the wearer's own gloves and forearms entering the bottom of frame, every step jolting the horizon, the view swinging to where they look before they move there." },
  { id: "drone-chase", name: "Drone chase", note: "Low, fast, right behind", family: "Rig", scope: "shot", prompt: "FPV drone chase: the camera flies a metre behind and slightly above the runner, banking into every turn, dropping under obstacles and rising over ledges, ground rushing past close to the lens, one unbroken move." },

  // Joins
  { id: "match-cut", name: "Match cut", note: "Same shape, new place", family: "Transition", scope: "join", prompt: "match cut: the shot ends with one clear shape held at a fixed position and size in frame, and the next shot opens with a different object of the same shape at exactly that position and size." },
  { id: "whip-transition", name: "Whip transition", note: "Blur out, blur in", family: "Transition", scope: "join", prompt: "whip transition: the shot ends by snapping sideways into full horizontal motion blur, and the next opens inside the same direction of blur and snaps to rest on its subject." },
  { id: "pass-through", name: "Pass-through", note: "Through the object, into the next", family: "Transition", scope: "join", prompt: "pass-through transition: the camera travels forward until a dark foreground surface fills the whole frame, and the next shot opens on a surface of the same darkness and pulls through it into the new scene." },
  { id: "body-wipe", name: "Body wipe", note: "Someone crosses the lens", family: "Transition", scope: "join", prompt: "body wipe: a figure walks across very close to the lens until clothing fills the frame, and the next shot opens as the same clothing clears the lens in the same direction." },
  { id: "light-flash", name: "Light flash", note: "Blown out, then back", family: "Transition", scope: "join", prompt: "light-flash transition: a practical source in shot flares until the frame is clean white, and the next shot settles down out of the same white." },

  // Environment
  { id: "rain-storm", name: "Rain storm", note: "Heavy, backlit, everywhere", family: "Environment", scope: "shot", prompt: "heavy rain backlit so every streak reads, water sheeting off surfaces and bouncing from the ground, hair and cloth soaked and clinging, wet reflections of every light source." },
  { id: "snowfall", name: "Snowfall", note: "Thick flakes, soft sound", family: "Environment", scope: "shot", prompt: "thick snow falling in large slow flakes at several depths, some passing out of focus close to the lens, settling on shoulders and hair, visible breath, flat cold light." },
  { id: "ground-fog", name: "Ground fog", note: "Knee-high and moving", family: "Environment", scope: "shot", prompt: "low ground fog lying knee-high and moving slowly, parting and curling around legs as they pass through, light beams visible in the haze above it." },
  { id: "embers", name: "Embers", note: "Sparks in the air", family: "Environment", scope: "shot", prompt: "glowing embers drifting upward through frame at several depths, some passing close to the lens out of focus, a warm flicker on faces from a fire out of shot." },
  { id: "dust-storm", name: "Dust storm", note: "Wall of grit", family: "Environment", scope: "shot", prompt: "wind-driven dust streaming across frame, visibility closing to a few metres, cloth and hair snapping in one direction, the sun reduced to a pale disc." },
  { id: "debris-burst", name: "Debris burst", note: "Glass, concrete, splinters", family: "Environment", scope: "shot", prompt: "an impact throws debris toward the lens: splinters, dust and fragments of different sizes tumbling with real weight, small pieces overtaking large ones, settling afterwards." },
  { id: "underwater", name: "Underwater", note: "Caustics and drift", family: "Environment", scope: "shot", prompt: "underwater: hair and cloth drifting in slow weightless arcs, caustic light rippling across skin, suspended particles, colour falling off to blue with distance, bubbles on the breath." },

  // Finish
  { id: "speed-ramp", name: "Speed ramp", note: "Fast, stop, fast", family: "Finish", scope: "shot", prompt: "speed ramp in one shot: the action runs at full speed, drops suddenly to extreme slow motion at the peak for a beat, then snaps back to full speed." },
  { id: "anamorphic-flare", name: "Anamorphic flare", note: "Blue streaks, oval bokeh", family: "Finish", scope: "shot", prompt: "anamorphic lens character: long horizontal blue flares from practical lights, oval out-of-focus highlights, gentle barrel curvature at the frame edges." },
  { id: "film-grain", name: "Film grain", note: "Pushed 35mm", family: "Finish", scope: "shot", prompt: "pushed 35mm stock: visible living grain heavier in the shadows, soft halation glowing red around bright edges, gentle gate weave." },
  { id: "deep-focus", name: "Deep focus", note: "Near and far, both sharp", family: "Finish", scope: "shot", prompt: "deep focus: foreground object, mid-ground subject and far background all sharp at once, staged in three clear planes." },
];

const BY_ID = new Map(EFFECTS.map((e) => [e.id, e]));

export function effectById(id: string): Effect | undefined {
  return BY_ID.get(id.toLowerCase());
}

const PATTERN = /(^|\s)\/([a-z0-9][a-z0-9-]{1,60})(?=$|[\s.,!?;])/gi;

/** The /tokens in a message, in order, without repeats. Ids only; unknown ones included for the caller to resolve. */
export function slashTokensIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(PATTERN)) {
    const id = m[2].toLowerCase();
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** The half-typed "/bul" right before the caret, if any. */
export function slashQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)\/([a-z0-9- ]{0,30})$/i.exec(text.slice(0, caret));
  if (!m || /\s{2}|\s$/.test(m[2])) return null;
  return { start: caret - m[2].length - 1, query: m[2].toLowerCase() };
}

export interface ResolvedEffect {
  id: string;
  name: string;
  prompt: string;
  scope: "shot" | "join";
}

/** What Jarvis is told about the effects picked for this piece. */
export function effectsContext(list: ResolvedEffect[]): string {
  if (!list.length) return "";
  return [
    "### VIDEO SKILLS THE OWNER ADDED (binding)",
    "Write each one into the render prompt as the physical direction given, in the shot it belongs to — never as its name alone.",
    "A JOIN only exists between two shots: use studio_storyboard and write it into the ends_on of the first shot and the opening of the second. "
      + "If the piece is a single clip, say in one line that the join needs a second shot and ask whether to add one.",
    "When skills fight each other for the same seconds, give each its own shot and say which cut has which.",
    ...list.map((e) => `- ${e.name}${e.scope === "join" ? " (JOIN)" : ""}: ${e.prompt}`),
  ].join("\n");
}
