// ---------------------------------------------------------------------------
// Message Friends — the pure half: who the friends are, what they say back,
// which words and letters each age gets, and how a spelling round is built.
//
// Design decisions, in plain words:
//
//   - Everything is canned and offline. The friends are four fictional
//     characters (Bear, Bunny, Robot, Dino). Nothing here reaches a network,
//     a contact or a real person, and nothing a child types is ever repeated
//     back: a reply only ever contains words from the whitelists below. A
//     three-year-old mashing the keyboard can spell anything, and the friend
//     must never read it out.
//   - Every reply asks something back ("Do you have a pet?"), because a chat
//     that answers and stops is a chat a child leaves. A question is what
//     makes them type again.
//   - The same word list drives the toddler cards, the letter replies ("C is
//     for CAT!") and the spelling challenges, so every word a child meets has
//     a drawn picture behind it.
//   - Spelling rounds are made from a seed, so a level is reproducible and
//     testable, and get harder in three separate ways: longer words, less of
//     the ghost word to type over, and (from level 5) a second mechanic —
//     build the word from jumbled tiles, with decoys from level 8.
// ---------------------------------------------------------------------------

export type FriendId = "bear" | "bunny" | "robot" | "dino";

export type PicId =
  | "cat" | "dog" | "sun" | "car" | "ball" | "mom" | "dad" | "hand" | "heart" | "fish" | "star"
  | "moon" | "duck" | "cake" | "bus" | "tree" | "boat" | "frog" | "kite" | "egg" | "hat" | "cup"
  | "pig" | "cow" | "bed" | "bee" | "apple" | "cloud" | "house" | "train" | "balloon" | "rainbow"
  | "flower";

/** Every picture the game can draw. The component's painter covers all of them. */
export const PICS: readonly PicId[] = [
  "cat", "dog", "sun", "car", "ball", "mom", "dad", "hand", "heart", "fish", "star", "moon", "duck",
  "cake", "bus", "tree", "boat", "frog", "kite", "egg", "hat", "cup", "pig", "cow", "bed", "bee",
  "apple", "cloud", "house", "train", "balloon", "rainbow", "flower",
];

export type SoundKind =
  | "meow" | "woof" | "vroom" | "boing" | "quack" | "moo" | "oink" | "buzz" | "ribbit" | "beep"
  | "choo" | "twinkle" | "yum" | "giggle" | "kiss" | "blub" | "hello" | "cheer" | "snore" | "roar"
  | "splash";

export interface Friend {
  id: FriendId;
  name: string;
  /** The friend's colour: their avatar, their bubbles, the chat's sky. */
  hue: number;
  /** Speech pitch and rate for say(): Bear low, Bunny high, Robot very low and slow. */
  pitch: number;
  rate: number;
  food: string;
  play: string;
  colour: string;
  /** Their signature noise, played when they say hello. */
  sound: SoundKind;
  hello: string;
}

export const FRIENDS: readonly Friend[] = [
  { id: "bear", name: "Bear", hue: 28, pitch: 0.6, rate: 0.9, food: "honey", play: "hide and seek", colour: "orange", sound: "giggle", hello: "Hi! I'm Bear! Do you like honey?" },
  { id: "bunny", name: "Bunny", hue: 330, pitch: 1.8, rate: 1.05, food: "carrots", play: "hop hop hop", colour: "pink", sound: "giggle", hello: "Hi! I'm Bunny! Can you hop like me?" },
  { id: "robot", name: "Robot", hue: 195, pitch: 0.35, rate: 0.85, food: "shiny bolts", play: "beep beep dancing", colour: "blue", sound: "beep", hello: "Beep boop! I'm Robot! Do you like robots?" },
  { id: "dino", name: "Dino", hue: 125, pitch: 1.05, rate: 1, food: "crunchy leaves", play: "stomp stomp", colour: "green", sound: "roar", hello: "Rawr! I'm Dino! Do you like dinosaurs?" },
];

export function friendById(id: FriendId): Friend {
  return FRIENDS.find((f) => f.id === id) ?? FRIENDS[0];
}

// --- words with pictures -------------------------------------------------------

export interface PictureWord {
  word: string;
  pic: PicId;
  /** What a friend answers when a toddler sends this card. */
  reply: string;
  sound: SoundKind;
  /** The sticker the friend sends back. */
  sticker: PicId;
}

export const PICTURE_WORDS: readonly PictureWord[] = [
  { word: "CAT", pic: "cat", reply: "Meow!", sound: "meow", sticker: "cat" },
  { word: "DOG", pic: "dog", reply: "Woof woof!", sound: "woof", sticker: "dog" },
  { word: "SUN", pic: "sun", reply: "So sunny!", sound: "twinkle", sticker: "sun" },
  { word: "CAR", pic: "car", reply: "Vroom vroom!", sound: "vroom", sticker: "car" },
  { word: "BALL", pic: "ball", reply: "Bounce bounce!", sound: "boing", sticker: "ball" },
  { word: "MOM", pic: "mom", reply: "Hugs for Mom!", sound: "kiss", sticker: "heart" },
  { word: "DAD", pic: "dad", reply: "Hi Dad! High five!", sound: "hello", sticker: "hand" },
  { word: "HI", pic: "hand", reply: "Hi hi!", sound: "hello", sticker: "hand" },
  { word: "LOVE YOU", pic: "heart", reply: "Love you too!", sound: "kiss", sticker: "heart" },
  { word: "FISH", pic: "fish", reply: "Blub blub!", sound: "blub", sticker: "fish" },
  { word: "DUCK", pic: "duck", reply: "Quack quack!", sound: "quack", sticker: "duck" },
  { word: "COW", pic: "cow", reply: "Moo!", sound: "moo", sticker: "cow" },
  { word: "PIG", pic: "pig", reply: "Oink oink!", sound: "oink", sticker: "pig" },
  { word: "BEE", pic: "bee", reply: "Buzz buzz!", sound: "buzz", sticker: "bee" },
  { word: "FROG", pic: "frog", reply: "Ribbit!", sound: "ribbit", sticker: "frog" },
  { word: "BUS", pic: "bus", reply: "Beep beep!", sound: "beep", sticker: "bus" },
  { word: "TRAIN", pic: "train", reply: "Choo choo!", sound: "choo", sticker: "train" },
  { word: "STAR", pic: "star", reply: "Twinkle twinkle!", sound: "twinkle", sticker: "star" },
  { word: "MOON", pic: "moon", reply: "Night night!", sound: "snore", sticker: "moon" },
  { word: "CAKE", pic: "cake", reply: "Yum yum!", sound: "yum", sticker: "cake" },
  { word: "BOAT", pic: "boat", reply: "Splish splash!", sound: "splash", sticker: "boat" },
  { word: "APPLE", pic: "apple", reply: "Crunch! Yum!", sound: "yum", sticker: "apple" },
];

export function pictureWord(word: string): PictureWord | undefined {
  return PICTURE_WORDS.find((p) => p.word === word);
}

export interface Reply {
  text: string;
  /** A sticker the friend sends with it, or null for words only. */
  sticker: PicId | null;
  sound: SoundKind;
}

/** A toddler sent a card: the short, matching answer ("Meow!" + a cat). */
export function toddlerReply(word: string): Reply {
  const p = pictureWord(word);
  if (!p) return { text: "Yay!", sticker: "star", sound: "giggle" };
  return { text: p.reply, sticker: p.sticker, sound: p.sound };
}

/** Words for spelling: short, concrete and every one has a picture. */
export const SPELL_WORDS: readonly { word: string; pic: PicId }[] = [
  { word: "CAT", pic: "cat" }, { word: "DOG", pic: "dog" }, { word: "SUN", pic: "sun" },
  { word: "CAR", pic: "car" }, { word: "BUS", pic: "bus" }, { word: "EGG", pic: "egg" },
  { word: "HAT", pic: "hat" }, { word: "CUP", pic: "cup" }, { word: "PIG", pic: "pig" },
  { word: "COW", pic: "cow" }, { word: "BED", pic: "bed" }, { word: "BEE", pic: "bee" },
  { word: "MOM", pic: "mom" }, { word: "DAD", pic: "dad" },
  { word: "BALL", pic: "ball" }, { word: "FISH", pic: "fish" }, { word: "STAR", pic: "star" },
  { word: "MOON", pic: "moon" }, { word: "DUCK", pic: "duck" }, { word: "CAKE", pic: "cake" },
  { word: "TREE", pic: "tree" }, { word: "BOAT", pic: "boat" }, { word: "FROG", pic: "frog" },
  { word: "KITE", pic: "kite" },
  { word: "APPLE", pic: "apple" }, { word: "CLOUD", pic: "cloud" }, { word: "HOUSE", pic: "house" },
  { word: "TRAIN", pic: "train" }, { word: "HEART", pic: "heart" },
];

/** "C is for CAT!" — a letter a toddler sent, answered with a word and its picture. */
export function letterReply(letter: string): Reply {
  const L = letter.toUpperCase().slice(0, 1);
  const pw = PICTURE_WORDS.find((p) => p.word.startsWith(L) && !p.word.includes(" "));
  if (pw) return { text: `${L} is for ${pw.word}!`, sticker: pw.pic, sound: pw.sound };
  const sw = SPELL_WORDS.find((s) => s.word.startsWith(L));
  if (sw) return { text: `${L} is for ${sw.word}!`, sticker: sw.pic, sound: "twinkle" };
  return { text: `${L}! What a great letter!`, sticker: "star", sound: "twinkle" };
}

// --- seeded randomness -----------------------------------------------------------

/** mulberry32: a tiny seeded PRNG, so a level is the same every time it is tested. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(xs: readonly T[], r: () => number): T[] {
  const out = xs.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

const clampLevel = (level: number) => Math.max(1, Math.min(10, Math.round(level) || 1));

// --- babies ----------------------------------------------------------------------

/** Six letters at a time; the set rotates so a baby meets the whole alphabet. */
export const BABY_SETS: readonly (readonly string[])[] = [
  ["A", "B", "C", "D", "E", "F"],
  ["G", "H", "I", "J", "K", "L"],
  ["M", "N", "O", "P", "Q", "R"],
  ["S", "T", "U", "V", "W", "X"],
  ["Y", "Z", "A", "B", "M", "O"],
];

export function babyLetters(level: number, rotation: number): readonly string[] {
  const i = (clampLevel(level) - 1 + Math.max(0, Math.floor(rotation))) % BABY_SETS.length;
  return BABY_SETS[i];
}

/** Taps before the letters change. Older babies get new letters sooner. */
export function babyRotateEvery(level: number): number {
  return clampLevel(level) >= 5 ? 4 : 6;
}

export const BABY_STICKERS: readonly PicId[] = [
  "heart", "star", "balloon", "rainbow", "flower", "sun", "duck", "moon", "fish", "cake", "kite", "ball",
];

/** More levels, more kinds of sticker coming back. */
export function babyStickers(level: number): readonly PicId[] {
  return BABY_STICKERS.slice(0, Math.min(BABY_STICKERS.length, 3 + clampLevel(level)));
}

export function babySticker(level: number, n: number): PicId {
  const list = babyStickers(level);
  return list[((n * 5) % list.length + list.length) % list.length];
}

// --- toddlers --------------------------------------------------------------------

/** Level 1's cards: four things every toddler knows by sight and sound. */
export const TODDLER_STARTER: readonly string[] = ["CAT", "DOG", "CAR", "LOVE YOU"];

export function cardCount(level: number): number {
  const l = clampLevel(level);
  return l <= 1 ? 4 : l <= 6 ? 6 : 8;
}

export function cardsFor(level: number, seed: number): PictureWord[] {
  const l = clampLevel(level);
  if (l <= 1) return TODDLER_STARTER.map((w) => pictureWord(w)).filter((p): p is PictureWord => !!p);
  const n = cardCount(l);
  const pool = shuffle(PICTURE_WORDS, rng(seed));
  // HI and LOVE YOU are the two messages every child wants to send, so they stay.
  const must = ["HI", "LOVE YOU"].map((w) => pictureWord(w)).filter((p): p is PictureWord => !!p);
  const rest = pool.filter((p) => !must.includes(p)).slice(0, n - must.length);
  return shuffle([...must, ...rest], rng(seed + 7));
}

/** Swap one card for a fresh word not on screen (after a milestone). */
export function rotateCard(cards: readonly PictureWord[], seed: number): PictureWord[] {
  const r = rng(seed);
  const fresh = PICTURE_WORDS.filter((p) => !cards.includes(p));
  if (!fresh.length || !cards.length) return cards.slice();
  const out = cards.slice();
  const i = Math.floor(r() * out.length);
  out[i] = fresh[Math.floor(r() * fresh.length)];
  return out;
}

/** The big letters under the cards: the first letters of the cards on screen. */
export function lettersForCards(cards: readonly PictureWord[], max: number): string[] {
  const out: string[] = [];
  for (const c of cards) {
    const L = c.word[0];
    if (!out.includes(L)) out.push(L);
    if (out.length >= max) break;
  }
  return out;
}

export type AskMode = "none" | "picture" | "word";

/** Level 4+: the friend asks for a card. Level 7+: by its word only, no picture. */
export function askMode(level: number): AskMode {
  const l = clampLevel(level);
  return l < 4 ? "none" : l < 7 ? "picture" : "word";
}

export interface Ask {
  word: string;
  pic: PicId;
  showPicture: boolean;
}

/** Every other turn from level 4, the friend asks for a card that is on screen. */
export function toddlerAsk(level: number, turn: number, cards: readonly PictureWord[], seed: number): Ask | null {
  const mode = askMode(level);
  if (mode === "none" || !cards.length || turn % 2 !== 1) return null;
  const c = cards[Math.abs(Math.floor(seed + turn * 3)) % cards.length];
  return { word: c.word, pic: c.pic, showPicture: mode === "picture" };
}

/** A sandbox milestone: every `every` messages, never closer than `gap` seconds. */
export function milestoneDue(count: number, every: number, lastAt: number, now: number, gap = 20): boolean {
  return count > 0 && count % every === 0 && now - lastAt >= gap;
}

// --- kids: spelling ------------------------------------------------------------------

export type Ghost = "all" | "first" | "none";

/** Levels 1–3 show the whole word to type over, 4–6 the first letter, 7+ nothing. */
export function ghostFor(level: number): Ghost {
  const l = clampLevel(level);
  return l <= 3 ? "all" : l <= 6 ? "first" : "none";
}

export function wordLengthsFor(level: number): number[] {
  const l = clampLevel(level);
  if (l <= 3) return [3];
  if (l <= 6) return [3, 4];
  if (l <= 8) return [4];
  return [4, 5];
}

const COUNTS = [1, 1, 2, 2, 2, 2, 3, 3, 3, 3];

export function challengeCount(level: number): number {
  return COUNTS[clampLevel(level) - 1];
}

export interface Challenge {
  mode: "spell" | "build";
  word: string;
  pic: PicId;
  ghost: Ghost;
  /** Build mode only: the jumbled letters (plus decoys from level 8). */
  tiles: string[];
}

const DECOYS = "BDFGKLMNPRSTW";

export function makeChallenges(level: number, seed: number): Challenge[] {
  const l = clampLevel(level);
  const r = rng(seed * 31 + l);
  const lengths = wordLengthsFor(l);
  const pool = shuffle(SPELL_WORDS.filter((s) => lengths.includes(s.word.length)), r);
  const n = challengeCount(l);
  const ghost = ghostFor(l);
  const out: Challenge[] = [];
  for (let i = 0; i < n; i++) {
    const w = pool[i % pool.length];
    const mode: Challenge["mode"] = l >= 5 && i % 2 === 1 ? "build" : "spell";
    let tiles: string[] = [];
    if (mode === "build") {
      const letters = w.word.split("");
      tiles = shuffle(letters, r);
      // A jumble that happens to come out in order is not a puzzle.
      for (let k = 0; k < 6 && tiles.join("") === w.word; k++) tiles = shuffle(letters, r);
      if (tiles.join("") === w.word) tiles = [...tiles.slice(1), tiles[0]];
      if (l >= 8) {
        const free = DECOYS.split("").filter((c) => !w.word.includes(c));
        const decoys = shuffle(free, r).slice(0, 2);
        tiles = shuffle([...tiles, ...decoys], r);
        if (tiles.join("").startsWith(w.word)) tiles.reverse();
      }
    }
    out.push({ mode, word: w.word, pic: w.pic, ghost, tiles });
  }
  return out;
}

/** The faint letters drawn in the compose bar for the child to type over. */
export function ghostLetters(word: string, ghost: Ghost): (string | null)[] {
  return word.split("").map((c, i) => (ghost === "all" || (ghost === "first" && i === 0) ? c : null));
}

/** Is this the next letter of the word? Wrong letters are simply not entered. */
export function acceptLetter(word: string, typed: string, letter: string): boolean {
  return typed.length < word.length && word[typed.length] === letter;
}

/** Wrong letters in one word before the arcade is told the child is struggling. */
export const STRUGGLE_WRONG = 6;

/** 3 stars for at most a slip per word, 2 for a few, 1 for getting there anyway. */
export function starsFor(mistakes: number, count: number): 1 | 2 | 3 {
  const per = Math.max(0, mistakes) / Math.max(1, count);
  return per <= 1 ? 3 : per <= 3 ? 2 : 1;
}

export function challengeLine(c: Challenge): string {
  return c.mode === "spell" ? `Can you spell ${c.word}?` : "Use my letters to make this word!";
}

export function celebrateLine(word: string, n: number): string {
  const lines = [`Yay! You spelled ${word}!`, `Wow! ${word}! You did it!`, `Super speller! ${word}!`];
  return lines[Math.abs(Math.floor(n)) % lines.length];
}

/** Uppercase letters and single spaces only, at most 24 characters. */
export function normalizeTyped(s: string): string {
  return s
    .toUpperCase()
    .replace(/[^A-Z ]/g, "")
    .replace(/ {2,}/g, " ")
    .replace(/^ /, "")
    .slice(0, 24);
}

// --- kids: free chat ------------------------------------------------------------------

interface Rule {
  words: readonly string[];
  reply: (f: Friend, hit: string) => Reply;
}

const FAMILY: Record<string, string> = {
  MOM: "mom", MOMMY: "mommy", MAMA: "mama", MUM: "mum", DAD: "dad", DADDY: "daddy", PAPA: "papa",
  NANA: "nana", GRANDMA: "grandma", GRANDPA: "grandpa", SISTER: "sister", BROTHER: "brother", BABY: "baby",
};
const COLOURS: Record<string, string> = {
  RED: "Red", BLUE: "Blue", GREEN: "Green", PINK: "Pink", PURPLE: "Purple", YELLOW: "Yellow",
  ORANGE: "Orange", BLACK: "Black", WHITE: "White", RAINBOW: "Rainbow",
};
const FOOD = ["PIZZA", "CAKE", "APPLE", "COOKIE", "BANANA", "MILK", "ICE", "CANDY", "PASTA", "EGG", "HONEY", "CARROT", "YUM"];
const VEHICLES = ["CAR", "BUS", "TRAIN", "BOAT", "PLANE", "TRUCK", "BIKE"];

const RULES: readonly Rule[] = [
  { words: ["BYE", "BYEBYE", "NIGHT"], reply: (f) => ({ text: `Bye bye! ${f.name} loves talking to you. Come back soon!`, sticker: "hand", sound: "kiss" }) },
  { words: ["HI", "HELLO", "HEY", "HIYA", "HII"], reply: () => ({ text: "Hi! I'm so happy you wrote to me! How are you?", sticker: "hand", sound: "hello" }) },
  { words: ["LOVE", "LUV"], reply: () => ({ text: "I love you too! Who else do you love?", sticker: "heart", sound: "kiss" }) },
  { words: ["SAD", "CRY", "HURT", "OUCH", "MAD", "SCARED"], reply: () => ({ text: "Oh no! Here is a big hug for you. What makes you smile?", sticker: "heart", sound: "kiss" }) },
  { words: ["GOOD", "HAPPY", "FINE", "GREAT", "OK", "OKAY", "COOL"], reply: () => ({ text: "Yay! I'm happy too! What should we play?", sticker: "star", sound: "giggle" }) },
  { words: ["BEAR", "BUNNY", "ROBOT", "DINO"], reply: (f, hit) => hit === f.name.toUpperCase()
      ? { text: "That's me! You wrote my name! Can you write your name?", sticker: "star", sound: "cheer" }
      : { text: `${hit[0]}${hit.slice(1).toLowerCase()} is my best friend! Who is your best friend?`, sticker: "heart", sound: "giggle" } },
  { words: Object.keys(FAMILY), reply: (_f, hit) => ({ text: `Say hi to your ${FAMILY[hit]} for me! Who else lives with you?`, sticker: "heart", sound: "hello" }) },
  { words: PICTURE_WORDS.filter((p) => ["meow", "woof", "quack", "moo", "oink", "buzz", "ribbit", "blub"].includes(p.sound)).map((p) => p.word),
    reply: (_f, hit) => { const p = pictureWord(hit); return { text: `${p ? p.reply : "Wow!"} I love ${hit.toLowerCase()}s! Do you have a pet?`, sticker: p ? p.sticker : "star", sound: p ? p.sound : "giggle" }; } },
  { words: Object.keys(COLOURS), reply: (f, hit) => ({ text: `${COLOURS[hit]} is so pretty! I love ${f.colour}. What is your favourite toy?`, sticker: "rainbow", sound: "twinkle" }) },
  { words: FOOD, reply: (f) => ({ text: `Yum! I love ${f.food}! What do you like to eat?`, sticker: "cake", sound: "yum" }) },
  { words: VEHICLES, reply: () => ({ text: "Vroom vroom! Where should we go?", sticker: "car", sound: "vroom" }) },
  { words: ["PLAY", "GAME", "TOY", "BALL", "FUN"], reply: (f) => ({ text: `Let's play! I like ${f.play}. What do you like to play?`, sticker: "ball", sound: "boing" }) },
  { words: ["YES", "YEAH", "YEP", "YA"], reply: () => ({ text: "Yay! Tell me more! What is your favourite animal?", sticker: "star", sound: "giggle" }) },
  { words: ["NO", "NOPE", "NAH"], reply: () => ({ text: "That's okay! What do you like best?", sticker: "flower", sound: "giggle" }) },
];

const DEFAULTS: readonly Reply[] = [
  { text: "Wow! Tell me more! What else do you like?", sticker: "star", sound: "giggle" },
  { text: "Ha ha! You are so fun! What do you like to do?", sticker: "balloon", sound: "giggle" },
  { text: "Silly letters! Can you type HI?", sticker: "hand", sound: "giggle" },
  { text: "I like talking to you! What is your favourite animal?", sticker: "heart", sound: "kiss" },
];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * The friend's answer to anything a child types. Matched by whole words
 * against the whitelists above; anything else gets a warm, rotating default.
 * The child's own text is never echoed: only whitelisted words can appear.
 */
export function replyFor(text: string, friend: Friend): Reply {
  const words = normalizeTyped(text).split(" ").filter(Boolean);
  for (const rule of RULES) {
    const hit = words.find((w) => rule.words.includes(w));
    if (hit) return rule.reply(friend, hit);
  }
  return DEFAULTS[hash(words.join(" ")) % DEFAULTS.length];
}

/** Seconds a kid gets to free-chat before the friend starts the spelling game. */
export const FREE_CHAT_WAIT = 8;
