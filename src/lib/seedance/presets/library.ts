// ---------------------------------------------------------------------------
// The built-in style list, and the retired first eight.
//
// Each one was built by studying how working music-video directors use the
// grammar — lens, light, rhythm, the relationship between the cut and the
// music — and writing down the PRINCIPLE, never a shot. The references say
// whose work was studied and what was taken; nothing here reproduces a
// signature composition, character or video.
//
// Every technique id below is a real catalog id (fx/catalog.ts) — library.test
// fails on a typo — and every "post" one is rendered for real by the bridge.
// ---------------------------------------------------------------------------

import { VFX_STYLES } from "../vfx/styles";
import { DIRECTOR_STYLES } from "./directors";
import type { DirectorPreset } from "./types";

const CREATED = "2026-12-02";
const base = { version: 1, createdAt: CREATED, status: "approved" as const, history: [], tests: [] };

/** The first eight, written by hand (2026-12-02). */
/**
 * RETIRED 2026-12-27. The first eight, generic, editing styles. The 30 VFX
 * editing styles (vfx/styles.ts) took their place on the wall, by the owner's
 * order. They are offered nowhere; they stay readable by id only so a project
 * or a mix saved with one still opens and re-renders the way it was made.
 */
export const RETIRED_PRESETS: DirectorPreset[] = [
  {
    ...base,
    id: "larger-than-life",
    name: "Larger Than Life",
    tagline: "Big lens, big colour, the artist as monument",
    description:
      "A bold, artist-first treatment. Ultra-wide glass close to the performer so they dominate the frame, saturated "
      + "colour fields, glossy light and a camera that never sits still. Verses ride long confident performance takes; "
      + "the hook opens up into a fast montage; drops freeze the artist mid-gesture and snap back at full speed.",
    category: "genre",
    genres: ["rap", "hip-hop", "trap", "pop-rap"],
    moods: ["confident", "triumphant", "flex", "anthemic"],
    references: [
      { who: "Hype Williams", principle: "Wide-angle and selective fisheye close to the subject makes the performer monumental; saturated colour fields as set design." },
      { who: "Dave Meyers", principle: "One bold visual idea per section, executed cleanly; colour as concept rather than decoration." },
      { who: "Director X", principle: "Performance framed with total clarity — the artist always readable, the camera moving around them, not across them." },
    ],
    visual: {
      concept: "The artist as the largest thing in the world: low, wide, close, glossy.",
      renderingStyles: ["cinematic-realism", "photoreal", "stylized-3d"],
      palette: ["#0b0b12", "#ff2e63", "#08d9d6", "#f9ed69", "#ffffff"],
      lighting: "hard glossy key with saturated coloured rim lights, seamless coloured backdrops, specular highlights",
      camera: "low angles, ultra-wide lenses inches from the performer, sweeping push-ins and orbits",
      lens: "14–18mm wide primes, occasional fisheye",
      setDesign: "graphic, clean, colour-blocked spaces built for the artist — scale over clutter",
    },
    composition: {
      mix: { performance: 5, "b-roll": 2, lifestyle: 2, luxury: 1, choreography: 1, environment: 1 },
      performanceShare: 0.55,
      bySection: {
        intro: ["environment", "b-roll"],
        verse: ["performance", "lifestyle", "b-roll"],
        "pre-chorus": ["performance"],
        chorus: ["performance", "choreography", "lifestyle"],
        bridge: ["b-roll", "environment"],
        outro: ["performance", "environment"],
      },
    },
    editing: {
      pacing: {
        intro: { barsPerCut: [2, 4], hold: 0.3 },
        verse: { barsPerCut: [2, 4], hold: 0.25 },
        "pre-chorus": { barsPerCut: [1, 2], hold: 0 },
        chorus: { barsPerCut: [0.5, 2], hold: 0 },
        bridge: { barsPerCut: [4, 8], hold: 0.5 },
        outro: { barsPerCut: [2, 4], hold: 0.4 },
      },
      accentsPerMinute: 6,
      beatBursts: true,
      jumpCuts: 0.1,
      flashCuts: 0.05,
      crossCut: false,
    },
    sync: { phrase: 0.85, drop: ["slowmo-snap", "performance-explode", "rapid-montage"] },
    transitions: {
      share: 0.2,
      palette: [{ id: "whip-pan", weight: 3 }, { id: "zoom-in", weight: 3 }, { id: "flash-white", weight: 1 }],
      sectionChange: [{ id: "zoom-in", weight: 2 }, { id: "whip-pan", weight: 2 }],
    },
    vfx: {
      accents: [{ id: "punch-in", weight: 4 }, { id: "freeze-frame", weight: 2 }, { id: "camera-shake", weight: 1 }],
      treatments: [{ id: "fisheye", weight: 2 }, { id: "motion-trail", weight: 1 }],
      intensity: 0.65,
    },
    overlays: [{ id: "vignette", intensity: 0.35 }, { id: "letterbox", intensity: 1, sections: ["intro", "bridge"] }],
    grade: { stack: [{ id: "high-saturation", intensity: 0.6 }, { id: "cinematic-contrast", intensity: 0.5 }], shifts: { bridge: [{ id: "desaturated", intensity: 0.5 }] } },
    camera: { post: [{ id: "slow-push", weight: 3 }, { id: "punch-in", weight: 2 }, { id: "fisheye", weight: 1 }], shoot: ["wide-angle", "orbit"] },
    motion: { slowMotionIn: ["bridge"], rampOnAccents: true, freezeOnAccents: true, stutter: false, reverse: false },
    typography: { mode: "title-only", style: "kinetic-slide" },
    lyrics: {
      approach: "Read the song for its stance — what the artist claims, overcomes or is proving. Show that stance in how the artist owns space, not in props.",
      literal: 0.15,
      contrast: false,
    },
    guidance: {
      use: ["Fisheye only on the performer's biggest lines", "Montage only in the hook and the drop", "Let a verse breathe on one strong take"],
      avoid: ["Fisheye on every shot", "Shake on every kick", "Cutting away from the artist on their best line"],
      cliches: ["stacks of cash", "luxury cars as wallpaper", "jewellery close-ups", "strip-club set"],
    },
  },
  {
    ...base,
    id: "raw-kinetic",
    name: "Raw Kinetic",
    tagline: "Street-film grit with a controlled pulse",
    description:
      "A gritty, energetic modern street-film. Handheld drift on everything, hard contrast, grain and texture, jump cuts "
      + "that remove time on the snares, freeze-frame and flash-frame accents used like punctuation — always controlled, "
      + "never a seizure. Split screens let two moments argue with each other.",
    category: "genre",
    genres: ["underground rap", "drill", "grime", "punk rap", "boom bap"],
    moods: ["gritty", "restless", "defiant", "raw"],
    references: [
      { who: "Cole Bennett", principle: "Low-budget energy turned into style: playful hard cuts and graphic accents that ride the flow." },
      { who: "Jonas Åkerlund", principle: "Hyperkinetic editing that still has a spine — the chaos is planned around a few anchoring shots." },
      { who: "Spike Jonze", principle: "Handheld immediacy and real places; a single idea committed to completely." },
    ],
    visual: {
      concept: "It looks found and feels urgent — real places, real light, a camera running with the crew.",
      renderingStyles: ["photoreal", "cinematic-realism"],
      palette: ["#0d0d0d", "#e8e2d0", "#c1121f", "#6c757d"],
      lighting: "available light, streetlamps, phone torches, hard practicals; deep shadows allowed",
      camera: "handheld, close, moving with the subject; snap pans; occasional static wide for contrast",
      lens: "24–35mm, some 50mm for close faces",
      setDesign: "stairwells, rooftops, corner shops, car parks — specific, lived-in, never a generic 'hood'",
    },
    composition: {
      mix: { performance: 5, lifestyle: 3, "b-roll": 2, environment: 2, narrative: 1 },
      performanceShare: 0.6,
      bySection: { intro: ["environment"], verse: ["performance", "lifestyle"], chorus: ["performance", "lifestyle"], bridge: ["narrative", "b-roll"], outro: ["environment"] },
    },
    editing: {
      pacing: {
        intro: { barsPerCut: [1, 2], hold: 0.2 },
        verse: { barsPerCut: [1, 2], hold: 0.15 },
        chorus: { barsPerCut: [0.5, 1], hold: 0 },
        bridge: { barsPerCut: [2, 4], hold: 0.4 },
        outro: { barsPerCut: [2, 4], hold: 0.3 },
      },
      accentsPerMinute: 10,
      beatBursts: true,
      jumpCuts: 0.35,
      flashCuts: 0.15,
      crossCut: true,
    },
    sync: { phrase: 0.6, drop: ["hard-hold", "glitch-tear", "rapid-montage"] },
    transitions: { share: 0.08, palette: [{ id: "swish-pan", weight: 2 }, { id: "glitch-cut", weight: 1 }], sectionChange: [{ id: "flash-white", weight: 1 }, { id: "glitch-cut", weight: 1 }] },
    vfx: {
      accents: [{ id: "freeze-frame", weight: 3 }, { id: "flash-frame", weight: 2 }, { id: "rgb-split", weight: 2 }, { id: "glitch", weight: 1 }],
      treatments: [{ id: "handheld-drift", weight: 4 }, { id: "frame-skip", weight: 1 }],
      intensity: 0.55,
    },
    overlays: [{ id: "film-grain", intensity: 0.55 }, { id: "split-screen", intensity: 1, sections: ["chorus"] }],
    grade: { stack: [{ id: "cinematic-contrast", intensity: 0.8 }, { id: "desaturated", intensity: 0.35 }], shifts: { bridge: [{ id: "bw-contrast", intensity: 1 }] } },
    camera: { post: [{ id: "handheld-drift", weight: 4 }, { id: "punch-in", weight: 2 }, { id: "camera-shake", weight: 1 }], shoot: ["wide-angle"] },
    motion: { slowMotionIn: [], rampOnAccents: false, freezeOnAccents: true, stutter: true, reverse: false },
    typography: { mode: "key-lines", style: "kinetic-slide" },
    lyrics: {
      approach: "Find the pressure under the bars — what the artist is up against. Show the world causing it and the artist moving through it.",
      literal: 0.2,
      contrast: true,
    },
    guidance: {
      use: ["Jump cuts on snares inside a verse take", "Freeze on the punchline, not on every line", "One static wide per verse to reset the eye"],
      avoid: ["Glitch on every transition", "Flash frames in a row", "Grain so heavy it reads as a filter"],
      cliches: ["masked crews posing by a car", "guns", "police-tape imagery", "cash fans"],
    },
  },
  {
    ...base,
    id: "velvet-noir",
    name: "Velvet Noir",
    tagline: "Rich blacks, slow light, intimate glamour",
    description:
      "Polished and atmospheric. Deep blacks with warm highlights that bloom, slow gliding camera, reflections and "
      + "double exposures that let two moments share one frame. Performance is chosen carefully — fewer, better takes — "
      + "and cuts are soft, motivated and unhurried.",
    category: "genre",
    genres: ["r&b", "neo-soul", "alt r&b", "slow jam"],
    moods: ["sensual", "longing", "intimate", "melancholy"],
    references: [
      { who: "Melina Matsoukas", principle: "Fashion and colour treated as storytelling; specific cultural detail makes glamour feel true." },
      { who: "Nabil Elderkin", principle: "Intimacy through stillness — natural light, soft focus, the camera close and patient." },
      { who: "Director X", principle: "Moody stylised lighting that still keeps the performer luminous and central." },
    ],
    visual: {
      concept: "Night, skin and reflections: everything glows a little and nothing is in a hurry.",
      renderingStyles: ["cinematic-realism", "photoreal"],
      palette: ["#07070a", "#3d1f2b", "#b5838d", "#e5989b", "#ffd6a5"],
      lighting: "low-key, warm practicals, soft wraparound key on skin, reflections in glass and water, haze",
      camera: "slow dolly and slider moves, gentle orbits, long lenses through foreground glass",
      lens: "50–85mm, shallow focus",
      setDesign: "hotel rooms, glass, silk, rain on windows, mirrored hallways — textures that hold light",
    },
    composition: {
      mix: { performance: 4, "b-roll": 3, narrative: 2, lifestyle: 2, choreography: 1 },
      performanceShare: 0.45,
      bySection: { intro: ["b-roll"], verse: ["narrative", "performance"], chorus: ["performance", "choreography"], bridge: ["b-roll", "narrative"], outro: ["b-roll"] },
    },
    editing: {
      pacing: {
        intro: { barsPerCut: [4, 8], hold: 0.6 },
        verse: { barsPerCut: [2, 4], hold: 0.4 },
        "pre-chorus": { barsPerCut: [2, 2], hold: 0.2 },
        chorus: { barsPerCut: [1, 2], hold: 0.1 },
        bridge: { barsPerCut: [4, 8], hold: 0.6 },
        outro: { barsPerCut: [4, 8], hold: 0.7 },
      },
      accentsPerMinute: 3,
      beatBursts: false,
      jumpCuts: 0,
      flashCuts: 0,
      crossCut: true,
    },
    sync: { phrase: 0.95, drop: ["hard-hold", "slowmo-snap"] },
    transitions: {
      share: 0.35,
      palette: [{ id: "dissolve", weight: 4 }, { id: "morph-dissolve", weight: 2 }, { id: "light-leak-in", weight: 2 }, { id: "blur-through", weight: 1 }],
      sectionChange: [{ id: "dissolve", weight: 3 }, { id: "dip-black", weight: 1 }],
    },
    vfx: { accents: [{ id: "slow-push", weight: 2 }], treatments: [{ id: "motion-trail", weight: 2 }, { id: "frame-blend", weight: 1 }], intensity: 0.4 },
    overlays: [{ id: "film-grain", intensity: 0.25 }, { id: "double-exposure", intensity: 0.4, sections: ["bridge", "intro"] }, { id: "vignette", intensity: 0.45 }],
    grade: { stack: [{ id: "film-emulation", intensity: 0.6 }, { id: "bloom", intensity: 0.45 }, { id: "warm", intensity: 0.3 }], shifts: {} },
    camera: { post: [{ id: "slow-push", weight: 4 }, { id: "handheld-drift", weight: 1 }], shoot: ["orbit"] },
    motion: { slowMotionIn: ["intro", "bridge", "outro"], rampOnAccents: false, freezeOnAccents: false, stutter: false, reverse: false },
    typography: { mode: "none", style: "lyric-line" },
    lyrics: {
      approach: "Find the relationship the song is about and the distance in it — who wants, who withholds. Carry it in glances, space between bodies, and light.",
      literal: 0.1,
      contrast: true,
    },
    guidance: {
      use: ["Double exposure where memory and present overlap", "Hold a beautiful shot longer than feels safe", "Cut on breaths and phrase ends, not drums"],
      avoid: ["Any glitch", "Shake", "Cutting faster than two bars outside the chorus"],
      cliches: ["rose petals on a bed", "champagne pour close-up", "bathtub with candles"],
    },
  },
  {
    ...base,
    id: "afterhours-pulse",
    name: "Afterhours Pulse",
    tagline: "Light as rhythm, without the seizure",
    description:
      "A rhythmic electronic treatment built from light: strobing practicals, light trails, repeating motifs that come "
      + "back changed. Builds tighten the cut and the grade; drops transform the scene. Beat-synced effects appear in "
      + "short controlled bursts only — the whole video never pulses on every beat, and the flash budget is enforced.",
    category: "genre",
    genres: ["house", "techno", "edm", "deep house", "dance"],
    moods: ["euphoric", "hypnotic", "nocturnal", "driving"],
    references: [
      { who: "Michel Gondry", principle: "Map distinct musical layers to distinct visual elements so the picture plays the arrangement." },
      { who: "Chris Cunningham", principle: "Precision sync on a few chosen hits is more powerful than reacting to all of them." },
      { who: "Jonas Åkerlund", principle: "Escalation: each return of the drop gets a stronger version of the same idea." },
    ],
    visual: {
      concept: "A night that loops and evolves — the same motifs return each drop, transformed.",
      renderingStyles: ["cinematic-realism", "stylized-3d", "surreal-illustration"],
      palette: ["#05010f", "#7b2ff7", "#00f5d4", "#f15bb5", "#fee440"],
      lighting: "practical LEDs, lasers through haze, moving heads, neon tubes; light IS the set",
      camera: "steady gliding moves, slow orbits, then locked-off frames for the drop",
      lens: "24–35mm wide, long exposures for trails",
      setDesign: "clubs, tunnels, car parks, empty motorways at night, geometric light installations",
    },
    composition: {
      mix: { abstract: 3, choreography: 3, concert: 2, environment: 2, performance: 1, surreal: 1 },
      performanceShare: 0.2,
      bySection: { intro: ["environment", "abstract"], build: ["choreography", "environment"], drop: ["concert", "choreography", "abstract"], breakdown: ["abstract", "environment"], outro: ["environment"] },
    },
    editing: {
      pacing: {
        intro: { barsPerCut: [4, 8], hold: 0.5 },
        build: { barsPerCut: [1, 2], hold: 0 },
        drop: { barsPerCut: [0.5, 2], hold: 0.1 },
        breakdown: { barsPerCut: [4, 8], hold: 0.6 },
        outro: { barsPerCut: [4, 8], hold: 0.5 },
        verse: { barsPerCut: [2, 4], hold: 0.3 },
        chorus: { barsPerCut: [1, 2], hold: 0.1 },
      },
      accentsPerMinute: 8,
      beatBursts: true,
      jumpCuts: 0,
      flashCuts: 0.05,
      crossCut: false,
    },
    sync: { phrase: 1, drop: ["scene-transform", "light-burst", "rapid-montage"] },
    transitions: {
      share: 0.25,
      palette: [{ id: "light-leak-in", weight: 2 }, { id: "iris", weight: 1 }, { id: "zoom-in", weight: 2 }, { id: "slice", weight: 1 }],
      sectionChange: [{ id: "flash-white", weight: 2 }, { id: "zoom-in", weight: 1 }],
    },
    vfx: {
      accents: [{ id: "light-burst", weight: 2 }, { id: "strobe", weight: 1 }, { id: "punch-in", weight: 2 }],
      treatments: [{ id: "motion-trail", weight: 3 }, { id: "kaleidoscope", weight: 1 }, { id: "feedback", weight: 1 }],
      intensity: 0.6,
    },
    overlays: [{ id: "light-leak", intensity: 0.35, sections: ["build", "breakdown"] }, { id: "vignette", intensity: 0.3 }],
    grade: { stack: [{ id: "neon", intensity: 0.6 }, { id: "bloom", intensity: 0.4 }], shifts: { breakdown: [{ id: "cold", intensity: 0.5 }] } },
    camera: { post: [{ id: "slow-push", weight: 3 }, { id: "punch-in", weight: 1 }], shoot: ["light-streaks", "volumetric-light"] },
    motion: { slowMotionIn: ["breakdown"], rampOnAccents: true, freezeOnAccents: false, stutter: true, reverse: true },
    typography: { mode: "none", style: "kinetic-slide" },
    lyrics: {
      approach: "Most of the meaning is in the arrangement. If there are words, treat them as a mantra — one motif that returns and evolves each drop.",
      literal: 0.05,
      contrast: false,
    },
    guidance: {
      use: ["Strobe only in 1–2 bar bursts inside a drop", "Return to the same motif each drop, changed", "Hold during breakdowns"],
      avoid: ["Pulsing on every beat for a whole section", "Flash transitions on consecutive cuts", "Kaleidoscope for more than 4 bars"],
      cliches: ["generic crowd with hands in the air", "DJ hands on decks close-up", "lens flares on everything"],
    },
  },
  {
    ...base,
    id: "surreal-frequency",
    name: "Surreal Frequency",
    tagline: "Impossible places that obey the music",
    description:
      "Experimental and dreamlike. Environments morph, the camera moves where no rig could go, feedback and double "
      + "exposure blur memory into the present. Montage is free-form but always returns to a motif so it never becomes "
      + "a screensaver.",
    category: "experimental",
    genres: ["electronic", "experimental", "ambient", "art pop", "psychedelic"],
    moods: ["dreamlike", "uncanny", "transcendent", "strange"],
    references: [
      { who: "Michel Gondry", principle: "Handmade impossibility: the trick is visible and charming rather than hidden." },
      { who: "Chris Cunningham", principle: "The uncanny comes from precision — wrongness that is exactly in time." },
      { who: "Floria Sigismondi", principle: "Altered time and decayed texture make a familiar space feel haunted." },
    ],
    visual: {
      concept: "A dream with rules: every impossible thing behaves consistently and lands on the music.",
      renderingStyles: ["surreal-illustration", "cinematic-realism", "stylized-3d"],
      palette: ["#0f0e17", "#ff8906", "#f25f4c", "#e53170", "#a7a9be"],
      lighting: "sourceless glow, eclipses, light that changes colour with the section",
      camera: "impossible continuous moves, scale shifts, passing through surfaces",
      lens: "anything — but consistent within a section",
      setDesign: "familiar rooms that are subtly wrong; landscapes that fold; architecture without gravity",
    },
    composition: {
      mix: { surreal: 4, abstract: 3, environment: 2, narrative: 2, performance: 1 },
      performanceShare: 0.2,
      bySection: { intro: ["surreal", "environment"], verse: ["narrative", "surreal"], chorus: ["surreal", "performance"], drop: ["abstract", "surreal"], bridge: ["abstract"], outro: ["environment"] },
    },
    editing: {
      pacing: {
        intro: { barsPerCut: [4, 8], hold: 0.7 },
        verse: { barsPerCut: [2, 4], hold: 0.4 },
        chorus: { barsPerCut: [1, 2], hold: 0.2 },
        drop: { barsPerCut: [0.5, 1], hold: 0.1 },
        bridge: { barsPerCut: [4, 8], hold: 0.6 },
        outro: { barsPerCut: [4, 8], hold: 0.6 },
      },
      accentsPerMinute: 5,
      beatBursts: false,
      jumpCuts: 0,
      flashCuts: 0,
      crossCut: true,
    },
    sync: { phrase: 0.9, drop: ["scene-transform", "rapid-montage"] },
    transitions: {
      share: 0.45,
      palette: [{ id: "morph-dissolve", weight: 3 }, { id: "iris", weight: 1 }, { id: "radial-wipe", weight: 1 }, { id: "blur-through", weight: 2 }],
      sectionChange: [{ id: "morph-dissolve", weight: 2 }, { id: "dissolve", weight: 1 }],
    },
    vfx: {
      accents: [{ id: "reverse", weight: 1 }, { id: "slow-push", weight: 2 }],
      treatments: [{ id: "feedback", weight: 2 }, { id: "mirror", weight: 2 }, { id: "kaleidoscope", weight: 1 }, { id: "motion-trail", weight: 2 }],
      intensity: 0.6,
    },
    overlays: [{ id: "double-exposure", intensity: 0.45, sections: ["verse", "bridge"] }, { id: "film-grain", intensity: 0.2 }],
    grade: { stack: [{ id: "film-emulation", intensity: 0.5 }, { id: "halation", intensity: 0.4 }], shifts: { bridge: [{ id: "monochrome", intensity: 0.7 }] } },
    camera: { post: [{ id: "slow-push", weight: 3 }, { id: "lens-distortion", weight: 1 }], shoot: ["impossible-move", "scene-transformation", "liquid-distortion"] },
    motion: { slowMotionIn: ["intro", "bridge"], rampOnAccents: true, freezeOnAccents: false, stutter: false, reverse: true },
    typography: { mode: "none", style: "lyric-line" },
    lyrics: {
      approach: "Treat the words as dream logic: find the one image that recurs or the feeling under it, and let the world transform around that.",
      literal: 0.1,
      contrast: true,
    },
    guidance: {
      use: ["One consistent rule per section (gravity flips, rooms loop)", "A motif that returns", "Transformation on the drop"],
      avoid: ["Random unrelated surreal images", "Effects stacked until the image is mush", "Kaleidoscope on faces"],
      cliches: ["melting clocks", "floating whales", "galaxy skies as a default backdrop"],
    },
  },
  {
    ...base,
    id: "cinematic-story",
    name: "Cinematic Story",
    tagline: "A short film the song narrates",
    description:
      "Emotion first. A small story with real characters and continuity, natural light, authentic places, restrained "
      + "colour. Match cuts tie time and memory together; slow motion is saved for the moment it matters; the "
      + "performance is woven in as the narrator, not the whole film.",
    category: "genre",
    genres: ["country", "americana", "folk", "singer-songwriter", "ballad"],
    moods: ["nostalgic", "heartfelt", "bittersweet", "hopeful"],
    references: [
      { who: "Trey Fanjoy", principle: "Narrative clarity: one relationship, one arc, told in scenes the audience can follow without words." },
      { who: "Nashville narrative tradition", principle: "Performance as narrator — cut to the singer at the emotional turns, not on every line." },
      { who: "Anton Corbijn", principle: "Restraint: a still frame and a real face carry more than movement." },
    ],
    visual: {
      concept: "Real people in a real place across a stretch of time; the song is their memory.",
      renderingStyles: ["cinematic-realism", "photoreal", "hand-drawn"],
      palette: ["#1b1b1b", "#7f5539", "#b08968", "#ddb892", "#ede0d4"],
      lighting: "natural window light, practicals at night, golden hour only where the story earns it",
      camera: "composed, mostly still or slow; handheld only in emotional peaks",
      lens: "35–50mm, natural perspective",
      setDesign: "specific authentic locations — kitchens, small-town streets, workplaces — with props that mean something",
    },
    composition: {
      mix: { narrative: 5, performance: 2, environment: 2, lifestyle: 2 },
      performanceShare: 0.3,
      bySection: { intro: ["environment", "narrative"], verse: ["narrative"], chorus: ["narrative", "performance"], bridge: ["narrative"], outro: ["environment", "narrative"] },
    },
    editing: {
      pacing: {
        intro: { barsPerCut: [4, 8], hold: 0.5 },
        verse: { barsPerCut: [2, 4], hold: 0.35 },
        chorus: { barsPerCut: [2, 2], hold: 0.15 },
        bridge: { barsPerCut: [2, 4], hold: 0.4 },
        outro: { barsPerCut: [4, 8], hold: 0.6 },
      },
      accentsPerMinute: 2,
      beatBursts: false,
      jumpCuts: 0,
      flashCuts: 0,
      crossCut: true,
    },
    sync: { phrase: 1, drop: ["slowmo-snap", "hard-hold"] },
    transitions: { share: 0.2, palette: [{ id: "dissolve", weight: 3 }, { id: "dip-black", weight: 1 }], sectionChange: [{ id: "dissolve", weight: 2 }, { id: "dip-black", weight: 1 }] },
    vfx: { accents: [{ id: "slow-push", weight: 2 }], treatments: [], intensity: 0.2 },
    overlays: [{ id: "film-grain", intensity: 0.3 }, { id: "letterbox", intensity: 1 }],
    grade: { stack: [{ id: "film-emulation", intensity: 0.55 }, { id: "warm", intensity: 0.25 }], shifts: { bridge: [{ id: "desaturated", intensity: 0.4 }] } },
    camera: { post: [{ id: "slow-push", weight: 3 }], shoot: [] },
    motion: { slowMotionIn: ["bridge"], rampOnAccents: false, freezeOnAccents: false, stutter: false, reverse: false },
    typography: { mode: "title-only", style: "lyric-line" },
    lyrics: {
      approach: "Find the story the song tells or implies — who, where, what changed. Build a narrative with continuity; show key lines through action, let others play under scenes.",
      literal: 0.3,
      contrast: true,
    },
    guidance: {
      use: ["Match cut across time (young/old, then/now)", "One slow-motion moment, the emotional peak", "Keep characters, wardrobe and places consistent"],
      avoid: ["Effects of any kind beyond grain and grade", "Fast montage", "Performance on every chorus line"],
      cliches: ["pickup truck on a dirt road by default", "sunset silhouettes every chorus", "cowboy hats as costume", "American flag waving"],
    },
  },
  {
    ...base,
    id: "live-wire",
    name: "Live Wire",
    tagline: "Sweat, steel and hard light",
    description:
      "A high-energy performance film. Industrial light and hard shadow, aggressive camera, hard cuts on the snare, "
      + "flash-frame and glitch accents rationed for the biggest hits, film texture over everything. The band is the "
      + "subject; cutaways are short and loud.",
    category: "genre",
    genres: ["rock", "metal", "punk", "alt-rock", "hardcore"],
    moods: ["aggressive", "cathartic", "loud", "rebellious"],
    references: [
      { who: "Floria Sigismondi", principle: "Undercranked, jerky time and decayed textures make performance feel dangerous." },
      { who: "Anton Corbijn", principle: "Stark contrast and iconic framing make a band look like a photograph that moves." },
      { who: "Jonas Åkerlund", principle: "Relentless performance montage built from many angles of the same take." },
      { who: "Mark Romanek", principle: "Precise art direction keeps chaos readable." },
    ],
    visual: {
      concept: "The performance as an event: hot light, cold steel, bodies moving.",
      renderingStyles: ["cinematic-realism", "photoreal"],
      palette: ["#0a0a0a", "#d00000", "#ffba08", "#e5e5e5"],
      lighting: "hard backlight through smoke, sodium and tungsten practicals, strobes on the kit, deep shadow",
      camera: "aggressive handheld close-ups, snap zooms, low angles on the drums",
      lens: "18–35mm close, long lens for crowd",
      setDesign: "warehouses, rehearsal rooms, underpasses, stages with real gear",
    },
    composition: {
      mix: { performance: 6, concert: 3, "b-roll": 1, action: 1 },
      performanceShare: 0.75,
      bySection: { intro: ["b-roll", "performance"], verse: ["performance"], chorus: ["concert", "performance"], bridge: ["action", "b-roll"], breakdown: ["performance"], outro: ["concert"] },
    },
    editing: {
      pacing: {
        intro: { barsPerCut: [2, 4], hold: 0.3 },
        verse: { barsPerCut: [1, 2], hold: 0.1 },
        chorus: { barsPerCut: [0.5, 1], hold: 0 },
        bridge: { barsPerCut: [2, 4], hold: 0.3 },
        breakdown: { barsPerCut: [1, 2], hold: 0.2 },
        outro: { barsPerCut: [1, 2], hold: 0.2 },
      },
      accentsPerMinute: 9,
      beatBursts: true,
      jumpCuts: 0.25,
      flashCuts: 0.2,
      crossCut: false,
    },
    sync: { phrase: 0.7, drop: ["performance-explode", "glitch-tear", "rapid-montage"] },
    transitions: { share: 0.08, palette: [{ id: "flash-white", weight: 1 }, { id: "glitch-cut", weight: 1 }], sectionChange: [{ id: "flash-white", weight: 1 }] },
    vfx: {
      accents: [{ id: "flash-frame", weight: 2 }, { id: "camera-shake", weight: 2 }, { id: "glitch", weight: 1 }, { id: "punch-in", weight: 2 }],
      treatments: [{ id: "frame-skip", weight: 2 }, { id: "handheld-drift", weight: 2 }, { id: "rgb-split", weight: 1 }],
      intensity: 0.65,
    },
    overlays: [{ id: "film-grain", intensity: 0.6 }, { id: "scanlines", intensity: 0.25, sections: ["bridge"] }],
    grade: { stack: [{ id: "bleach-bypass", intensity: 0.6 }, { id: "cinematic-contrast", intensity: 0.6 }], shifts: { bridge: [{ id: "bw-contrast", intensity: 1 }] } },
    camera: { post: [{ id: "camera-shake", weight: 1 }, { id: "punch-in", weight: 2 }, { id: "handheld-drift", weight: 3 }], shoot: ["wide-angle"] },
    motion: { slowMotionIn: ["bridge"], rampOnAccents: true, freezeOnAccents: false, stutter: true, reverse: false },
    typography: { mode: "none", style: "kinetic-slide" },
    lyrics: {
      approach: "Find what the song is angry at, or breaking free of. Let the performance carry it; cutaways show the thing in one hard image.",
      literal: 0.15,
      contrast: false,
    },
    guidance: {
      use: ["Hard cuts on the snare in choruses", "Frame-skip in bursts for undercranked energy", "B&W bridge to reset"],
      avoid: ["Shake on every hit", "Glitch on band members' faces through whole verses", "Dissolves"],
      cliches: ["flaming guitars", "skulls", "smashing a guitar as the default climax"],
    },
  },
  {
    ...base,
    id: "art-directed-montage",
    name: "Art-Directed Montage",
    tagline: "Layered, graphic, cohesive",
    description:
      "An experimental but disciplined mix of performance, B-roll, story and effects. Split screens and triptychs, "
      + "double exposures, mixed-media layers and match cuts held together by one visual motif and a tight palette. "
      + "It feels designed, not random.",
    category: "cross-genre",
    genres: ["any", "pop", "alt", "indie", "hip-hop", "electronic"],
    moods: ["stylish", "playful", "editorial", "inventive"],
    references: [
      { who: "Spike Jonze", principle: "A single strong concept lets wildly different shots belong together." },
      { who: "Dave Meyers", principle: "Graphic composition and colour discipline make busy layers readable." },
      { who: "Mark Romanek", principle: "Symmetry and exact placement turn a montage into a designed object." },
    ],
    visual: {
      concept: "A designed collage: every frame composed like a poster, a motif threading through.",
      renderingStyles: ["cinematic-realism", "comic-book", "stylized-3d", "hand-drawn"],
      palette: ["#111111", "#f4f1de", "#e07a5f", "#3d405b", "#81b29a"],
      lighting: "clean graphic light, coloured backgrounds, consistent direction",
      camera: "symmetrical, locked-off frames and precise moves; whip pans as punctuation",
      lens: "35–50mm, deliberate framing",
      setDesign: "graphic sets, single-colour rooms, objects that echo the motif",
    },
    composition: {
      mix: { performance: 3, "b-roll": 3, narrative: 2, abstract: 2, choreography: 1 },
      performanceShare: 0.4,
      bySection: { intro: ["abstract", "b-roll"], verse: ["narrative", "b-roll", "performance"], chorus: ["performance", "choreography", "b-roll"], bridge: ["abstract", "narrative"], outro: ["b-roll"] },
    },
    editing: {
      pacing: {
        intro: { barsPerCut: [2, 4], hold: 0.3 },
        verse: { barsPerCut: [1, 2], hold: 0.2 },
        chorus: { barsPerCut: [0.5, 1], hold: 0.05 },
        bridge: { barsPerCut: [2, 4], hold: 0.4 },
        outro: { barsPerCut: [2, 4], hold: 0.3 },
      },
      accentsPerMinute: 7,
      beatBursts: true,
      jumpCuts: 0.1,
      flashCuts: 0.1,
      crossCut: true,
    },
    sync: { phrase: 0.8, drop: ["rapid-montage", "scene-transform"] },
    transitions: {
      share: 0.3,
      palette: [{ id: "push", weight: 2 }, { id: "split-reveal", weight: 2 }, { id: "slice", weight: 1 }, { id: "whip-pan", weight: 2 }, { id: "squeeze", weight: 1 }],
      sectionChange: [{ id: "split-reveal", weight: 2 }, { id: "push", weight: 1 }],
    },
    vfx: {
      accents: [{ id: "freeze-frame", weight: 2 }, { id: "punch-in", weight: 2 }, { id: "rgb-split", weight: 1 }],
      treatments: [{ id: "mirror", weight: 1 }, { id: "speed-ramp", weight: 2 }],
      intensity: 0.55,
    },
    overlays: [{ id: "triptych", intensity: 1, sections: ["chorus"] }, { id: "double-exposure", intensity: 0.4, sections: ["bridge"] }, { id: "film-grain", intensity: 0.2 }],
    grade: { stack: [{ id: "film-emulation", intensity: 0.5 }, { id: "high-saturation", intensity: 0.25 }], shifts: {} },
    camera: { post: [{ id: "slow-push", weight: 2 }, { id: "punch-in", weight: 1 }], shoot: [] },
    motion: { slowMotionIn: ["bridge"], rampOnAccents: true, freezeOnAccents: true, stutter: false, reverse: true },
    typography: { mode: "hook", style: "kinetic-slide" },
    lyrics: {
      approach: "Pick one motif from the words and make it the thread; mix literal moments, emotional amplification and deliberate contrast.",
      literal: 0.25,
      contrast: true,
    },
    guidance: {
      use: ["Split screens to compare two moments", "Match cuts on shape", "One palette, enforced"],
      avoid: ["More than two layered effects at once", "Different look in every shot", "Collage without a motif"],
      cliches: ["paper-tear transitions everywhere", "VHS overlay as a default"],
    },
  },
];

/**
 * Every built-in style on offer: the 30 VFX editing styles, then the 32 music
 * video director styles, which are their own collection and are untouched by
 * the 2026-12-27 replacement. One list, so the picker, the mixer, the chat brief
 * and the server-side lookup all see the same library.
 */
export const BUILT_IN_PRESETS: DirectorPreset[] = [...VFX_STYLES, ...DIRECTOR_STYLES];

/** A built-in by id, including the retired ones. For opening saved work, never for a list. */
export const builtInById = (id: string): DirectorPreset | undefined => BUILT_IN_PRESETS.find((p) => p.id === id) ?? RETIRED_PRESETS.find((p) => p.id === id);
