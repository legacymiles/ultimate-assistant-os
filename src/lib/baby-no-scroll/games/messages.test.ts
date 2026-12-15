import { describe, it, expect } from "vitest";
import {
  BABY_SETS,
  FRIENDS,
  PICS,
  PICTURE_WORDS,
  SPELL_WORDS,
  STRUGGLE_WRONG,
  acceptLetter,
  askMode,
  babyLetters,
  babySticker,
  babyStickers,
  cardsFor,
  challengeCount,
  friendById,
  ghostFor,
  ghostLetters,
  letterReply,
  lettersForCards,
  makeChallenges,
  milestoneDue,
  normalizeTyped,
  replyFor,
  rotateCard,
  starsFor,
  toddlerAsk,
  toddlerReply,
  wordLengthsFor,
} from "./messages";

const bear = friendById("bear");

describe("friends and pictures", () => {
  it("has four distinct friends with voices", () => {
    expect(FRIENDS.map((f) => f.id)).toEqual(["bear", "bunny", "robot", "dino"]);
    for (const f of FRIENDS) {
      expect(f.pitch).toBeGreaterThan(0);
      expect(f.pitch).toBeLessThanOrEqual(2);
      expect(f.hello.length).toBeGreaterThan(5);
    }
  });

  it("every word and sticker has a drawn picture", () => {
    for (const p of PICTURE_WORDS) {
      expect(PICS).toContain(p.pic);
      expect(PICS).toContain(p.sticker);
      expect(p.reply.length).toBeGreaterThan(0);
    }
    for (const s of SPELL_WORDS) {
      expect(PICS).toContain(s.pic);
      expect(s.word).toMatch(/^[A-Z]{3,5}$/);
    }
  });

  it("toddler replies match the card", () => {
    expect(toddlerReply("CAT")).toEqual({ text: "Meow!", sticker: "cat", sound: "meow" });
    expect(toddlerReply("LOVE YOU").sticker).toBe("heart");
    expect(toddlerReply("NOPE").text).toBe("Yay!");
  });

  it("answers every letter, with a word where there is one", () => {
    expect(letterReply("c")).toMatchObject({ text: "C is for CAT!", sticker: "cat" });
    for (const L of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
      const r = letterReply(L);
      expect(r.text.startsWith(L)).toBe(true);
      expect(PICS).toContain(r.sticker);
    }
  });
});

describe("free chat replies", () => {
  it("answers greetings, love and its own name", () => {
    expect(replyFor("hi", bear).text).toMatch(/^Hi!/);
    expect(replyFor("I LOVE YOU", bear).text).toMatch(/love you too/i);
    expect(replyFor("BEAR", bear).text).toMatch(/That's me/);
    expect(replyFor("BUNNY", bear).text).toMatch(/Bunny is my best friend/);
    expect(replyFor("MY CAT", bear).sound).toBe("meow");
    expect(replyFor("RED", friendById("robot")).text).toMatch(/Red is so pretty! I love blue/);
  });

  it("never echoes what the child typed", () => {
    for (const junk of ["ZXQV", "POOPYHEAD", "ASDFGH", "QWERTY BLAH", "XYZZY"]) {
      for (const f of FRIENDS) {
        const r = replyFor(junk, f);
        for (const word of junk.split(" ")) expect(r.text.toUpperCase()).not.toContain(word);
      }
    }
  });

  it("almost always asks something back, and is deterministic", () => {
    const inputs = ["HI", "LOVE", "SAD", "GOOD", "MOM", "DOG", "PINK", "PIZZA", "CAR", "PLAY", "YES", "NO", "ABC", "QQQ"];
    for (const i of inputs) {
      const r = replyFor(i, bear);
      expect(r.text).toMatch(/\?$/);
      expect(replyFor(i, bear)).toEqual(r);
    }
    expect(replyFor("BYE", bear).text).toMatch(/Bye bye/);
  });

  it("normalises typing", () => {
    expect(normalizeTyped("hi  there!! 123")).toBe("HI THERE ");
    expect(normalizeTyped(" a")).toBe("A");
    expect(normalizeTyped("A".repeat(40))).toHaveLength(24);
  });
});

describe("babies", () => {
  it("six letters a set, rotating through the alphabet", () => {
    for (const set of BABY_SETS) expect(set).toHaveLength(6);
    expect(babyLetters(1, 0)).toEqual(["A", "B", "C", "D", "E", "F"]);
    expect(babyLetters(1, 1)).toEqual(["G", "H", "I", "J", "K", "L"]);
    expect(babyLetters(1, BABY_SETS.length)).toEqual(babyLetters(1, 0));
  });

  it("more sticker kinds at higher levels", () => {
    expect(babyStickers(1).length).toBeLessThan(babyStickers(8).length);
    for (let n = 0; n < 20; n++) expect(babyStickers(3)).toContain(babySticker(3, n));
  });
});

describe("toddlers", () => {
  it("level 1 is the four starter cards; more cards later, no duplicates", () => {
    expect(cardsFor(1, 5).map((c) => c.word)).toEqual(["CAT", "DOG", "CAR", "LOVE YOU"]);
    for (let l = 2; l <= 10; l++) {
      const cards = cardsFor(l, l * 13);
      expect(new Set(cards).size).toBe(cards.length);
      expect(cards.map((c) => c.word)).toContain("HI");
      expect(cards.map((c) => c.word)).toContain("LOVE YOU");
    }
    expect(cardsFor(8, 1).length).toBeGreaterThan(cardsFor(2, 1).length);
  });

  it("letters come from the cards on screen", () => {
    const cards = cardsFor(1, 0);
    expect(lettersForCards(cards, 4)).toEqual(["C", "D", "L"]);
    expect(lettersForCards(cardsFor(8, 3), 4).length).toBeLessThanOrEqual(4);
  });

  it("rotating a card keeps the count and brings a new word", () => {
    const cards = cardsFor(3, 9);
    const next = rotateCard(cards, 4);
    expect(next).toHaveLength(cards.length);
    expect(new Set(next).size).toBe(next.length);
    expect(next.filter((c) => !cards.includes(c))).toHaveLength(1);
  });

  it("asks for a card from level 4, by word only from level 7", () => {
    const cards = cardsFor(5, 2);
    expect(askMode(3)).toBe("none");
    expect(toddlerAsk(3, 1, cards, 0)).toBeNull();
    expect(toddlerAsk(5, 0, cards, 0)).toBeNull();
    const a = toddlerAsk(5, 1, cards, 0);
    expect(a && cards.map((c) => c.word)).toContain(a?.word);
    expect(a?.showPicture).toBe(true);
    expect(toddlerAsk(8, 3, cardsFor(8, 2), 1)?.showPicture).toBe(false);
  });

  it("milestones are spaced out", () => {
    expect(milestoneDue(5, 5, -100, 0)).toBe(true);
    expect(milestoneDue(4, 5, -100, 0)).toBe(false);
    expect(milestoneDue(10, 5, 0, 10)).toBe(false);
    expect(milestoneDue(10, 5, 0, 25)).toBe(true);
  });
});

describe("kids: spelling", () => {
  it("ghost, word length and count change with the level", () => {
    expect([1, 3, 4, 6, 7, 10].map(ghostFor)).toEqual(["all", "all", "first", "first", "none", "none"]);
    expect(wordLengthsFor(1)).toEqual([3]);
    expect(wordLengthsFor(10)).toEqual([4, 5]);
    expect(challengeCount(1)).toBe(1);
    expect(challengeCount(10)).toBe(3);
  });

  it("builds rounds that fit the level, reproducibly", () => {
    for (let l = 1; l <= 10; l++) {
      for (let seed = 0; seed < 20; seed++) {
        const cs = makeChallenges(l, seed);
        expect(cs).toHaveLength(challengeCount(l));
        expect(new Set(cs.map((c) => c.word)).size).toBe(cs.length);
        for (const c of cs) {
          expect(wordLengthsFor(l)).toContain(c.word.length);
          expect(c.ghost).toBe(ghostFor(l));
          if (c.mode === "build") {
            expect(l).toBeGreaterThanOrEqual(5);
            const letters = c.word.split("").sort().join("");
            const tiles = c.tiles.slice().sort().join("");
            if (l >= 8) {
              expect(c.tiles).toHaveLength(c.word.length + 2);
              for (const ch of c.word) expect(c.tiles).toContain(ch);
            } else {
              expect(tiles).toBe(letters);
            }
            expect(c.tiles.join("").startsWith(c.word)).toBe(false);
          } else {
            expect(c.tiles).toEqual([]);
          }
        }
        expect(makeChallenges(l, seed)).toEqual(cs);
      }
    }
    expect(makeChallenges(1, 3)[0].mode).toBe("spell");
    expect(makeChallenges(5, 3).map((c) => c.mode)).toEqual(["spell", "build"]);
  });

  it("ghost letters and letter checking", () => {
    expect(ghostLetters("CAT", "all")).toEqual(["C", "A", "T"]);
    expect(ghostLetters("CAT", "first")).toEqual(["C", null, null]);
    expect(ghostLetters("CAT", "none")).toEqual([null, null, null]);
    expect(acceptLetter("CAT", "", "C")).toBe(true);
    expect(acceptLetter("CAT", "C", "T")).toBe(false);
    expect(acceptLetter("CAT", "CAT", "S")).toBe(false);
  });

  it("stars by mistakes per word", () => {
    expect(starsFor(0, 1)).toBe(3);
    expect(starsFor(1, 1)).toBe(3);
    expect(starsFor(3, 1)).toBe(2);
    expect(starsFor(9, 1)).toBe(1);
    expect(starsFor(6, 3)).toBe(2);
    expect(STRUGGLE_WRONG).toBe(6);
  });
});
