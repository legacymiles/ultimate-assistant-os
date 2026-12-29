// ---------------------------------------------------------------------------
// Built-in outlines — a real story shape for when no model can be reached.
//
// These know nothing about the song's words, and the page says so. What they do
// is keep the person's own idea in charge: the subject of the brief is written
// into the story, and every theme has its own beginning, turn and ending, its
// own places and its own supporting images.
// ---------------------------------------------------------------------------

import type { Act, BrollIdea, Material, Meaning, Moment, Motif, StoryBeat } from "./types";

type B = [act: Act, event: string, emotion: string, place: number, meaning?: Meaning];
type R = [visual: string, purpose: string, meaning?: Meaning];

interface Outline {
  id: string;
  match: RegExp;
  message: string;
  atmosphere: string;
  lighting: string;
  palette: string[];
  other?: { name: string; look: string; role: string };
  places: [name: string, look: string, light: string][];
  story: B[];
  broll: R[];
  motifs: Motif[];
  moments: Moment[];
  ending: string;
}

const O: Outline[] = [
  {
    id: "loss", match: /\b(los(?:s|t|ing|e)|cancer|grie[fv]\w*|died?|dying|death|passed away|funeral|goodbye|in memory|mourn\w*|miss(?:ing)? (?:my|him|her|you))\b/i,
    message: "Love does not end when the one you love is gone.", atmosphere: "tender, sunlit, then quiet", lighting: "warm window light in the memories, cool grey daylight now",
    palette: ["#e8b45a", "#8a6a45", "#6f8596", "#2a3138"],
    other: { name: "{OTHER}", look: "{other}, warm and full of life in the memories, frailer later", role: "the one who is lost" },
    places: [["the house", "a lived-in home, worn wooden floor, one big window", "low sun through the window"], ["the path", "a tree-lined walking path at the edge of a field", "golden late light, long shadows"], ["the waiting room", "a plain corridor with two chairs", "flat cool light"]],
    story: [
      ["setup", "{lead} wakes and reaches, out of habit, for the place where {other} always was", "absence", 0], ["setup", "years earlier: {lead} meets {other} for the first time and neither can keep still", "joy", 0],
      ["development", "{lead} and {other} racing each other down the path until they fall over laughing", "freedom", 1], ["development", "an ordinary evening together, saying nothing, completely at home", "comfort", 0],
      ["turn", "{other} stops halfway along the path and cannot go on; {lead} kneels down beside them", "fear", 1], ["turn", "{lead} sits up all night on the floor so {other} is not alone", "devotion", 2],
      ["resolution", "{lead} walks the path alone for the first time, slower, and stops where they always stopped", "grief", 1], ["resolution", "{lead} lets the morning in and smiles at something only they can see", "acceptance", 0],
    ],
    broll: [["morning light moving slowly across an empty room", "the space someone leaves", "symbolic"], ["a worn blanket still holding a shape", "presence after absence", "symbolic"], ["two sets of tracks in wet ground that become one", "the walk going on alone", "metaphorical"], ["dust turning in a beam of sun", "time standing still"], ["an old photograph curling at the edges on a fridge", "memory as an object", "symbolic"], ["wind crossing tall grass where nobody is standing", "something still moving there"], ["a hook by the door with nothing on it", "the small things that changed", "symbolic"], ["one lit house seen from far off at dusk", "home, and distance"]],
    motifs: [{ image: "the worn blanket by the window", meaning: "the place kept for them" }], moments: [{ visual: "the field at full gallop from ground level, as {other} would have seen it, sky enormous", meaning: "we finally see it through their eyes", where: "hook" }, { visual: "the empty room fills with the light of the first day, for one breath", meaning: "memory winning", where: "ending" }],
    ending: "The path again, wide and bright. {lead} walks out of frame and the camera stays.",
  },
  {
    id: "injustice", match: /\b(corrupt\w*|injustice|unequal|justice|politic\w*|system|protest|prison|jail|power(?:ful)?|elite|racis\w*|oppress\w*|inequal\w*)\b/i,
    message: "The rules are not the same for everyone, and everyone can see it.", atmosphere: "controlled, tense, watching", lighting: "hard overhead light below, warm soft light above",
    palette: ["#c9a24b", "#1c2430", "#7d8791", "#8c1f1f"],
    other: { name: "THE MAN IN THE GREY SUIT", look: "a calm silver-haired man in an immaculate grey suit", role: "the one who never pays" },
    places: [["the courthouse steps", "tall pale stone columns, wide steps", "hard white morning"], ["the top floor", "glass walls, a long table, the city far below", "warm, soft, expensive"], ["the corridor", "green-painted concrete, plastic chairs bolted down", "buzzing tube light"]],
    story: [
      ["setup", "a working woman empties her pockets into a grey tray, one small thing at a time", "dread", 2], ["setup", "the man in the grey suit steps out of a car and a door is already being held for him", "ease", 0],
      ["development", "a teenager is walked in for something tiny while everyone looks at the floor", "shame", 2], ["development", "at the long table a folder is slid across, opened, and closed again with a smile", "complicity", 1],
      ["turn", "both of them pass on the steps, one going up and one going down, and she looks straight at him", "recognition", 0], ["turn", "the corridor fills, chair by chair, with people who have all been waiting", "pressure", 2],
      ["resolution", "they stand up together and the sound of it reaches the top floor", "resolve", 2], ["resolution", "the man in the grey suit reaches a door and for the first time nobody opens it", "reckoning", 1],
    ],
    broll: [["a set of scales in a shop window, one pan resting on the counter", "justice as an ornament", "symbolic"], ["a revolving door turning with nobody in it", "who gets to leave", "metaphorical"], ["pigeons lifting off the courthouse steps all at once", "tension breaking"], ["a red carpet being rolled over a cracked pavement", "covering what is there", "metaphorical"], ["a ticket machine giving out number after number", "waiting as punishment", "symbolic"], ["one lit office window in a dark tower", "decisions made out of sight"], ["wet stone reflecting a flag upside down", "the promise inverted", "symbolic"], ["keys on a belt swinging past at waist height", "who holds the doors", "symbolic"]],
    motifs: [{ image: "a door held open, or not", meaning: "who the world makes way for" }], moments: [{ visual: "the whole top-floor room tilts a few degrees and every glass on the table slides the same way", meaning: "the ground was never level", where: "drop" }, { visual: "the steps from directly above, hundreds of people standing perfectly still around one empty circle", meaning: "a verdict without a word", where: "ending" }],
    ending: "The door stays shut. Hold on his hand, still waiting on the handle.",
  },
  {
    id: "heartbreak", match: /\b(heart\s?break\w*|break\s?up|broke up|ex(?:-| )?(?:girl|boy|wife|husband)?|cheat\w*|betray\w*|left me|moving on|toxic|divorce)\b/i,
    message: "Letting go happens one ordinary moment at a time.", atmosphere: "close, sleepless, slowly clearing", lighting: "streetlight through blinds, then plain daylight",
    palette: ["#31405c", "#b5563f", "#d9c6a5", "#161a22"], other: { name: "THE OTHER ONE", look: "someone we mostly see from behind or half out of frame", role: "the one who is gone" },
    places: [["the flat", "a small flat, half of everything packed", "streetlight through blinds"], ["the late bus", "an almost empty night bus", "cold strip light, city passing"], ["the rooftop", "a flat roof with washing lines", "first light"]],
    story: [["setup", "{lead} lays two places at the table, looks at them, and puts one back", "habit", 0], ["setup", "the first night, months ago: two people dancing badly in the kitchen", "warmth", 0], ["development", "the same kitchen, both of them in it, not looking at each other", "distance", 0], ["development", "{lead} rides the bus past their old stop and doesn't get off", "longing", 1], ["turn", "{lead} finds one thing left behind and almost keeps it", "temptation", 0], ["turn", "{lead} repaints the wall, badly, at three in the morning", "anger", 0], ["resolution", "{lead} eats breakfast on the roof with the box beside them", "relief", 2], ["resolution", "{lead} gives the box away without looking inside", "release", 2]],
    broll: [["half a wardrobe, the empty hangers still moving", "someone just out of reach", "symbolic"], ["a plant leaning hard toward the only window", "surviving anyway", "metaphorical"], ["two raindrops racing down glass and joining", "how it began", "metaphorical"], ["a paler square on the wall where a frame hung", "the outline of what was there", "symbolic"], ["blinds cutting the room into stripes", "being shut in"], ["steam fading off a single cup", "time alone"], ["night windows, each with somebody else's evening", "everyone else carrying on"], ["washing lifting in the wind at dawn", "lightness coming back", "symbolic"]],
    motifs: [{ image: "the second chair", meaning: "the place someone used to fill" }], moments: [{ visual: "the flat from above with its walls cut away, two copies of {lead} moving through it hours apart", meaning: "living beside your own past", where: "bridge" }], ending: "The second chair, out on the pavement in the sun. Someone new sits down on it to tie a shoe.",
  },
  {
    id: "love", match: /\b(love|loving|wedding|marr(?:y|ied|iage)|romance|romantic|crush|soul\s?mate|together forever|anniversary)\b/i,
    message: "Being known is the whole thing.", atmosphere: "warm, unhurried, a little electric", lighting: "low golden light and small practical lamps", palette: ["#f0b27a", "#c0586b", "#3b2a4a", "#f6e3c5"],
    other: { name: "THE ONE", look: "someone with an easy laugh and a coat too big for them", role: "the one they love" }, places: [["the corner cafe", "a narrow cafe with fogged windows", "amber lamps"], ["the seafront", "a long promenade out of season", "pink dusk"], ["the kitchen", "a small kitchen with one good chair", "a single warm lamp"]],
    story: [["setup", "{lead} and a stranger reach for the same door and both let go", "nerves", 0], ["setup", "they talk until the chairs are being stacked around them", "curiosity", 0], ["development", "they walk the whole seafront and turn round to walk it again", "falling", 1], ["development", "one teaches the other something and does it worse", "ease", 2], ["turn", "a quiet disagreement, two people at opposite ends of a small room", "doubt", 2], ["resolution", "one of them crosses the room", "choice", 2], ["resolution", "years on, the same seafront, the same coat, on the other one's shoulders", "certainty", 1]],
    broll: [["fogged glass with two shapes drawn in it", "something shared", "symbolic"], ["a wave pulling back and leaving the sand like a mirror", "calm after the rush", "metaphorical"], ["fairground lights switching on one by one with nobody there", "anticipation"], ["two coats on one hook", "a life joining up", "symbolic"], ["a sleeve caught and held for a second", "touch"], ["paper boats in a gutter keeping pace with each other", "going the same way", "metaphorical"], ["a street from above, two umbrellas becoming one", "closing the distance", "metaphorical"], ["a lamp left on in a window", "being waited for", "symbolic"]],
    motifs: [{ image: "the oversized coat", meaning: "looking after each other" }], moments: [{ visual: "the seafront lamps come on in a wave that follows them as they pass", meaning: "the world noticing", where: "hook" }], ending: "The coat over the back of the one good chair, and two voices in the next room.",
  },
  {
    id: "success", match: /\b(success\w*|sell(?:s|ing)? out|sold[- ]?out|couch|made it|making it|rich|wealth|fame|famous|winning|winner|hustl\w*|grind\w*|money|boss|luxury|top of|from nothing|started from)\b/i,
    message: "What it cost is the part nobody asks about.", atmosphere: "proud, nocturnal, a little alone", lighting: "city glow, wet reflections, one hard key", palette: ["#d8a544", "#0f1a2b", "#4c6a8a", "#efe7da"],
    other: { name: "THE OLD FRIEND", look: "someone from before, same jacket as always", role: "who they were" }, places: [["the old block", "a low brick estate with one working lamp", "sodium orange"], ["the high floor", "floor-to-ceiling glass, almost no furniture", "city glow"], ["the night drive", "the back seat of a quiet car", "passing lights sliding over leather"]],
    story: [["setup", "{lead}, younger, working on something under the one good lamp while the block sleeps", "hunger", 0], ["setup", "{lead} walks into a room that goes quiet for them", "arrival", 1], ["development", "faces turning, hands out, everyone suddenly a friend", "suspicion", 1], ["development", "{lead} watches the old block slide past the window and doesn't ask to stop", "guilt", 2], ["turn", "{lead} alone on the high floor with every light on", "emptiness", 1], ["turn", "{lead} asks to turn around", "decision", 2], ["resolution", "the old friend is exactly where they were, and moves over to make room", "belonging", 0], ["resolution", "{lead} fixes the broken lamp and the whole block lights up", "giving back", 0]],
    broll: [["the city from the air at night, one block dark", "where they came from", "symbolic"], ["rain beading on polished black paint", "shine and distance"], ["a lift rising, floor numbers reflected in a still face", "the climb", "metaphorical"], ["a crown of scaffolding round a half-built tower", "still becoming", "metaphorical"], ["a tailor's chalk line drawn down a sleeve", "being remade", "symbolic"], ["worn trainers beside new shoes", "two lives", "symbolic"], ["steam rising off a street at four in the morning", "hours nobody sees"], ["a chandelier trembling very slightly", "how solid is it", "metaphorical"]],
    motifs: [{ image: "the one working lamp", meaning: "the promise made to themselves" }], moments: [{ visual: "the high floor's furniture stands in the middle of the old block's courtyard, lamp lit, snow falling", meaning: "both worlds at once", where: "drop" }], ending: "The whole block lit, from far above, brighter than the towers behind it.",
  },
  {
    id: "rise", match: /\b(struggl\w*|overcom\w*|surviv\w*|fight\w*|strength|strong\w*|pain|depress\w*|anxi\w*|mental health|addict\w*|recover\w*|keep going|never give up|dream\w*)\b/i,
    message: "Getting up counts, even when nobody sees it.", atmosphere: "heavy, then widening", lighting: "small light in big dark rooms, growing", palette: ["#23303d", "#9c6b3f", "#dfe6ea", "#5d7f8c"],
    places: [["the small room", "a bare room, mattress, one window", "blue pre-dawn"], ["the long stairs", "an endless concrete stairwell", "light far above"], ["the hill", "a bare hill over a town", "sun breaking the edge"]],
    story: [["setup", "{lead} lies awake while the ceiling seems to come closer", "weight", 0], ["setup", "{lead} ties their shoes, stops, and starts again", "effort", 0], ["development", "{lead} climbs; the floor number never changes", "futility", 1], ["development", "someone coming down hands {lead} something small and keeps walking", "kindness", 1], ["turn", "{lead} sits down on the stairs and stays there", "defeat", 1], ["turn", "{lead} looks back and sees how far down the bottom is", "perspective", 1], ["resolution", "{lead} comes out of the stairwell onto the open hill", "release", 2], ["resolution", "{lead} hands the small thing to someone else on their way up", "purpose", 1]],
    broll: [["a weed splitting a concrete step", "quiet strength", "metaphorical"], ["a boxer's hands being unwrapped", "the cost", "symbolic"], ["a flock turning all at once over the town", "momentum", "metaphorical"], ["ice cracking slowly on a black pond", "something giving way", "metaphorical"], ["a light bulb swinging, the shadows breathing", "unsteady ground"], ["breath in cold air", "still here"], ["first train crossing a bridge before sunrise", "others up early too"], ["curtains filling like lungs", "air coming back", "metaphorical"]],
    motifs: [{ image: "the untied shoe", meaning: "starting again" }], moments: [{ visual: "the stairwell turned on its side, {lead} walking along the wall as if it were a road", meaning: "the same climb, seen differently", where: "drop" }], ending: "The hill from far off, two small figures on it, then more.",
  },
  {
    id: "party", match: /\b(party|club|dance ?floor|night out|summer|festival|vacation|celebrat\w*|turn up|good time|birthday|weekend)\b/i,
    message: "One night can be enough.", atmosphere: "bright, physical, slightly unreal", lighting: "saturated practical lights, sweat and glow", palette: ["#ff5d73", "#2de2e6", "#f9c80e", "#241734"],
    places: [["the way there", "a petrol station forecourt at dusk", "green tubes, pink sky"], ["the room", "a low room packed to the walls", "moving coloured light"], ["the after", "an empty street going blue", "dawn"]],
    story: [["setup", "a bored evening; one message and four people start running", "restless", 0], ["setup", "all of them crammed in front of one mirror", "anticipation", 0], ["development", "the door opens and the room swallows them", "arrival", 1], ["development", "{lead} loses the others and doesn't mind", "freedom", 1], ["turn", "the power goes; for a moment only breathing and phone light", "suspense", 1], ["turn", "the whole room starts it again themselves, by hand", "unity", 1], ["resolution", "they spill out into morning, shoes in hand", "glow", 2], ["resolution", "one of them stops the others just to look at it", "gratitude", 2]],
    broll: [["a vending machine glowing alone on a dark street", "the night waiting"], ["confetti caught in a ceiling fan", "joy going round", "metaphorical"], ["a pool with no one in it, still moving", "just missed it"], ["condensation running down a wall of light", "heat"], ["a dog watching a parade of legs", "the night from below"], ["streetlights switching off in sequence", "the night letting go", "symbolic"], ["a disco ball riding in a taxi's back seat", "taking it home", "metaphorical"], ["a flooded underpass throwing colour on the ceiling", "the city joining in"]],
    motifs: [{ image: "the disco ball that keeps turning up", meaning: "the night itself" }], moments: [{ visual: "the whole crowd in the air at once, held there, while one person walks calmly between them", meaning: "the second it was perfect", where: "drop" }], ending: "The disco ball on a kitchen table in full daylight, throwing small lights on a sleeping room.",
  },
  {
    id: "home", match: /\b(famil\w*|mother|mom|mum|father|dad|son|daughter|child(?:hood|ren)?|home(?!town show)|grand(?:ma|pa|mother|father)|faith|god|pray\w*)\b/i,
    message: "You carry the people who carried you.", atmosphere: "close, honest, full of small things", lighting: "kitchen light and late sun", palette: ["#e3a857", "#7c4a32", "#dcd3c2", "#40504a"],
    other: { name: "THE ELDER", look: "an older relative with strong tired hands", role: "who raised them" }, places: [["the kitchen", "a small busy kitchen, steam and radio", "warm overhead light"], ["the front steps", "worn front steps, one loose brick", "late sun"], ["the road out", "a road leaving a small town", "early grey"]],
    story: [["setup", "small feet on a chair, learning to stir a pot too big for them", "wonder", 0], ["setup", "{lead}, grown, stops outside the house and doesn't go in yet", "hesitation", 1], ["development", "a birthday measured on a door frame, pencil line over pencil line", "growing", 0], ["development", "an argument in the doorway, a bag already packed", "pride", 1], ["turn", "the road out, seen in a mirror until the house is gone", "leaving", 2], ["turn", "the elder at the table with one chair too many", "waiting", 0], ["resolution", "{lead} goes in without knocking", "return", 0], ["resolution", "{lead} stirs the pot while the elder sits down for once", "care", 0]],
    broll: [["pencil marks climbing a door frame", "time in one place", "symbolic"], ["laundry between two houses", "lives side by side"], ["hands shelling peas into a chipped bowl", "love as work", "symbolic"], ["a radio dial glowing in an empty kitchen", "a voice still in the room", "symbolic"], ["a kite caught on a wire", "childhood still there", "metaphorical"], ["roots lifting a pavement", "where you come from", "metaphorical"], ["church windows lit from inside", "somewhere to be held"], ["a loose brick worn smooth", "every time someone sat there", "symbolic"]],
    motifs: [{ image: "the pot on the stove", meaning: "being looked after" }], moments: [{ visual: "every age {lead} has ever been, sitting on the front steps together at sunset", meaning: "all of it still here", where: "bridge" }], ending: "One new pencil mark on the door frame, far lower than the rest.",
  },
  {
    id: "downfall", match: /\b(officer|cop|police\w*|detective|judge|politician|soldier|man|woman|he|she)\b[^.!?]{0,70}\b(corrupt\w*|brib\w*|crooked|dirty money|los(?:es|ing) (?:his|her|their) (?:way|soul)|guilt\w*)/i,
    message: "Nobody becomes someone else in one day.", atmosphere: "tight, sleepless, quietly dangerous", lighting: "dirty sodium light and one hard lamp", palette: ["#c8892f", "#24303a", "#7a1f1f", "#b9c0c2"],
    other: { name: "THE PARTNER", look: "older, tired, trusted, always half a step behind", role: "the one who sees it happen" },
    places: [["the locker room", "dented steel lockers, one bench", "a single buzzing tube"], ["the parked car", "a worn front seat on an empty street", "sodium light through a wet windscreen"], ["the kitchen", "a family kitchen, homework on the fridge", "warm lamp, dark window"]],
    story: [
      ["setup", "{lead} does up a uniform in front of a small mirror and stands a little straighter", "pride", 0], ["setup", "{lead} walks a lost child home and is thanked by a whole doorway of people", "belonging", 2],
      ["development", "in the parked car an envelope is left on the seat; nobody says what it is", "temptation", 1], ["development", "{lead} fixes everything at home that was broken, and nobody asks how", "relief", 2],
      ["development", "the second envelope is taken without looking down", "habit", 1], ["turn", "the partner finds {lead} washing the same clean hands for a long time", "exposure", 0],
      ["turn", "{lead} recognises the person in the back of the car: the child from the doorway, grown", "horror", 1], ["resolution", "{lead} lays the badge face down on the kitchen table and switches off the lamp", "reckoning", 2],
    ],
    broll: [["a tap dripping into a stained steel sink", "something that will not come clean", "metaphorical"], ["moths beating themselves against a street lamp", "drawn to what burns", "metaphorical"], ["a flag wrapped around its own pole in the rain", "a promise tangled up", "symbolic"], ["a crack creeping across a windscreen", "it only needs to start", "metaphorical"], ["a guard dog asleep behind an open gate", "who is watching", "symbolic"], ["a row of identical coats, one of them on the floor", "the one that fell", "symbolic"], ["blue light sliding over bedroom ceilings", "a whole street awake"], ["a coin sinking through dark water", "the price going down", "symbolic"]],
    motifs: [{ image: "the small mirror inside the locker door", meaning: "who is looking back" }], moments: [{ visual: "every locker door in the room swings open at once and each one holds the same mirror", meaning: "nowhere left not to look", where: "drop" }, { visual: "the street seen from above, one patrol car turning slowly in an empty crossroads, unable to choose", meaning: "the moment before", where: "bridge" }],
    ending: "The badge face down. Morning reaches the table and stops just short of it.",
  },
];

const OPEN: Outline = {
  id: "open", match: /$^/, message: "Something is found by going to look for it.", atmosphere: "curious, spacious, a little strange", lighting: "natural light with one strong source", palette: ["#d6b98c", "#28414f", "#b4533c", "#eceae3"],
  places: [["the starting place", "an ordinary room with one odd thing in it", "side light"], ["the way", "a long road through changing country", "open sky"], ["the far place", "a wide empty shore", "sun low on the water"]],
  story: [["setup", "{lead} notices something everyone else walks past", "curiosity", 0], ["setup", "{lead} leaves without explaining", "resolve", 0], ["development", "{lead} keeps crossing the same stranger's path", "unease", 1], ["development", "{lead} gives away the one thing they brought", "trust", 1], ["turn", "the way simply stops", "doubt", 1], ["resolution", "{lead} arrives and the stranger is already there", "recognition", 2], ["resolution", "{lead} turns round and sees where they came from, lit up", "understanding", 2]],
  broll: [["a kettle of birds turning over an empty road", "something larger moving", "metaphorical"], ["a signpost with nothing written on it", "choosing without help", "symbolic"], ["long grass combed flat by wind", "the unseen"], ["a tide filling footprints one at a time", "no way back", "metaphorical"], ["a window with a light left on in open country", "someone waiting", "symbolic"], ["a cracked bowl mended with gold", "damage kept, not hidden", "symbolic"], ["clouds' shadows sliding over hills", "time passing"], ["a gate standing in a field with no fence", "a choice, not a barrier", "metaphorical"]],
  motifs: [{ image: "the light left on", meaning: "being expected" }], moments: [{ visual: "the road folds up into the sky ahead and {lead} keeps walking", meaning: "nothing is stopping them", where: "drop" }], ending: "The light left on, seen from the far shore, and it goes out on the last note.",
};

/** What the brief is about, when it names someone or something of theirs: "losing my dog" → "the dog". */
export function subjectOf(brief: string): string {
  const m = /\b(?:my|her|his|their|our|a|an|the) (?:late |old |best |little |older |younger |beautiful |beloved |dying |sick )*(dog|cat|horse|pet|puppy|mother|mom|mum|father|dad|brother|sister|son|daughter|friend|grandmother|grandma|grandfather|grandpa|wife|husband|partner|uncle|aunt|cousin|baby|child|hometown|city)\b/i.exec(brief);
  return m ? `the ${m[1].toLowerCase()}` : "";
}

/** Who the video follows, when the brief says somebody else than the artist: "a woman loses…" → "the woman". */
export function leadOf(brief: string): string {
  const m = /^\W*(?:(?:the story of|a story about|about|it'?s about|show|follow)\s+)?(?:an?|the|one)\s+(?:(?:young|old|older|lonely|single|working|retired|small-town)\s+)*((?:police |fire |army |taxi |truck |bus |school )?(?:woman|man|girl|boy|couple|officer|cop|detective|soldier|nurse|teacher|driver|fighter|firefighter|boxer|dancer|farmer|widow|widower|kid|teenager|stranger|waitress|waiter|chef|preacher|worker|athlete|runner|student))\b/i.exec(brief);
  return m ? `the ${m[1].toLowerCase()}` : "";
}

export function outlineFor(brief: string, words: string): Outline {
  // The brief is asked first and alone; the words only choose when it says nothing we know.
  const by = (t: string) => O.map((o) => ({ o, at: t.search(o.match) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0]?.o;
  // Loss outranks the love, family and home words that always surround it.
  const loss = O[0].match.test(brief) && !O[2].match.test(brief) ? O[0] : null;
  return loss ?? by(brief) ?? (brief.trim() ? OPEN : by(words) ?? OPEN);
}

type Creative = Pick<Material, "message" | "atmosphere" | "lighting" | "palette" | "characters" | "locations" | "motifs" | "story" | "broll" | "moments" | "ending">;

export function creativeOf(o: Outline, brief: string, lead: string): Creative {
  const subject = subjectOf(brief) || "their companion";
  const put = (s: string) => s.replace(/\{lead\}/g, lead).replace(/\{other\}/g, subject).replace(/\{OTHER\}/g, subject.toUpperCase());
  const loc = (i: number) => o.places[i]?.[0] ?? "";
  const other = o.other ? { ...o.other, name: put(o.other.name), look: put(o.other.look) } : null;
  const story = o.story.map(([act, event, emotion, place, meaning], i): StoryBeat => {
    const said = put(event);
    return {
      act, event: said, emotion, purpose: { setup: "sets up who this is about", development: "deepens it", turn: "changes everything", resolution: "answers how it began" }[act], characters: [...(event.includes("{lead}") ? [lead] : []), ...(other && (event.includes("{other}") || said.toLowerCase().includes(other.name.toLowerCase())) ? [other.name] : [])],
      location: loc(place), camera: "", meaning: meaning ?? "symbolic", at: o.story.length > 1 ? i / (o.story.length - 1) : 0,
    };
  });
  return {
    message: o.message, atmosphere: o.atmosphere, lighting: o.lighting, palette: o.palette, ending: put(o.ending), motifs: o.motifs, moments: o.moments.map((m) => ({ ...m, visual: put(m.visual) })),
    characters: other ? [other] : [], locations: o.places.map(([name, look, light]) => ({ name, look, light })), story,
    broll: o.broll.map(([visual, purpose, meaning]): BrollIdea => ({ visual, purpose, camera: "", location: "", meaning: meaning ?? "atmospheric" })),
  };
}
