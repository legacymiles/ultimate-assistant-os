// ---------------------------------------------------------------------------
// Creative memory — what has this video already shown?
//
// Two sentences can be the same picture: "a man counting money at a table" and
// "close-up on hands counting cash in a car". So an idea is remembered as the
// set of THINGS in it, with everyday synonyms folded together and camera words
// thrown away, and two ideas are the same when most of the smaller one is
// already in the bigger one.
// ---------------------------------------------------------------------------

import { contentWords } from "../direction/lyrics";

/** Different words, one picture. */
const SAME: string[][] = [
  ["money", "cash", "bills", "bill", "dollar", "dollars", "banknote", "banknotes", "stack", "stacks", "coin", "coins", "bank", "bands", "racks"],
  ["phone", "phones", "call", "calls", "called", "calling", "text", "texts", "texting", "dial", "ringing", "cellphone", "voicemail"],
  ["car", "cars", "whip", "truck", "vehicle", "ride", "riding", "drive", "drives", "driving", "drove", "highway", "motorway", "benz", "wheel"],
  ["door", "doors", "doorway", "leave", "leaves", "leaving", "left", "exit"],
  ["rain", "raining", "rainy", "storm", "puddle", "puddles"],
  ["cry", "cries", "crying", "tear", "tears", "weep", "weeping"],
  ["drink", "drinks", "drinking", "bottle", "bottles", "glass", "whiskey", "liquor", "champagne"],
  ["jewelry", "jewellery", "chain", "chains", "diamond", "diamonds", "ring", "rings", "watch", "ice"],
  ["dance", "dances", "dancing", "dancer", "dancers"],
  ["crowd", "crowds", "audience", "people"],
  ["city", "skyline", "downtown", "streets", "street"],
  ["fire", "flame", "flames", "burn", "burning", "burns"],
  ["photo", "photos", "photograph", "photographs", "picture", "pictures"],
  ["mirror", "mirrors", "reflection", "reflections"],
  ["bed", "beds", "sleep", "sleeping", "asleep"],
  ["dog", "dogs", "puppy", "pup"],
  ["child", "children", "kid", "kids", "boy", "girl"],
  ["gun", "guns", "pistol", "weapon"],
  ["police", "cop", "cops", "officer", "officers"],
  ["window", "windows"], ["hand", "hands"], ["count", "counts", "counting", "counted"], ["walk", "walks", "walking", "walked"],
  ["run", "runs", "running", "ran"], ["light", "lights", "lamp", "lamps"],
];
const FOLD = new Map(SAME.flatMap((g) => g.map((w) => [w, g[0]] as const)));

/** Words that say how it is filmed, not what is in it. */
const CAMERA = new Set(
  "shot shots camera close closeup wide medium tight slow slowly motion frame framed framing lens angle push pull pan tilt dolly tracking drifts drift holds hold held static handheld cinematic light lit dark scene scenes moment across through behind along against still only empty around while into onto toward towards over single one two three last first same almost nothing everything something someone somebody".split(" "),
);

/** The things in a picture. */
export function thingsIn(text: string): Set<string> {
  return new Set(contentWords(text).filter((w) => !CAMERA.has(w)).map((w) => FOLD.get(w) ?? (w.length > 4 ? w.replace(/(?:ies|es|s)$/, "") : w)));
}

/** 0–1: how much of the smaller idea is already in the bigger one. `ignore` = words every scene shares. */
export function sameness(a: string, b: string, ignore: Set<string> = new Set()): number {
  const x = [...thingsIn(a)].filter((w) => !ignore.has(w));
  const y = new Set([...thingsIn(b)].filter((w) => !ignore.has(w)));
  const small = Math.min(x.length, y.size);
  // Too little left to judge: call them different rather than block a short idea.
  if (small < 2) return x.length && x.every((w) => y.has(w)) && x.length === y.size ? 1 : 0;
  return x.filter((w) => y.has(w)).length / small;
}

export const REPEATED = 0.5;

/** Everything shown so far in one production. */
export class ShownIdeas {
  private shown: { visual: string; at: number }[] = [];
  constructor(private ignore: Set<string> = new Set(), before: string[] = []) {
    for (const v of before) this.shown.push({ visual: v, at: -1 });
  }
  add(visual: string, at = 0) {
    this.shown.push({ visual, at });
  }
  /** The most similar thing already shown, 0–1. */
  worst(visual: string): number {
    return this.shown.reduce((m, s) => Math.max(m, sameness(visual, s.visual, this.ignore)), 0);
  }
  has(visual: string): boolean {
    return this.worst(visual) >= REPEATED;
  }
}

/**
 * Is this picture just the line acted out? Shared THINGS between the words sung
 * and what is on screen. Things the person asked for in their own brief don't
 * count: a dog in a video about a dog is the story, not an illustration.
 */
export function isIllustration(visual: string, lyric: string, brief: string): boolean {
  const asked = thingsIn(brief);
  const seen = thingsIn(visual);
  const sung = [...thingsIn(lyric)].filter((w) => !asked.has(w));
  if (!sung.length) return false;
  const hit = sung.filter((w) => seen.has(w)).length;
  return hit >= 2 || (hit === 1 && sung.length <= 3);
}
