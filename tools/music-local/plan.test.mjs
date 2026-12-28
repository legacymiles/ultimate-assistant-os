import { test } from "node:test";
import assert from "node:assert/strict";
import { blendGains, clipSeconds, genreTempoFor, parseKey, pitchFactor, sampleRegion, semitoneShift, plainLinkError, splitStretch, tempoRatio } from "./plan.mjs";

test("parseKey reads sharps, flats and minor", () => {
  assert.deepEqual(parseKey("F# minor"), { tonic: 6, mode: "minor" });
  assert.deepEqual(parseKey("Bb major"), { tonic: 10, mode: "major" });
  assert.deepEqual(parseKey("Am"), { tonic: 9, mode: "minor" });
  assert.equal(parseKey("nonsense"), null);
});

test("semitoneShift takes the short way round and respects relative keys", () => {
  assert.equal(semitoneShift("C major", "D major"), 2);
  assert.equal(semitoneShift("C major", "A# major"), -2);
  assert.equal(semitoneShift("A minor", "C major"), 0);
  assert.equal(semitoneShift("C major", "F# major"), 6);
  assert.ok(Math.abs(semitoneShift("E major", "D# major")) <= 6);
  assert.equal(semitoneShift("??", "C major"), 0);
});

test("tempoRatio prefers half/double time to a big stretch", () => {
  assert.equal(tempoRatio(120, 120), 1);
  // 94 -> 142 is 1.51x; half-time 71 is 0.755x, nearer to 1.
  assert.ok(Math.abs(tempoRatio(94, 142) - 0.7553) < 0.001);
  assert.ok(Math.abs(tempoRatio(100, 104) - 1.04) < 0.001);
  assert.equal(tempoRatio(0, 120), 1);
});

test("genreTempoFor picks the nearest of genre, half and double", () => {
  assert.equal(genreTempoFor(94, 142), 71);
  assert.equal(genreTempoFor(128, 124), 124);
  assert.equal(genreTempoFor(70, 140), 70);
  assert.equal(genreTempoFor(0, 100), 100);
});

test("blendGains keeps both sides audible and normalises", () => {
  const even = blendGains(50);
  assert.equal(even.vocal, even.beat);
  const vocalHeavy = blendGains(0);
  assert.equal(vocalHeavy.vocal, 1);
  assert.ok(vocalHeavy.beat >= 0.25);
  const beatHeavy = blendGains(100);
  assert.equal(beatHeavy.beat, 1);
  assert.ok(beatHeavy.vocal >= 0.25);
});

test("pitchFactor and clamps", () => {
  assert.equal(pitchFactor(12), 2);
  assert.equal(pitchFactor(0), 1);
  assert.equal(clipSeconds(500), 180);
  assert.equal(clipSeconds("x", 45), 45);
  assert.deepEqual(sampleRegion(200, 8, 100), { start: 92, seconds: 8 });
  assert.deepEqual(sampleRegion(10, 4, 100), { start: 10, seconds: 4 });
});

test("splitStretch keeps a small change on the vocal, splits a big one", () => {
  assert.deepEqual(splitStretch(1.1), { vocal: 1.1, beat: 1 });
  const s = splitStretch(1.37);
  assert.ok(Math.abs(s.vocal - 1.1705) < 0.001);
  assert.ok(Math.abs(s.vocal * s.beat - 1) < 0.001);
  assert.deepEqual(splitStretch(0), { vocal: 1, beat: 1 });
});

test("plainLinkError says what to do, never yt-dlp's own words", () => {
  const gone = plainLinkError("ERROR: [youtube] zzzzzzzzzzz: This video is unavailable");
  assert.match(gone, /can't be found/);
  assert.doesNotMatch(gone, /ERROR|\[youtube\]/);
  assert.match(plainLinkError("ERROR: Sign in to confirm your age"), /sign-in/);
  assert.match(plainLinkError("ERROR: Unsupported URL: https://x.y"), /doesn't lead to a song/);
  assert.match(plainLinkError("something odd"), /upload the song file/);
});
