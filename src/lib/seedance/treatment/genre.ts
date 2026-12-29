// ---------------------------------------------------------------------------
// Genre — how this kind of song is usually directed, as reference only. The
// brief always wins, and nothing here is a shot list or a share of the film.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import type { Approach } from "./types";

export interface GenreNotes {
  id: string;
  name: string;
  match: RegExp;
  /** For the director, in words. */
  notes: string;
  approach: Approach;
  camera: { calm: string; busy: string };
  transitions: string;
}

export const GENRES: GenreNotes[] = [
  { id: "rap", name: "Rap / Hip-hop", match: /\b(rap|hip[\s-]?hop|trap|drill|boom bap|freestyle)\b/i, approach: "balanced",
    notes: "Presence and attitude carry it. Performance in places that say something, lifestyle and detail footage, visual metaphors, inventive transitions, wordplay answered with an image nobody expects. Literal pictures only as a punchline.",
    camera: { calm: "low, slow glide around the subject", busy: "wide lens close to the subject, circling, quick reframes" }, transitions: "whip pans and match cuts on the bar; hard cuts on punchlines" },
  { id: "rnb", name: "R&B / Love song", match: /\b(r\s?&\s?b|rnb|soul|slow jam|love song|ballad|romantic|romance)\b/i, approach: "story-led",
    notes: "Closeness. Faces, hands, skin and the space between two people; memories and time out of order; slow camera; long holds. Relationships are shown in small behaviour, not in the line being acted out.",
    camera: { calm: "slow push in on a long lens, shallow focus", busy: "slow arc around them, close enough to hear breathing" }, transitions: "dissolves and matched movement; let shots breathe past the bar" },
  { id: "edm", name: "EDM / Dance", match: /\b(edm|house|techno|trance|dubstep|dance track|electronic|rave|drum and bass|dnb|remix|festival)\b/i, approach: "atmosphere-led",
    notes: "The picture is rhythm. Movement, scale and spectacle, bodies and environments, patterns that build with the riser and open up at the drop. The build withholds; the drop reveals.",
    camera: { calm: "long steady glide that gathers speed", busy: "fast moves with the beat, big changes of scale" }, transitions: "motion-matched cuts; hold back through the build, change the world on the drop" },
  { id: "rock", name: "Rock", match: /\b(rock|metal|punk|grunge|indie band|guitar)\b/i, approach: "performance-led",
    notes: "Physical performance and hard light. Sweat, strings, breath, fast montage against long tense holds; places with weather and damage in them.",
    camera: { calm: "handheld, close, breathing with the singer", busy: "handheld and fast, crash moves, silhouettes against the light" }, transitions: "hard cuts and fast montage; smash to silence" },
  { id: "country", name: "Country / Folk", match: /\b(country|folk|americana|bluegrass|acoustic)\b/i, approach: "story-led",
    notes: "A story told plainly, with real places and working hands. Landscape as feeling; time passing on faces and rooms.",
    camera: { calm: "still frames and natural light", busy: "tracking alongside, wide and open" }, transitions: "simple cuts; time jumps on a matched object" },
  { id: "gospel", name: "Gospel / Worship", match: /\b(gospel|worship|praise|church|hymn)\b/i, approach: "balanced",
    notes: "Weight lifting off people. Community, light and rooms filling up; private struggle against shared release.",
    camera: { calm: "slow rise, light growing", busy: "wide and moving through people" }, transitions: "light carries one scene into the next" },
  { id: "pop", name: "Pop", match: /\b(pop|k-?pop|synth)\b/i, approach: "balanced",
    notes: "One clear, bold idea told with style. Strong sets and colour, a performance people want to copy, a twist before the last chorus.",
    camera: { calm: "clean controlled moves", busy: "bold moves with choreography" }, transitions: "graphic match cuts and colour changes with the section" },
];

const FALLBACK: GenreNotes = { id: "open", name: "Open", match: /$^/, approach: "balanced", notes: "No genre was named. Direct it from what the music does and what the person asked for.", camera: { calm: "slow, patient moves", busy: "moving with the subject, closer each time" }, transitions: "cuts on section lines; hold through the quiet" };

/**
 * What kind of song this is. Words first (the brief, the title, the style);
 * failing that the music only narrows it down, because energy and tempo cannot
 * tell rap from pop, and saying "open" is better than a wrong template.
 */
export function genreOf(text: string, map?: Pick<MusicMap, "bpm" | "sections" | "events">): GenreNotes {
  const said = GENRES.map((g) => ({ g, at: text.search(g.match) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0];
  if (said) return said.g;
  if (map) {
    const vocals = map.sections.reduce((a, s) => a + s.vocals * (s.endSec - s.startSec), 0) / Math.max(1, map.sections.reduce((a, s) => a + (s.endSec - s.startSec), 0));
    const drops = map.events.filter((e) => e.kind === "drop").length;
    if (drops >= 1 && vocals < 0.35 && map.bpm >= 115 && map.bpm <= 180) return GENRES.find((g) => g.id === "edm")!;
  }
  return FALLBACK;
}
