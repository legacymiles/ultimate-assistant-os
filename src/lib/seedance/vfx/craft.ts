// ---------------------------------------------------------------------------
// How each technique is EXECUTED: what an experienced editor knows about it
// beyond its name.
//
// Two halves, kept apart on purpose:
//
//   written   what footage it wants, how it meets the performer, the camera and
//             the room, when it lands on the music, what it is combined with.
//             That is judgement, so a person wrote it (the table below).
//   read      which tracking, depth and light measurements it really uses. That
//             is a fact about the code, so it is never typed here: it comes from
//             registry.json, which the compositor writes by reading its own
//             source (tools/studio-bridge/vfx/proof.py).
//
// So a technique cannot say "3D tracked" because it sounds good. It says it when
// the function that draws it asks the camera solver, and stops saying it when
// that call is removed.
// ---------------------------------------------------------------------------

import registry from "../../../../tools/studio-bridge/vfx/registry.json";
import { techniqueById, TECHNIQUES, type VfxTechnique } from "./techniques";

export type Capability =
  | "cut-out" | "scene-lock" | "camera-solve" | "planar-track" | "point-track" | "joint-track" | "face-find" | "depth-map" | "surface-light" | "floor-plane"
  | "camera-direction" | "clean-plate" | "inpaint" | "scene-light" | "motion-read" | "fluid" | "particles" | "solid-3d" | "second-shot" | "film-element" | "re-time";

/** What each measurement is in an edit suite, what the footage must give it, and what it buys the shot. */
export const CAPABILITY: Record<Capability, { name: string; footage: string; gives: string }> = {
  "cut-out": { name: "rotoscoped cut-out of the performer, every frame", footage: "a person who is sharp, lit and not tiny", gives: "things pass behind the body, or stay off it" },
  "scene-lock": { name: "2D camera track (drift, turn, zoom)", footage: "a background with some texture that holds still", gives: "what is added stays where it was put when the camera drifts" },
  "camera-direction": { name: "direction of both cameras", footage: "two shots whose cameras travel the same way", gives: "the cut hides inside the movement" },
  "camera-solve": { name: "3D camera solve", footage: "a camera that travels through a place that holds still: a walk, a slide, an orbit", gives: "what is added keeps its place, size and angle as the camera moves round it" },
  "planar-track": { name: "planar track of a wall or screen", footage: "a flat, detailed surface in view through the shot", gives: "the picture lies in the wall's own perspective" },
  "point-track": { name: "point track of one object", footage: "an object with edges, not a blur", gives: "the effect follows that object" },
  "joint-track": { name: "body joint track (wrists, elbows, shoulders)", footage: "at least one hand clearly in view", gives: "the effect comes from the hand and goes where it goes" },
  "face-find": { name: "face finder", footage: "faces turned to the camera", gives: "eyes and mouth are kept clear" },
  "depth-map": { name: "depth map of every frame", footage: "any shot; smoke and glass confuse it", gives: "near things cover it, far things fall away behind it" },
  "surface-light": { name: "surface direction, from depth", footage: "a shot with real shapes in it", gives: "light falls across the form and leaves a shadow side" },
  "floor-plane": { name: "floor plane", footage: "a clear stretch of floor", gives: "objects stand on the ground with a contact shadow" },
  "clean-plate": { name: "clean plate from other moments of the shot", footage: "a performer who moves, so the wall behind shows at some point", gives: "the background can move or show without them" },
  inpaint: { name: "fill of what was never seen", footage: "simple backgrounds fill best", gives: "holes close; what fills them is a guess" },
  "scene-light": { name: "the shot's own light (side, colour, level)", footage: "any shot with a clear light side", gives: "what is added is lit from the same lamp" },
  "motion-read": { name: "motion of the picture", footage: "movement", gives: "it answers how fast things really move" },
  fluid: { name: "fluid simulation", footage: "nothing", gives: "smoke and fire that curl instead of loop" },
  particles: { name: "particles with depth", footage: "nothing", gives: "small ones behind the body, large soft ones past the lens" },
  "solid-3d": { name: "ray-traced solid objects", footage: "nothing", gives: "metal and glass that reflect this shot" },
  "second-shot": { name: "a second shot", footage: "another clip, or another moment", gives: "two pictures meet in one frame" },
  "film-element": { name: "filmed or rendered elements", footage: "nothing", gives: "real glass, debris and places in place of drawn ones" },
  "re-time": { name: "re-timing of the frames", footage: "movement worth stopping", gives: "the shot itself stops, repeats or turns back" },
};

const REACH = new Map<string, Capability[]>([...registry.effects, ...registry.transitions].map((e) => [e.id, e.uses as Capability[]]));

/** The measurements this technique's own code asks for. Empty when it needs none (a film look), never when it was forgotten. */
export function readsOf(t: VfxTechnique): Capability[] {
  return [...new Set([...t.effects.map((e) => e.id), ...(t.joins ?? [])].flatMap((id) => REACH.get(id) ?? []))];
}

/** What the technique wants the performer or the camera to be doing. */
export type Motion = "still" | "moving" | "either";

export interface Craft {
  /** The footage it looks best on. */
  footage: string;
  /** How it meets the performer, the camera and the room. */
  acts: string;
  /** Where it goes on the music. */
  time: string;
  /** What it is combined with, and what it is kept apart from. */
  mix: string;
  motion?: Motion;
}

const c = (footage: string, acts: string, time: string, mix: string, motion?: Motion): Craft => ({ footage, acts, time, mix, ...(motion ? { motion } : {}) });
const WEATHER = "It falls at many distances: behind the body, in front of it, and a few large soft pieces past the lens. It drifts with the camera's own move.";
const WORLD = "The performer is the only thing kept. Their light side, colour and edge are matched to the new place before they are put in it.";

export const CRAFT: Record<string, Craft> = {
  // set pieces
  "giant-over-city": c("One performer, head to thigh in frame, clean edges, even light.", WORLD, "One turn of the song: the drop, held 6 to 8 beats.", "Alone. A hard cut in and out; nothing else on the shot.", "either"),
  "black-water-mirror": c("Waist-up or wider, slow movement, soft light.", `${WORLD} The reflection repeats every move.`, "The quietest section, held 8 to 12 beats.", "Dissolve in, clean shot after. Never beside another replaced world.", "still"),
  "screen-pullout": c("Any performance shot; the closer the better.", "The shot becomes a screen inside a larger place, and the camera pulls away from it.", "Into or out of a section, over 4 to 8 beats.", "Follow it with a tight close-up. Not while a line is sung.", "either"),
  "gravity-room": c("Standing or performing, whole body in frame.", "The room turns round the performer, who stays upright.", "A build: the turn finishes on the downbeat.", "Cut on the end of the turn. No other camera effect on it.", "either"),
  "army-of-one": c("Full or three-quarter body, clear of the frame's sides, strong moves.", "Copies stand at real distances in rows, darker and softer with distance.", "Gang vocals or the last hook, 6 to 8 beats.", "Keep it apart from clones. A black and white grade suits it.", "moving"),
  "impossible-place": c("Medium shot with a clean outline; a person's own picture of a place works best.", WORLD, "A new section, on its first beat, held for a phrase.", "The same place comes back later, so it reads as somewhere, not as a trick.", "either"),
  // impact
  "shockwave-punch-in": c("A body in motion, medium or wide, with room round it.", "The ring starts at the performer's middle, bends the room and stays off the face. Rubble is lit like the shot.", "Frame-exact on the kick or 808 of a drop; over within half a second.", "Clean shot before it. Never with a flash and a shake on the same frame.", "moving"),
  "shockwave-ring": c("Any performer shot where rubble makes no sense: indoors, water, a car.", "Bends the room only; the face is left alone.", "On the hit.", "The quieter form of the punch-in; use one or the other in a section.", "moving"),
  "debris-burst": c("Ground, walls or a hard move in frame.", "Pieces leave from behind the performer; some are hidden by the body, a few pass the lens.", "The hit itself; dust settles over the next bar.", "With a camera impulse. Not on a shot already full of smoke.", "moving"),
  "shatterframe-detonation": c("A strong pose or a hard look to camera.", "The picture itself is the glass; the live shot is already running behind it.", "The last beat before a drop, or the drop.", "Once or twice in a song. Clean shots either side.", "still"),
  bassquake: c("A performer in front of a wall, a street or shelves: something straight to bend.", "Only the room moves; the body is a fixed point in it.", "On held 808s, every beat, fading with the note.", "Under a locked-off performance. Not with a handheld camera.", "still"),
  "impact-flash-collision": c("Any shot; best on a change of light.", "Blooms from the shot's own bright areas and smears along the move.", "One accent, two to four frames.", "Alone, and counted against the flash limit.", "either"),
  "camera-impulse": c("Any shot; steady ones show it most.", "The whole camera takes the hit; nothing is added to the picture.", "Kick and snare accents in loud sections.", "Under almost anything. The quiet workhorse.", "either"),
  "body-impact": c("A stamp, a punch, a jump, a hair flip: one clear hard move.", "It waits for the performer's hardest movement and starts there, so the body causes it.", "The move nearest the beat, up to a third of a second off it.", "Nothing else on the shot. The shot before it is clean.", "moving"),
  // tracking
  "subject-isolation": c("A person who is sharp, lit and not tiny.", "It decides what is in front and what is behind.", "All through the shot.", "It is under every layered technique."),
  "voltage-skin-wrap": c("A dark shot with the body's outline against something plain.", "Arcs start on the outline, follow it and light the skin.", "Short bursts on accents, never a constant buzz.", "With sparks. Not with fire on the same shot.", "moving"),
  "fireline-orbit": c("A dark medium shot, body clear of the frame's sides.", "Goes behind the back and round the front; its light lands on the skin.", "One orbit to two bars of a loud section.", "With embers in the next shot, not the same one.", "either"),
  "cryo-glass-break": c("A held pose, face to camera.", "Frost creeps in from the outline, the face stays clear, a blow takes it off.", "Builds over a bar, breaks on the downbeat.", "Clean shot after it.", "still"),
  "phantom-afterimage": c("Turns, steps and arm moves against a dark background.", "Earlier poses stand behind the body and never cross it.", "Hooks, on moves that land on the beat.", "With a slow shot. Not with clones.", "moving"),
  "motion-echo": c("Dance and fast hands.", "Whatever moves leaves itself behind; still things stay sharp.", "Half-time parts and long notes.", "With speed ramps.", "moving"),
  "neon-trails": c("Night shots with a moving performer.", "The light sits behind the body and drags after it.", "Hooks, fading with the phrase.", "With a dark grade; not with laser beams.", "moving"),
  "clone-composite": c("A locked or steady camera and a performer who changes place.", "Each copy stands at its own distance and is lit by the same room.", "Doubled or answered lines.", "One such shot per section.", "either"),
  "out-of-frame": c("Medium shot, arms or shoulders that can cross an edge.", "The body crosses the picture's border; its shadow falls on the frame.", "Held for a phrase; the step out lands on a beat.", "With printed or collage looks.", "either"),
  "wide-lens": c("A performer leaning into the lens.", "The bulge is centred on them, like a real 12 mm close to a face.", "Ad-libs and punchlines.", "With camera impulse. Not on a slow love song.", "moving"),
  "jewelry-sparkle": c("Close or medium with hard highlights: chains, watches, grills.", "Glints are found and followed; skin highlights are left out.", "Hi-hats and snares, two or three glints at a time.", "With a lens sweep.", "either"),
  "liquid-chrome": c("A performer in front of a plain wall.", "The wall becomes metal that reflects this room; the body stays real.", "Bass notes and breakdowns.", "With a dark grade.", "still"),
  "chrome-body": c("A strong outline, simple pose.", "The body keeps its shape and reflects the room.", "One beat or one bar, never on a sung line.", "Alone.", "still"),
  "elemental-overdrive": c("A dark medium shot, body clear.", "One element at a time takes the performer.", "One element per hit.", "Only where the song is at its loudest.", "either"),
  "hand-light": c("One hand clearly in view, away from the face, in a darker shot.", "The light sits on the tracked hand and falls on the arm, face and room by distance.", "On a gesture that lands on a word.", "With a dark grade. Nothing else that glows.", "moving"),
  // overlay
  "ember-pass": c("Night, fire, ruins, warm light.", WEATHER, "All through a section, thicker into the hook.", "After a fire or a blast, as its aftermath.", "either"),
  "spark-shower": c("Night, metal, streets, a hard move.", "Sparks leave from behind the body and fall with gravity.", "Snares, one burst at a time.", "With voltage or a camera impulse.", "moving"),
  "smoke-pass": c("Dark rooms and streets with a back light.", "Thick behind the performer, thin in front, coloured by the shot's lamp.", "Whole shots in verses and intros.", "With light shafts.", "still"),
  "fog-pass": c("Wide shots and empty places.", "Denser with distance, so the place gets deeper.", "Intros, bridges.", "With a slow push.", "still"),
  "light-shafts": c("A visible lamp, window or sun.", "Rays start at the real light, and the body blocks them.", "Swell with the pad or the vocal.", "With smoke.", "still"),
  "lens-sweep": c("A bright practical light in frame.", "It starts at that light and crosses the glass.", "The first beat of a section.", "With jewellery.", "either"),
  "prism-dispersion": c("Bright edges on a dark ground.", "Held off the performer; the edges of the room split.", "A held note, half a bar.", "With a slow dissolve.", "either"),
  "rgb-separation": c("High contrast shots.", "The whole picture slips; it adds nothing to the scene.", "Snare rolls, a few frames each.", "Under a harder effect. Not more than twice a section.", "either"),
  "film-burn-wash": c("Warm, daylight or home footage.", "It lives in the film, over everything.", "The end of a phrase, into a cut.", "With film finish.", "either"),
  "analog-finish": c("Anything.", "Grain and glow follow the picture's own highlights.", "The whole film at one strength.", "It goes on last, over every other effect, so they share one film stock."),
  "signal-corruption": c("Screens, night, harsh performance.", "Over everything, like bad tape.", "Bursts of a few frames on fills.", "Not on a sung line people need to read.", "either"),
  "frame-tear": c("A strong still-like frame.", "The print is torn, not the scene.", "One hit.", "With distressed print.", "still"),
  "distressed-print": c("Hard light, faces, streets.", "Over everything, like a bad photocopy.", "Held beats and stabs.", "With collage.", "either"),
  "halo-bloom": c("A close-up or bust with a clear head outline.", "The ring stands behind the head and lights its edge.", "Long notes and choruses that lift.", "With a slow push.", "still"),
  "liquid-refraction": c("A background with lines and lights in it.", "The room bends; the performer does not.", "Breakdowns and long notes.", "With a slow shot.", "still"),
  "glass-ripple": c("A centred performer.", "Glass closes in from both sides and stops before the face.", "A phrase, in and out on the bar.", "With a blur-through cut.", "still"),
  "black-white-world": c("Strong light and shadow.", "The footage loses its colour; added light keeps its own.", "One section, to set it apart.", "With one coloured element, no more."),
  "colour-isolate": c("A clear cut-out against a busy place.", "The performer keeps their colour, the room does not.", "One section or one line.", "Alone.", "either"),
  "relight-sweep": c("A close or medium shot with real shape in it; darker is better.", "A lamp crosses the scene in depth: cheek, then shoulder, then wall, with a shadow side.", "One pass per phrase, brightest on the downbeat.", "With haze. It is the quiet way to make a plain shot expensive.", "still"),
  "depth-haze": c("A wide or a street with near and far things.", "Air gathers with distance, in the colour of the background; the performer stays clear.", "Whole shots in intros, verses and bridges.", "With light shafts or a relight.", "either"),
  // graphics
  "kinetic-graffiti": c("Streets, walls, detail shots.", "The stroke is painted on the room, behind the body.", "One stroke per accent.", "With a rough grade.", "either"),
  "scribble-marks": c("Close details with nobody in them.", "Scratched into the film, not the scene.", "Every second beat for a bar.", "The form of kinetic graffiti for shots without a performer.", "either"),
  "telemetry-hud": c("A single moving performer or car.", "The box and numbers are measured from the real outline.", "Verses with short lines.", "With night vision. Not with lettering.", "moving"),
  "camcorder-hud": c("Handheld, behind the scenes, home rooms.", "Sits in the viewfinder.", "One section.", "With film finish or tape.", "either"),
  "night-surveillance": c("Dark exteriors, wide or from above.", "Changes the whole camera.", "Cutaways inside a verse.", "With telemetry.", "either"),
  "thermal-camera": c("A performer on a plain ground.", "The body is hot, the room is cold, from the cut-out and not from real heat.", "One bar.", "Alone.", "moving"),
  "laser-grid": c("Dark rooms with haze.", "Beams pass behind and in front; the grid bends over the body.", "Straight eighths or sixteenths in a drop.", "With smoke.", "still"),
  "graphic-collision": c("A clean outline and one strong colour.", "A slab of that colour drives in behind the body.", "The first beat of a bar.", "With type.", "either"),
  "cutout-collage": c("Medium shots, clear poses.", "Three cut-outs of the same person on paper, each with a shadow.", "Swaps on the beat.", "With torn or printed looks.", "either"),
  "wall-projection": c("A plain wall, door or shopfront that stays in view.", "The picture lies in the wall's perspective, takes the wall's texture, and people pass in front of it.", "Holds for a phrase; the words change on the bar.", "With a dark grade. It leaves when the wall leaves.", "either"),
  // 3d
  "scene-locked-type": c("A place with depth behind the performer; a camera that slides or walks.", "Solid letters stand in the solved scene, behind the body and behind anything nearer, with a shadow and the shot's light.", "On the title or the hook's first word, cut in hard.", "One word at a time. Clean shot after it.", "still"),
  "wallbreak-type": c("A wall behind the performer and a steady camera.", "The wall cracks first, then the letters come through it, still behind the body.", "The crack on the pickup, the word on the downbeat.", "Once per song part.", "still"),
  "chrome-orbit-rig": c("A medium shot with air round the performer.", "Metal goes behind the back and past the lens and reflects this room.", "Whole shot, turning with the bar.", "Not with other floating things.", "still"),
  "floating-objects": c("A calm medium or wide.", "Each piece has its own distance, focus and shadow side.", "Whole shot, slow.", "Not with weather.", "still"),
  "cash-fall": c("Medium or wide, looking up helps.", "Notes fall behind and in front, big and soft near the lens.", "A flex line or the hook.", "Alone; it is busy.", "either"),
  "grounded-object": c("A travelling camera, a clear stretch of floor.", "It stands on the solved floor with a contact shadow and a reflection; people nearer than it cover it, and its angle changes as the camera passes.", "There on the cut, for the whole shot.", "One object. No other 3D.", "still"),
  "true-camera-solve": c("A camera that travels through a place that holds still: a walk, a slide, an orbit.", "It finds where the camera was on every frame, so added things keep their place as it goes round them.", "All through the shot.", "It is under scene-locked lettering, objects on the floor and light held in a hand."),
  // environment
  "weather-rain": c("Night streets, exteriors.", WEATHER, "A whole section.", "With light shafts. Never indoors.", "either"),
  "weather-snow": c("Cold exteriors.", WEATHER, "A quiet section.", "With slow motion.", "still"),
  "weather-dust": c("Sunlight, windows, deserts.", WEATHER, "Verses.", "With light shafts.", "still"),
  "weather-petals": c("Gardens, love scenes, daylight.", WEATHER, "Choruses of a slow song.", "With a halo.", "still"),
  "weather-confetti": c("Parties, stages.", WEATHER, "The last hook.", "Alone; it fills the frame.", "moving"),
  "world-replacement": c("Medium shot, steady camera, clean outline.", WORLD, "A new section.", "Return to the same place at least once.", "either"),
  "set-extension": c("A locked wide of a building or street.", "Nothing yet.", "Not in use.", "Not in use."),
  "reality-tear": c("A performer with a wall or open air behind them.", "The opening is behind the body; its edge light falls on them.", "Opens over a build, shows the next place on the drop.", "The next shot is the place seen through it.", "still"),
  "gravity-defiance": c("Ground in frame, wide or medium.", "Pieces in the floor's own colour rise past the body.", "A build, highest on the drop.", "With a slow shot.", "still"),
  "environmental-destruction": c("A wall in view and a steady camera.", "Cracks stay fixed to the wall; pieces fall behind the body.", "The hit starts it, the bar finishes it.", "With debris, not with lettering.", "still"),
  "environment-melt": c("Straight lines in the background.", "Only the room runs down; the body stays whole.", "A long note or a breakdown.", "With a morph cut.", "still"),
  // transitions
  "whip-zoom-collision": c("Two shots that both move, or both centre a person.", "Aims from one performer to the next.", "On the downbeat, 8 to 12 frames.", "Loud sections. One in four cuts at most.", "moving"),
  "time-rip-stutter": c("Two contrasting shots.", "Bands of both shots hold and slip.", "On a fill.", "Not next to signal damage.", "either"),
  "liquid-lens-bridge": c("Two calm shots.", "One wave bends both pictures.", "A bar line in a slow part.", "Slow songs.", "still"),
  "reality-warp-tunnel": c("Shots with a centre: a road, a hall, a face.", "The old picture becomes the walls, the new one the exit.", "Into a drop.", "Once a song.", "moving"),
  "shatter-transition": c("A strong last frame.", "The old shot is the glass, the new one is already moving behind it.", "The downbeat of a loud part.", "Not beside another breaking effect.", "still"),
  "particle-transition": c("A calm shot with colour in it.", "Each grain keeps the colour it had.", "Out of a breakdown.", "Slow songs.", "still"),
  "dimensional-opening": c("Two different places.", "The old picture has a thickness and an edge that catches light.", "A new section.", "Once or twice a song.", "either"),
  "melt-morph-transition": c("Two shots framed alike.", "Matching shapes are poured into each other.", "A long note.", "Slow songs.", "still"),
  "prism-transition": c("Two bright shots.", "Each colour changes over at its own moment.", "A beat, on a riser.", "Not twice in a row.", "either"),
  "light-transition": c("Warm footage.", "A burn covers the change.", "The end of a phrase.", "With film finish.", "either"),
  "mask-transition": c("An outgoing shot with a clear outline.", "The next shot is seen inside the performer first.", "Over two beats into a section.", "Not next to a double exposure.", "still"),
  "collage-glitch": c("Two shots that look nothing alike, the second with a clear person.", "Pieces of the new shot are holes onto it, so they line up by themselves.", "Ends on the beat; the pieces change every other frame.", "Clean shots both sides.", "either"),
  "window-cascade": c("A shot with room on one side.", "Windows step in behind each other, then one takes over.", "One window to a beat.", "Not next to a split screen.", "either"),
  "figure-first": c("A calm next shot with a clear person.", "The person arrives before the place does.", "Over a bar of the quiet part.", "With slow motion and haze.", "still"),
  "silhouette-flash": c("A pose that reads as an outline.", "The body goes white and the cut hides in it.", "One accent, counted as a flash.", "Loud sections.", "still"),
  "light-reveal": c("A first shot with lights, fire or a bright sky in it.", "The shape is whatever is bright in the picture, so it is never the same twice.", "Over a bar of a quiet part.", "With slow motion.", "still"),
  "focus-handoff": c("Shots with lamps or city lights behind.", "Out on one shot, in on the next, one pull.", "Lands sharp on the bar line.", "Slow songs.", "still"),
  "ink-bloom": c("A calm shot with room beside the person.", "It starts on the side they are not on, so no face gets a blot.", "Over two bars' change.", "Not next to another liquid.", "still"),
  "smoke-transition": c("Dark or backlit shots.", "It rolls one way at one speed.", "The end of a phrase.", "With fog or haze already in the shot.", "either"),
  "dark-rise": c("Shots with one clear light.", "The darkest frame is a few frames long, never a second.", "The empty beat before a new part.", "Clean shots both sides.", "still"),
  "echo-handoff": c("One clear body that moves.", "Copies fall behind the way the body was going.", "Across a held note.", "Not next to clones.", "moving"),
  "portal-close": c("A first shot with one clear person.", "It closes on the person, with a shadow on what is behind.", "The last bar of a part.", "Once or twice a song.", "still"),
  "iris-portal": c("Something round or bright to open on: a moon, a lamp, a face.", "Opens a little, waits, then goes through.", "The camera goes through on the downbeat.", "Not next to another circle.", "either"),
  "figure-match": c("Two shots with people framed about the same size.", "The bodies are lined up before anything changes.", "On a snare or a bar line.", "Clean shots both sides.", "still"),
  "body-wipe": c("A person whose outline is clean.", "It crosses the way the shot is already moving.", "Fully across on the beat.", "Not twice in a row.", "moving"),
  "fly-through": c("A person with a room behind them.", "Near things pass faster than far ones.", "Through on the downbeat.", "With a speed ramp.", "moving"),
  "panel-shift": c("Any two shots; vertical shapes help.", "Columns leave in order, never all at once.", "One column to a hit.", "Near a split screen.", "either"),
  "frame-through": c("A shot with room beside the person.", "The frame is drawn first, filled second, entered third.", "Drawn on one beat, entered on the next.", "With small titles.", "still"),
  "split-open": c("Two shots that differ in light.", "The halves leave along the cut.", "The cut on the snare, open by the kick.", "Not beside a tear.", "either"),
  "film-strip": c("Any two shots.", "One roll, one stop.", "It stops on the beat.", "With film grain.", "either"),
  "mirror-turn": c("Two strong still frames.", "It turns once, with weight.", "Edge-on right on the beat.", "Not near other turns.", "still"),
  "light-sweep": c("Dark shots with shapes to catch the light.", "The light lands on the people too.", "Across on a riser.", "With shine or chrome.", "still"),
  "flare-wipe": c("Night shots with real lamps.", "It crosses once, brightest at the join.", "The upbeat into a new shot.", "Not near another flare.", "either"),
  "bevel-wipe": c("Any two shots.", "Three bands, a few frames apart.", "The last lands on the beat.", "With graphic titles.", "either"),
  "shutter-blades": c("Any two shots; posed ones best.", "Closed for a few frames only.", "Shut on the rest, open on the kick.", "With camera marks.", "still"),
  "freeze-lift": c("A pose with a clean outline.", "It lifts first, then the room changes.", "Freezes on the snare.", "With a title.", "still"),
  "facet-wipe": c("Bright or shiny shots.", "A wave from one side to the other.", "The wave ends on the beat.", "With shine.", "either"),
  "particle-build": c("A next shot with a clear shape.", "Grains slow down as they land.", "Whole on the downbeat.", "Not next to dust.", "still"),
  "reverse-snap": c("A shot with movement in it.", "Back, a stop, then away.", "The last beat before a hit.", "With a hard cut after.", "moving"),
  "whip-carry": c("Two shots that both move.", "It leaves the way it arrives.", "Settles on the beat.", "Change the direction every time.", "moving"),
  "crash-zoom": c("A face or a strong centre.", "In through one, out into the other.", "Lands on the kick.", "Clean shots both sides, once or twice a song.", "either"),
  "roll-over": c("Moving shots with no writing in them.", "One roll, one way.", "Upright on the beat.", "Once or twice a song.", "moving"),
  "light-burst": c("Shots with lamps, fire or a stage.", "It comes from the lights that are there.", "Full on the downbeat.", "Counted as a flash.", "either"),
  "datamosh": c("A next shot with strong movement.", "The new movement moves the old picture.", "A fill or a switch-up.", "Not next to another glitch.", "moving"),
  "pixel-sort": c("High contrast shots.", "Lines grow from what is bright.", "Over a fill.", "Not next to another glitch.", "either"),
  "scan-lock": c("Any two shots.", "Slips, slips more, locks.", "Locks on the beat.", "With camera marks.", "either"),
  "camera-matched-cut": c("Two shots whose cameras move the same way.", "The eye keeps moving, so the cut disappears.", "Any beat.", "Clean shots both sides. The best cut is the one nobody sees.", "moving"),
  // time
  "time-freeze": c("The top of a jump, a turn, a throw.", "The performer stops; the shot then catches up, so the next cut stays on time.", "Stops on the beat, lets go on the next bar.", "With hanging particles. Never on a sung line.", "moving"),
  "ghostframe-stutter": c("One clear gesture.", "Frames of the same move repeat.", "Rolls and ad-libs.", "Not on a sung line.", "moving"),
  "reverse-pull": c("Hair, cloth, smoke, falling things.", "The move is drawn back in.", "The last beat before a drop.", "Then a hard cut.", "moving"),
  "frame-skip": c("Dance, running.", "Movement turns choppy; nothing is added.", "Half-time bars.", "With a rough grade.", "moving"),
  "slow-time": c("Fast movement filmed cleanly.", "Bodies and cloth get weight.", "Ramps down into the note and back up on the beat.", "With almost anything quiet.", "moving"),
  "dolly-zoom": c("A performer who stays in place, with a room behind them.", "They keep their size while the room swells or falls away.", "Runs through a build and stops on the drop.", "Alone. One in a song, two at most.", "still"),
  "rack-focus": c("Something near and something far in the same shot.", "Focus travels by real distance: hand, face, then the room.", "Moves on a word or a snare.", "With haze. A quiet shot's best friend.", "still"),
  "suspended-motes": c("Dark or back-lit, calm.", WEATHER, "Breakdowns.", "With slow motion.", "still"),
  "suspended-water": c("Calm close or medium.", "Each drop shows the room upside down; none hangs over the face.", "A held breath in the song.", "With a freeze.", "still"),
  "silk-drift": c("A calm performer with space round them.", "Cloth folds behind and in front, never over the face.", "Slow verses.", "With a halo or haze.", "still"),
  "double-exposure": c("A clear outline and a second shot with no face in it.", "The second picture plays inside the body.", "A line about somewhere or someone else.", "Not next to a mask cut.", "still"),
  "soft-exposure": c("Two calm shots.", "Two pictures breathe over each other.", "Bridges.", "Slow songs.", "still"),
  "ai-interpolation": c("Any slow shot.", "Nothing yet.", "Not in use.", "Not in use."),
  // invisible
  "clean-plate": c("A performer who walks through, camera steady.", "The person is taken out and the wall behind them put back from other moments.", "An empty room on an empty bar.", "Before or after the same shot with them in it.", "moving"),
  "light-match-finish": c("Anything with an added element.", "Added things take this shot's light, colour and grain, and light wraps the body's edge.", "All through the shot.", "It is under every added element."),
  "object-removal": c("A small thing on a plain background.", "It is followed through the shot and the background closes over it.", "The whole shot; nobody should notice.", "Under everything else."),
  "reflection-correction": c("Mirrors and glass.", "Nothing yet.", "Not in use.", "Not in use."),
};

/** Techniques that are one idea in two forms. The planner counts them as one, so a film does not repeat itself under two names. */
const ONE_IDEA: string[][] = [
  ["shockwave-punch-in", "shockwave-ring", "body-impact"],
  ["impact-flash-collision", "silhouette-flash"],
  ["liquid-chrome", "chrome-body"],
  ["kinetic-graffiti", "scribble-marks"],
  ["phantom-afterimage", "motion-echo", "neon-trails"],
  ["fireline-orbit", "elemental-overdrive"],
  ["liquid-refraction", "glass-ripple", "environment-melt"],
  ["prism-dispersion", "rgb-separation"],
  ["ember-pass", "weather-dust", "suspended-motes"],
  ["world-replacement", "impossible-place"],
  ["clone-composite", "army-of-one"],
  ["chrome-orbit-rig", "floating-objects"],
  ["double-exposure", "soft-exposure"],
  ["night-surveillance", "thermal-camera"],
];
const IDEA = new Map(ONE_IDEA.flatMap((g) => g.map((id) => [id, g[0]] as const)));
export const ideaOf = (id: string): string => IDEA.get(id) ?? id;

export interface Execution {
  does: string;
  when: string;
  footage: string;
  /** Tracking and measurements, each with what the footage must give it. */
  tracking: { name: string; needs: string }[];
  acts: string;
  /** Depth, light, shadow and occlusion: only what its code really does. */
  depth: string;
  time: string;
  mix: string;
  /** What draws it. */
  method: string;
  status: VfxTechnique["status"];
  limit?: string;
}

const TRACKERS: Capability[] = ["camera-solve", "planar-track", "joint-track", "point-track", "camera-direction", "scene-lock", "cut-out", "depth-map", "floor-plane", "face-find", "motion-read", "clean-plate"];
const DEPTH: Capability[] = ["depth-map", "surface-light", "floor-plane", "cut-out", "scene-light", "particles"];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Everything an editor needs to execute it. The tracking, depth and method lines are read from the code that draws it. */
export function executionOf(id: string): Execution | null {
  const t = techniqueById(id);
  const k = CRAFT[id];
  if (!t || !k) return null;
  const uses = readsOf(t);
  const depth = DEPTH.filter((x) => uses.includes(x)).map((x) => CAPABILITY[x].gives);
  const made = [...t.effects.map((e) => e.id), ...(t.joins ?? [])];
  return {
    does: `${t.what} ${t.how}`, when: `${t.when} Avoid: ${t.avoid}`, footage: k.footage,
    tracking: TRACKERS.filter((x) => uses.includes(x)).map((x) => ({ name: CAPABILITY[x].name, needs: CAPABILITY[x].footage })),
    acts: k.acts, depth: depth.length ? `${cap(depth.join("; "))}.` : "It sits in the lens or the film, over the whole picture.",
    time: k.time, mix: k.mix,
    method: made.length ? `${uses.length ? cap(uses.map((x) => CAPABILITY[x].name).join(", ")) : "Drawn straight onto the picture"} (${made.join(" + ")}).` : t.status === "not-yet" ? "Nothing on this PC does it." : "Part of the editor itself, not a separate effect.",
    status: t.status, ...(t.limit ? { limit: t.limit } : {}),
  };
}

/**
 * The library as an instruction sheet for a planner that is a language model:
 * ids it may name, with the footage, timing and combining rule beside each. Only
 * what can be rendered is in it, so an answer is always something executable.
 */
export const craftMenu = (ids?: string[]): string =>
  TECHNIQUES.filter((t) => t.status !== "not-yet" && (t.effects.length || t.joins?.length) && (!ids || ids.includes(t.id)))
    .map((t) => `- ${t.id}: ${t.what} Footage: ${CRAFT[t.id].footage} Timing: ${CRAFT[t.id].time} Combine: ${CRAFT[t.id].mix}`).join("\n");
