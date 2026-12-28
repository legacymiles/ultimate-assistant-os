// ---------------------------------------------------------------------------
// The genre picker's catalogue.
//
// Each genre is what ACE-Step needs to hear it, not just its name: a caption
// of the instruments, groove and production that make it that genre, and the
// tempo it really runs at. "Remix it as drill" with only the word drill gets
// you something drill-adjacent; with "sliding 808 bass, skippy hi-hats, dark
// piano, 142 BPM" it gets you drill.
//
// Pure data. `hue` paints the genre's swatch in the picker.
// ---------------------------------------------------------------------------

export interface Genre {
  id: string;
  label: string;
  group: GenreGroup;
  bpm: number;
  /** What the model is told the genre sounds like. */
  caption: string;
  /** Swatch colour, 0-360. */
  hue: number;
  /** Two or three words for the picker row. */
  vibe: string;
}

export type GenreGroup = "Hip-hop" | "Pop" | "Dance" | "Afro & Latin" | "R&B & Soul" | "Rock" | "Country & Folk" | "Chill" | "Cinematic";

export const GENRE_GROUPS: GenreGroup[] = ["Hip-hop", "Pop", "Dance", "Afro & Latin", "R&B & Soul", "Rock", "Country & Folk", "Chill", "Cinematic"];

export const GENRES: Genre[] = [
  { id: "ny-drill", label: "NY Drill", group: "Hip-hop", bpm: 142, hue: 220, vibe: "dark, sliding", caption: "NY drill, sliding 808 bass, skippy triplet hi-hats, dark piano and choir stabs, aggressive" },
  { id: "uk-drill", label: "UK Drill", group: "Hip-hop", bpm: 140, hue: 230, vibe: "cold, bouncy", caption: "UK drill, gliding 808s, syncopated hats and snares, eerie strings, cold and menacing" },
  { id: "trap", label: "Trap", group: "Hip-hop", bpm: 140, hue: 280, vibe: "hard, booming", caption: "modern trap, booming 808s, rapid hi-hat rolls, crisp snare, dark synth bells" },
  { id: "boom-bap", label: "Boom Bap", group: "Hip-hop", bpm: 90, hue: 30, vibe: "dusty, head-nod", caption: "90s boom bap hip hop, dusty drum breaks, vinyl crackle, jazzy sampled keys, upright bass" },
  { id: "rage", label: "Rage", group: "Hip-hop", bpm: 150, hue: 330, vibe: "distorted, hyper", caption: "rage rap, distorted supersaw synth leads, blown-out 808s, hyper energy" },
  { id: "jersey-club", label: "Jersey Club", group: "Hip-hop", bpm: 140, hue: 300, vibe: "bouncy, chopped", caption: "jersey club, bouncing kick pattern, chopped vocal samples, bed-squeak percussion" },
  { id: "pop", label: "Pop", group: "Pop", bpm: 118, hue: 340, vibe: "bright, hooky", caption: "polished mainstream pop, punchy drums, bright synths, big hooky chorus" },
  { id: "synthpop", label: "80s Synth-pop", group: "Pop", bpm: 112, hue: 310, vibe: "neon, retro", caption: "80s synth-pop, gated reverb drums, analog synth arpeggios, lush pads, neon retro" },
  { id: "hyperpop", label: "Hyperpop", group: "Pop", bpm: 160, hue: 320, vibe: "glitchy, sugary", caption: "hyperpop, glitchy pitched vocals, sugary distorted synths, chaotic bright drums" },
  { id: "kpop", label: "K-pop", group: "Pop", bpm: 124, hue: 350, vibe: "glossy, dynamic", caption: "K-pop, glossy production, genre-switching sections, sharp dance beat, catchy chant hook" },
  { id: "house", label: "House", group: "Dance", bpm: 124, hue: 190, vibe: "four on the floor", caption: "classic house, four-on-the-floor kick, offbeat open hats, piano chords, warm bassline" },
  { id: "tech-house", label: "Tech House", group: "Dance", bpm: 126, hue: 200, vibe: "rolling, groovy", caption: "tech house, rolling bassline, tight percussion, groovy and hypnotic" },
  { id: "edm", label: "EDM Festival", group: "Dance", bpm: 128, hue: 180, vibe: "huge drop", caption: "festival EDM, big build-up and massive drop, supersaw leads, sidechained pads" },
  { id: "dnb", label: "Drum & Bass", group: "Dance", bpm: 174, hue: 160, vibe: "fast, rolling", caption: "liquid drum and bass, fast breakbeats, deep rolling reese bass, atmospheric pads" },
  { id: "garage", label: "UK Garage", group: "Dance", bpm: 132, hue: 170, vibe: "shuffly, swung", caption: "UK garage, 2-step shuffled drums, chopped vocals, warm sub bass" },
  { id: "afrobeats", label: "Afrobeats", group: "Afro & Latin", bpm: 104, hue: 40, vibe: "sunny, swaying", caption: "Afrobeats, syncopated percussion, log drums, highlife guitar licks, warm and sunny" },
  { id: "amapiano", label: "Amapiano", group: "Afro & Latin", bpm: 112, hue: 50, vibe: "log drum, deep", caption: "amapiano, deep log drum bass, shakers, jazzy piano chords, laid-back groove" },
  { id: "reggaeton", label: "Reggaeton", group: "Afro & Latin", bpm: 95, hue: 10, vibe: "dembow, hot", caption: "reggaeton, dembow rhythm, heavy bass, Latin percussion, club energy" },
  { id: "dancehall", label: "Dancehall", group: "Afro & Latin", bpm: 100, hue: 90, vibe: "riddim, island", caption: "dancehall, digital riddim, punchy kicks, island synth stabs" },
  { id: "bossa", label: "Bossa Nova", group: "Afro & Latin", bpm: 130, hue: 60, vibe: "breezy, nylon", caption: "bossa nova, nylon guitar, soft brushed drums, upright bass, breezy" },
  { id: "rnb", label: "R&B", group: "R&B & Soul", bpm: 88, hue: 260, vibe: "smooth, late night", caption: "modern R&B, smooth late-night keys, deep bass, crisp finger snaps, silky" },
  { id: "neo-soul", label: "Neo-Soul", group: "R&B & Soul", bpm: 80, hue: 25, vibe: "warm, jazzy", caption: "neo-soul, Rhodes electric piano, warm bass, lazy swung drums, jazzy chords" },
  { id: "gospel", label: "Gospel", group: "R&B & Soul", bpm: 76, hue: 45, vibe: "uplifting, choir", caption: "gospel, Hammond organ, full choir, uplifting piano, handclaps" },
  { id: "motown", label: "60s Motown", group: "R&B & Soul", bpm: 120, hue: 15, vibe: "vintage, horns", caption: "1960s Motown soul, tambourine, horn section, walking bass, vintage warmth" },
  { id: "rock", label: "Rock", group: "Rock", bpm: 120, hue: 0, vibe: "loud guitars", caption: "arena rock, driving electric guitars, live drums, big anthemic chorus" },
  { id: "pop-punk", label: "Pop-Punk", group: "Rock", bpm: 170, hue: 355, vibe: "fast, power chords", caption: "pop-punk, fast power-chord guitars, energetic drums, youthful energy" },
  { id: "metal", label: "Metal", group: "Rock", bpm: 150, hue: 5, vibe: "heavy, chugging", caption: "heavy metal, down-tuned chugging guitars, double kick drums, powerful" },
  { id: "indie", label: "Indie Rock", group: "Rock", bpm: 125, hue: 20, vibe: "jangly, raw", caption: "indie rock, jangly guitars, loose live drums, raw and warm" },
  { id: "country", label: "Country", group: "Country & Folk", bpm: 100, hue: 35, vibe: "twang, story", caption: "modern country, steel guitar, acoustic strums, twangy electric, heartfelt" },
  { id: "country-ballad", label: "Country Ballad", group: "Country & Folk", bpm: 72, hue: 28, vibe: "slow, aching", caption: "slow country ballad, pedal steel, fingerpicked acoustic guitar, aching and tender" },
  { id: "folk", label: "Acoustic Folk", group: "Country & Folk", bpm: 96, hue: 70, vibe: "intimate, woody", caption: "acoustic folk, fingerpicked guitar, soft percussion, intimate and woody" },
  { id: "bluegrass", label: "Bluegrass", group: "Country & Folk", bpm: 130, hue: 80, vibe: "banjo, fast", caption: "bluegrass, banjo rolls, fiddle, upright bass, fast and joyful" },
  { id: "lofi", label: "Lo-fi", group: "Chill", bpm: 82, hue: 200, vibe: "dusty, cozy", caption: "lo-fi hip hop, dusty swung drums, warm Rhodes, vinyl crackle, cozy" },
  { id: "jazz", label: "Jazz", group: "Chill", bpm: 120, hue: 210, vibe: "swinging, smoky", caption: "small-group jazz, swinging ride cymbal, walking upright bass, piano comping, smoky" },
  { id: "acoustic", label: "Unplugged", group: "Chill", bpm: 90, hue: 65, vibe: "stripped back", caption: "stripped-back unplugged, acoustic guitar and piano, intimate" },
  { id: "orchestral", label: "Orchestral", group: "Cinematic", bpm: 90, hue: 240, vibe: "epic, strings", caption: "epic orchestral, soaring strings, brass, timpani, cinematic" },
  { id: "synthwave", label: "Synthwave", group: "Cinematic", bpm: 100, hue: 290, vibe: "night drive", caption: "synthwave, retro analog synths, driving bass, gated drums, night drive" },
  { id: "phonk", label: "Phonk", group: "Cinematic", bpm: 130, hue: 270, vibe: "cowbell, drift", caption: "drift phonk, distorted cowbell melodies, heavy 808, Memphis vocal chops" },
];

export const DEFAULT_GENRE = "ny-drill";

export function genreById(id: string | undefined | null): Genre | undefined {
  return GENRES.find((g) => g.id === id);
}

/** Search by name, group or vibe; the picker's filter. */
export function searchGenres(query: string): Genre[] {
  const q = query.trim().toLowerCase();
  if (!q) return GENRES;
  return GENRES.filter((g) => `${g.label} ${g.group} ${g.vibe}`.toLowerCase().includes(q));
}

/** The "new voice" choices, as the picker shows them. */
export const NEW_VOICES: { id: string; label: string }[] = [
  { id: "female", label: "Soulful female" },
  { id: "male", label: "Smooth male" },
  { id: "rap", label: "Male rapper" },
  { id: "female-rap", label: "Female rapper" },
  { id: "falsetto", label: "Airy falsetto" },
  { id: "raspy", label: "Raspy rock" },
  { id: "autotune", label: "Melodic auto-tune" },
  { id: "choir", label: "Gospel choir" },
];
