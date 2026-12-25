// ---------------------------------------------------------------------------
// The stills each director style's preview is cut from — three per style:
//   1. the performer, the way this style frames a performer
//   2. the world, the way this style sees a place
//   3. the signature moment — the VFX or the transformation it is known for
// Drawn as ONE set per style (flow.mjs attaches image 1 to 2 and 3, so the
// performer and the palette match across the three). Free: gflow, stepping
// down to Flux 2 Klein on the owner's card.
//
// The performer changes from style to style on purpose: thirty-five previews
// of the same face would make the wall read as one video in 35 filters.
// ---------------------------------------------------------------------------

const S = (performer, world, moment) => ({ performer, world, moment });

export const LOOK_ART = {
  "living-painting": "a moving post-impressionist oil painting of a village at night under a swirling starry sky, thick impasto brushstrokes, cobalt blue and golden yellow, a figure walking on the street",
  "paper-collage": "a cut-paper collage scene: a magazine cut-out of a singer standing on a torn-paper city skyline, coloured card sun, visible paper edges and tabletop shadows",
  "ink-wash": "an East Asian ink-wash painting: misty mountains, a river, a lone figure on a boat, black sumi ink on rice paper, soft grey washes, lots of empty space",
};

export const STYLE_ART = {
  "iron-discipline": S(
    "a muscular young Black man mid-lift with a barbell in a dark concrete gym, he is in full warm colour while the gym around him is black and white, a giant red word DISCIPLINE painted on the wall behind him, cold teal light, cinematic",
    "a gritty concrete gym in black and white, chalk dust floating in a hard top light, iron plates stacked, cinematic photograph",
    "extreme close-up of chalked hands gripping a knurled barbell, sweat, a white flash of light bursting behind, cold teal grade with warm skin",
  ),
  "elemental-fury": S(
    "a fighter in an arena at night with glowing cyan eyes, energy wisps trailing from his eyes, dark background, cinematic photograph",
    "an underground parking garage, wet concrete, harsh fluorescent tubes, a white sports car, cinematic, cold blue",
    "the same fighter drawing a giant bow made of roaring fire, flames forming the bow and arrow around his arms, sparks, dark arena, epic VFX",
  ),
  "night-shift-fisheye": S(
    "fisheye lens low angle of a young white rapper in a purple camo hoodie with a gold grill and chains rapping into the lens at night, streetlights, a bright yellow sports car behind him",
    "a crew of four young rappers standing around a yellow sports car in an apartment parking lot at night, sodium streetlights, palm trees, wide angle",
    "extreme close-up of a gold grill smile and iced-out chains under flash photography at night, purple and yellow",
  ),
  "starry-night-motion": S(
    "a young woman singer painted as a post-impressionist oil painting, thick swirling impasto brushstrokes, cobalt blue night, golden lamplight on her face",
    "a village street at night painted in thick swirling impasto brushstrokes, a huge swirling starry sky, cypress trees, golden café lights",
    "a wheat field under a swirling sky dissolving into brushstrokes that curl like wind, oil painting, blue and gold",
  ),
  "orbit-drop": S(
    "a young Latino singer standing on the edge of a skyscraper rooftop at golden hour, ultra wide angle from a drone above, city far below",
    "a drone view diving down the face of a glass tower into a city street at blue hour, motion blur, light trails",
    "an FPV drone shot flying through a narrow gap between two red canyon walls at speed, motion blur, golden light",
  ),
  "spin-cycle": S(
    "a K-pop style dancer mid-spin in a colour-blocked pink and yellow studio, dutch angle, bright high-key light, motion",
    "a round room painted in bold colour blocks with dancers in a circle formation, overhead view",
    "a spiral staircase seen from below with a dancer leaning over the rail, tilted frame, vivid colours, motion blur",
  ),
  "crash-zoom-frenzy": S(
    "a young rapper making a huge shocked face in a corner store, flash photography, extreme close-up from a crash zoom",
    "a cluttered colourful corner store at night, bright flat light, snacks and neon signs",
    "a group of friends jumping and screaming in a kitchen, motion blur, freeze-frame energy, flash photography",
  ),
  "handheld-riot": S(
    "a screaming punk singer at a packed basement show, flash photography, sweat, crowd pressing in, black and white with a red light",
    "a mosh pit in a basement seen from inside the crowd, bodies blurred, one bare bulb",
    "a crowd surfer in mid-air above a packed crowd, red stage wash, on-camera flash, grainy",
  ),
  "liquid-morph": S(
    "a silhouette of a woman singer against a glossy magenta and cyan liquid background, soft light, centred",
    "liquid chrome waves forming the shape of a city skyline, glossy, dark background, centred",
    "a face melting into flowing liquid that becomes a horizon, smooth morph, magenta and cyan, glossy highlights",
  ),
  "silk-transitions": S(
    "a young Black woman singer walking through a sunlit Moroccan doorway, golden light, gimbal shot",
    "a beach at golden hour seen past a stone pillar in the foreground, warm film look",
    "a sweeping pan past a palm trunk revealing a city at dusk, motion blur on the edge of frame, warm",
  ),
  "dream-pop-haze": S(
    "a young woman with pastel pink hair floating in a swimming pool at golden hour, heavy bloom, soft halation, dreamy",
    "sunlight through white curtains in a bedroom, dust in the light, pastel colours, soft focus",
    "a field at dusk with a lens flare and light leaks washing across, a figure in slow motion, pastel haze",
  ),
  "one-take-odyssey": S(
    "a singer walking forward down a long corridor toward the camera, doors opening on each side into different worlds, cinematic",
    "a corridor whose far end opens into a snowy forest, warm interior light meeting cold blue",
    "a doorway that opens from a neon city into a sunlit desert, one continuous shot, cinematic",
  ),
  "glitch-prophet": S(
    "a young hyperpop artist with neon green hair lit by monitor glow, RGB channel split, digital glitch artifacts",
    "a wall of old CRT monitors in a dark room all showing distorted faces, green and magenta glow",
    "a portrait torn apart by datamosh pixel blocks and RGB split, neon green and magenta, corrupted broadcast",
  ),
  "neon-blade": S(
    "a singer in a black raincoat on a rain-soaked neon street at night, magenta and cyan signs, anamorphic flare",
    "a cyberpunk city alley in the rain, neon signs, volumetric haze, reflections in puddles",
    "light streaks slicing across a rainy neon street from a passing train, long exposure, magenta and cyan",
  ),
  "smoke-and-mirrors": S(
    "a singer in a mirror room filled with coloured smoke, purple and orange gels, symmetrical, reflections multiplied",
    "a desert at dusk seen through a kaleidoscope, symmetric fractal pattern, purple and orange",
    "a double exposure of a woman's face and a smoky sky with orange beams, psychedelic",
  ),
  "thermal-vision": S(
    "a rapper on a rooftop seen through a thermal camera, white-hot body against a deep blue cold city, heat map colours",
    "a high-angle security camera view of an empty parking structure at 3am, timestamp, fisheye, green night vision",
    "a crowd seen through a thermal imaging camera, magenta yellow and white heat signatures, dark blue background",
  ),
  "anime-impact": S(
    "anime illustration of a young hero with glowing orange eyes on a rooftop at sunset, wind in hair, dramatic rim light",
    "anime style city rooftops and power lines at sunset, orange and pink sky, painted background",
    "anime fight impact frame, speed lines bursting outward, a fist strike glowing with energy, dramatic",
  ),
  "ink-and-wash": S(
    "an ink-wash painting of a lone singer in flowing robes on a misty mountain path, black sumi ink, empty space",
    "misty mountains and a river in East Asian ink-wash painting style, soft grey washes, rice paper",
    "a drop of black ink blooming in water into the shape of mountains, a single red accent",
  ),
  "paper-cut-collage": S(
    "a cut-paper collage of a singer made from magazine cut-outs standing on a torn-paper city, visible paper edges",
    "a craft-table collage landscape of torn coloured card hills and a paper sun, tabletop shadows",
    "magazine cut-out hands and eyes arranged in a surreal collage around a microphone, playful",
  ),
  "clay-dreams": S(
    "a claymation character singer with a big plasticine smile on a tiny stage, fingerprints visible, warm tabletop light",
    "a miniature plasticine town street with tiny lamps, pastel colours, tilt-shift",
    "a plasticine cloud morphing into a bird, pastel clay, visible thumbprints",
  ),
  "rotoscope-rush": S(
    "a woman singer half live-action photograph and half pencil sketch, rotoscope animation, red accent",
    "a diner interior drawn in pencil-sketch rotoscope lines, paper white",
    "a hand reaching out of a sketchbook page into a real room, pencil lines meeting photograph",
  ),
  "pixel-quest": S(
    "pixel art hero sprite of a singer with a microphone in a forest level, 16-bit, limited palette",
    "a 16-bit pixel art castle level with parallax layers and a sunset sky",
    "a giant pixel art boss dragon appearing in a starfield, 16-bit game, vivid",
  ),
  "comic-panel-punch": S(
    "comic book illustration of a rapper hero on a rooftop, heavy ink outlines, halftone dots, bold primary colours",
    "a comic book city street with three panels side by side, inked, halftone",
    "a comic splash page explosion with a giant BOOM sound effect, heavy ink, yellow and red",
  ),
  "chrome-future": S(
    "a singer whose skin turns into liquid chrome in a white void, glossy reflections, studio light",
    "chrome sculptures floating over a glass floor in an infinite white space, soft reflections",
    "liquid metal flowing and morphing into the shape of a face, glossy chrome, white background",
  ),
  "gravity-off": S(
    "a young man floating upside down in a bedroom where furniture floats, soft high-key light, surreal",
    "a swimming pool where the water hangs in the air in floating drops, soft blue light",
    "a stairwell rotating while a woman walks upright on the wall, surreal, clean light",
  ),
  "deadpan-surreal": S(
    "a singer standing still in an empty suburban parking lot, locked-off wide shot, overcast, deadpan",
    "a beige office with fluorescent lights and one desk, perfectly centred, flat light",
    "an empty suburban street where a single giant balloon floats above the houses, deadpan wide shot, overcast",
  ),
  "spotlight-noir": S(
    "black and white portrait of a jazz singer in a single hard spotlight, deep shadows, smoke in the beam",
    "a rain-wet city street at night in black and white, venetian-blind shadows, film noir",
    "black and white close-up of a face half in shadow, one beam of light, grain",
  ),
  "step-print-romance": S(
    "two lovers standing still in a crowded night market while the crowd smears past in motion blur, green fluorescent and red neon",
    "a noodle bar at night lit fluorescent green with red neon outside, rain on the glass",
    "a woman seen through a rain-streaked window, red neon smeared, shallow focus, step-printed motion",
  ),
  "vhs-basement": S(
    "a camcorder shot of friends partying in a basement in 1999, on-camera flash, VHS scanlines, timestamp",
    "a skate ramp at dusk filmed on a camcorder, VHS tracking lines, faded colours",
    "a teenager laughing into a camcorder lens with Christmas lights behind, VHS glitch",
  ),
  "festival-fire": S(
    "a performer silhouetted against lasers and pyro on a festival main stage at night",
    "a sea of hands at a festival seen from the stage, lasers through haze, confetti",
    "a wall of fire pyro bursting across a stage, crowd silhouettes, orange and blue",
  ),
  "golden-hour-road": S(
    "a young country singer in the passenger seat of a pickup truck at golden hour, sun flaring through the windshield, 16mm film grain",
    "an empty highway through fields at golden hour, a gas station sign, warm film",
    "a hand out of a car window catching the wind at sunset, light leaks, warm grain",
  ),
  "hyper-split": S(
    "a dancer shown in a three-panel split screen from three angles, colour-blocked orange, blue and yellow backgrounds",
    "a grid of six panels each showing the same rooftop from a different angle, graphic",
    "a split screen of a performer mid-jump from front and side, matched framing, bold colour",
  ),
};

export const ALL_IDS = Object.keys(STYLE_ART);

/** The first eight styles had one still each; these give them a set to cut too. */
Object.assign(STYLE_ART, {
  "larger-than-life": S(
    "ultra-wide low angle of a confident rapper in a glossy red suit against a seamless saturated cyan backdrop, fisheye, specular light",
    "a colour-blocked set of hot pink and cyan walls with a single gold throne, graphic, glossy",
    "the same rapper frozen mid-gesture with arms wide, fisheye close-up, saturated colour, glossy rim light",
  ),
  "raw-kinetic": S(
    "a drill rapper in a stairwell lit by a single phone torch, handheld, grainy, hard shadows",
    "a rooftop at night over a council estate, streetlamps, gritty film grain",
    "a split second of motion blur as a crew runs through a car park, grainy, red light",
  ),
  "velvet-noir": S(
    "an R&B singer in a velvet armchair in a dim hotel room, warm low light, deep shadows, film look",
    "a rain-soaked window of a hotel at night with soft neon bokeh, moody",
    "a slow dissolve of a woman's silhouette into candlelight, warm, sensual, film grain",
  ),
  "afterhours-pulse": S(
    "a DJ performer silhouetted in a club full of haze and green lasers, light streaks",
    "an empty warehouse rave at dawn with light beams through haze, neon",
    "a crowd dancing under strobes and lasers, motion trails, neon magenta and green",
  ),
  "surreal-frequency": S(
    "a singer standing in a desert where giant floating spheres hang in the sky, surreal, soft film look",
    "a staircase leading up into the clouds in a pastel surreal landscape",
    "a room where the floor ripples like water while a figure stands still, surreal, halation",
  ),
  "cinematic-story": S(
    "a young country singer in a small-town diner at dusk, cinematic, letterboxed, warm film",
    "a lonely road through a small town at sunset, wide cinematic shot",
    "two people saying goodbye at a train platform in the rain, cinematic, warm grade",
  ),
  "live-wire": S(
    "a rock singer screaming into a microphone on a small stage, sweat, flash, bleach-bypass",
    "a packed club crowd from the stage with harsh white lights, gritty",
    "a guitarist leaping mid-air with stage light behind, motion blur, high contrast",
  ),
  "art-directed-montage": S(
    "a pop singer framed in a triptych of colour-blocked sets, art-directed, editorial",
    "an art gallery room with one giant sculpture and graphic shadows, editorial colour",
    "a split-reveal of two colour worlds side by side, graphic, fashion editorial",
  ),
});
