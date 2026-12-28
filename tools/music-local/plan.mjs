// ---------------------------------------------------------------------------
// music-local — the pure decisions: tempo, key and level maths.
//
// No ffmpeg, no Python, no fs. Everything here is a number in, a number out,
// which is what lets `plan.test.mjs` pin the rules that are easy to get subtly
// wrong (a 1.5x stretch that should have been half-time, a key shift that
// went the long way round the circle).
// ---------------------------------------------------------------------------

export const KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** "F# minor" -> { tonic: 6, mode: "minor" }. Unknown text -> null. */
export function parseKey(text) {
  const m = /^\s*([A-G])([#b♯♭]?)\s*(maj(?:or)?|min(?:or)?|m)?\s*$/i.exec(String(text || ""));
  if (!m) return null;
  let i = KEYS.indexOf(m[1].toUpperCase());
  if (m[2] === "#" || m[2] === "♯") i += 1;
  if (m[2] === "b" || m[2] === "♭") i -= 1;
  const mode = m[3] && /^m(in(or)?)?$/i.test(m[3]) ? "minor" : "major";
  return { tonic: (i + 12) % 12, mode };
}

/**
 * The smallest pitch shift, in semitones, that puts `from` in `to`'s key.
 *
 * Major and minor are compared through their relative major (A minor sounds
 * at home over C major), so a minor vocal over a major beat is moved to the
 * beat's relative minor rather than forced into a mode it was not sung in.
 * Always within -6..+6: never further round the circle than it has to go.
 */
export function semitoneShift(from, to) {
  const a = typeof from === "string" ? parseKey(from) : from;
  const b = typeof to === "string" ? parseKey(to) : to;
  if (!a || !b) return 0;
  const rel = (k) => (k.mode === "minor" ? (k.tonic + 3) % 12 : k.tonic);
  let d = (rel(b) - rel(a) + 12) % 12;
  if (d > 6) d -= 12;
  return d;
}

/**
 * The stretch ratio that takes `srcBpm` to `targetBpm`, allowing half- and
 * double-time. A 94 BPM vocal over a 142 BPM drill beat is not stretched 1.5x
 * (that sounds like a chipmunk); it is sung at 71 = half of 142, ratio 0.755.
 * Returns the ratio to apply to the source's tempo (rubberband `tempo=`).
 */
export function tempoRatio(srcBpm, targetBpm) {
  if (!(srcBpm > 0) || !(targetBpm > 0)) return 1;
  let best = targetBpm / srcBpm;
  // Only half- and double-time: a 3:2 mapping lands every other bar off the beat.
  for (const k of [0.5, 2]) {
    const r = (targetBpm * k) / srcBpm;
    if (Math.abs(Math.log(r)) < Math.abs(Math.log(best))) best = r;
  }
  return Math.round(best * 10000) / 10000;
}

/**
 * How to share a tempo change between the vocal and the beat. A vocal sped up
 * by more than ~15% starts to sound wrong, so past that both sides move and
 * meet in the middle (in log terms): 1.37 becomes 1.17 on the vocal and the
 * beat slowed by the same 1.17. Values are playback-speed factors.
 */
export function splitStretch(ratio, most = 1.15) {
  if (!(ratio > 0)) return { vocal: 1, beat: 1 };
  if (Math.abs(Math.log(ratio)) <= Math.log(most)) return { vocal: ratio, beat: 1 };
  const half = Math.sqrt(ratio);
  return { vocal: Math.round(half * 10000) / 10000, beat: Math.round((1 / half) * 10000) / 10000 };
}

/**
 * The tempo a genre should run at for this source, so its real vocal still
 * fits: the genre's own BPM, moved by half- or double-time to whichever is
 * nearest the source. Drill (142) under a 94 BPM song comes back as 142 only
 * if nothing nearer works; 71 would be half-time drill, which is how drill
 * remixes of slow songs are actually made.
 */
export function genreTempoFor(sourceBpm, genreBpm) {
  if (!(sourceBpm > 0) || !(genreBpm > 0)) return Math.round(genreBpm || sourceBpm || 120);
  const options = [genreBpm, genreBpm / 2, genreBpm * 2].filter((b) => b >= 60 && b <= 200);
  options.sort((x, y) => Math.abs(Math.log(x / sourceBpm)) - Math.abs(Math.log(y / sourceBpm)));
  return Math.round(options[0] ?? genreBpm);
}

/**
 * The crossfader, as two gains. 0 = all vocal side, 100 = all beat side,
 * 50 = even. Neither side ever drops below a quarter: a mashup where one
 * record vanishes is not a mashup.
 */
export function blendGains(dominance) {
  const d = Math.min(100, Math.max(0, Number(dominance ?? 50))) / 100;
  const vocal = 0.25 + 0.75 * (1 - d) ** 0.7;
  const beat = 0.25 + 0.75 * d ** 0.7;
  const top = Math.max(vocal, beat);
  return { vocal: round2(vocal / top), beat: round2(beat / top) };
}

/** rubberband pitch factor for a semitone shift. */
export function pitchFactor(semitones) {
  return round4(2 ** (Number(semitones || 0) / 12));
}

/** Clamp a clip length to what the card renders in reasonable time. */
export function clipSeconds(value, fallback = 60) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(10, Math.min(180, Math.round(n)));
}

/** A sample region: 1-30 s, starting inside the record. */
export function sampleRegion(start, seconds, total) {
  const len = Math.max(1, Math.min(30, Number(seconds) || 4));
  const max = Math.max(0, (Number(total) || 0) - len);
  const s = Math.max(0, Math.min(max || Number(start) || 0, Number(start) || 0));
  return { start: round2(s), seconds: round2(len) };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
function round4(n) {
  return Math.round(n * 10000) / 10000;
}

/** yt-dlp's own words ("ERROR: [youtube] xyz: …") turned into what a person can act on. */
export function plainLinkError(raw) {
  const m = raw.toLowerCase();
  if (/unavailable|does not exist|not found|404|removed|terminated/.test(m)) return "That video can't be found. It may be private, removed or mistyped. Check the link or upload the song file instead.";
  if (/private|sign in|login|members|age/.test(m)) return "That video needs a sign-in to watch, so it can't be fetched. Upload the song file instead.";
  if (/unsupported url|no video formats|unable to extract/.test(m)) return "That link doesn't lead to a song this studio can read. Paste a YouTube, TikTok or SoundCloud link, or upload the file.";
  if (/timed out|network|connection|resolve/.test(m)) return "The internet didn't answer while fetching that link. Try again in a moment.";
  if (/max-filesize|larger than/.test(m)) return "That video is too long to fetch. Use a shorter one or upload a trimmed song.";
  return "That link couldn't be fetched. Try again, or upload the song file instead.";
}
