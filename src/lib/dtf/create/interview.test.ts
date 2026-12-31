import { describe, expect, it } from "vitest";
import { alphaReport, type Pixels } from "./alpha";
import { cardLines, cleanBrief, draftBrief, drawPrompt, finishFor } from "./brief";
import { BACKDROPS } from "./craft";
import { dissolveIntoShirt } from "./fade";
import { halftoneFades } from "../halftone";
import { applyAnswer, matchAnswer, NO_TEXT, questionsFor, type Question } from "./interview";
import { exploreList, STARTER_STYLES } from "./styles";

const couple = cleanBrief({ mode: "design", kind: "illustration", subject: "a man with a baby bottle back to back with a pregnant woman in a hospital hallway", refRole: "copy", finish: "fade" });
const ask = (over: Partial<Parameters<typeof questionsFor>[0]> = {}) =>
  questionsFor({
    message: "turn this into a super cool t shirt design", brief: couple, style: null, photo: true, styles: STARTER_STYLES,
    styleChoices: [{ label: "Movie poster", line: "It already looks like one", style: "hollywood blockbuster", direction: "x" }, { label: "Pop art", direction: "flat dots" }, { label: "Retro screen print", direction: "faded inks" }, { label: "Comic cover", direction: "inked" }],
    wordChoices: ["Agent Daddy", "Mission: Parenthood", "The Due Date"], ...over,
  });
const [look, words] = ask();

describe("the two quick questions", () => {
  it("four looks, then No text first and three titles", () => {
    expect(look.choices.map((c) => c.label)).toEqual(["Movie poster", "Pop art", "Retro screen print", "Comic cover"]);
    expect(look.choices[0].styleId).toBe("starter-hollywood-blockbuster");
    expect(words.choices.map((c) => c.label)).toEqual([NO_TEXT, "Agent Daddy", "Mission: Parenthood", "The Due Date"]);
    expect(words.choices[0].words).toEqual([]);
  });
  it("still four and four when the artist gives nothing usable", () => {
    for (const kind of ["illustration", "logo", "meme", "portrait"]) for (const photo of [true, false]) {
      const q = questionsFor({ message: "a raccoon stealing money", brief: draftBrief("design", kind === "logo" ? "a logo for my bakery" : "a raccoon stealing money"), style: null, photo, styles: STARTER_STYLES, styleChoices: "junk", wordChoices: [{}, "one two three four five six seven", "no text"] });
      expect(q.map((x) => x.choices.length)).toEqual([4, 4]);
      expect(new Set(q[0].choices.map((c) => c.label)).size).toBe(4);
      expect(q[1].choices.filter((c) => !c.words?.length)).toHaveLength(1);
      for (const c of q[0].choices) if (c.styleId) expect(STARTER_STYLES.some((s) => s.id === c.styleId), c.label).toBe(true);
    }
  });
  it("never asks what was already said", () => {
    expect(ask({ style: STARTER_STYLES[0] }).map((q) => q.step)).toEqual(["words"]);
    expect(ask({ message: 'make it say "DAY ONE"' }).map((q) => q.step)).toEqual(["style"]);
    expect(ask({ message: "turn this into a shirt, no words", style: STARTER_STYLES[0] })).toEqual([]);
  });
});

describe("a typed reply picks the same answers as a click", () => {
  const pick = (q: Question, t: string) => matchAnswer(q, t, STARTER_STYLES)?.label ?? null;
  it.each([["1", "Movie poster"], ["b", "Pop art"], ["the third one", "Retro screen print"], ["Option 4", "Comic cover"], ["movie poster", "Movie poster"], ["go with pop art", "Pop art"], ["retro", "Retro screen print"], ["dark thriller", "Dark Thriller"], ["watercolour", "watercolour"]])("look: %s", (t, want) => expect(pick(look, t)).toBe(want));
  it.each([["no text", NO_TEXT], ["none", NO_TEXT], ["without words please", NO_TEXT], ["4", "The Due Date"], ["due date", "The Due Date"], ["the due date", "The Due Date"], ['"DAD: LOADING"', "DAD: LOADING"], ["Daddy Day Care", "Daddy Day Care"]])("words: %s", (t, want) => expect(pick(words, t)).toBe(want));
  it.each(["make it darker", "what do you think?", "put him on a beach", "can we do blue", "start over", "I want his face bigger"])("a request goes to the artist: %s", (t) => {
    expect(pick(words, t)).toBeNull();
    expect(pick(look, t)).toBeNull();
  });
  it("answers land on the brief", () => {
    const b = applyAnswer(couple, look, look.choices[0], STARTER_STYLES);
    expect(b.styleId).toBe("starter-hollywood-blockbuster");
    const free = applyAnswer(b, look, look.choices[1], STARTER_STYLES);
    expect(free.styleId).toBeUndefined();
    expect(free.direction).toBe("flat dots");
    expect(applyAnswer(b, words, words.choices[3]).text).toEqual(["The Due Date"]);
    expect(applyAnswer({ ...b, text: ["X"] }, words, words.choices[0]).text).toEqual([]);
  });
});

describe("the scene stays and there is no frame", () => {
  it("a realistic design fades, a badge or a cut-out request does not", () => {
    expect(finishFor(couple)).toBe("fade");
    expect(finishFor(draftBrief("design", "a logo for my bakery"))).toBe("cut");
    expect(finishFor(couple, { message: "remove the background" })).toBe("cut");
    expect(finishFor({ ...couple, finish: "cut" }, { message: "keep the background" })).toBe("fade");
    expect(finishFor(couple, { style: STARTER_STYLES.find((s) => s.name === "The Enamel Pin Collection") })).toBe("cut");
  });
  it("the drawer keeps the photo's people and place, fades to the shirt colour and draws no backdrop", () => {
    const style = STARTER_STYLES.find((s) => s.id === "starter-hollywood-blockbuster")!;
    const p = drawPrompt({ ...couple, shirtColor: "#111111", text: ["THE DUE DATE"] }, style, 0, { refs: 1 });
    expect(p.finish).toBe("fade");
    expect(p.key.hex).toBe("#111111");
    expect(p.prompt).toMatch(/keep the same people .* pose, clothes and setting/);
    expect(p.prompt).toMatch(/No frame, no border/);
    expect(p.prompt).toMatch(/No neon outlines/);
    expect(p.prompt).not.toContain("setting: A recognisable place");
    expect(p.prompt).not.toMatch(/chroma green/);
    expect(p.negative).not.toMatch(/(^|, )photograph,/);
    expect(p.negative).toMatch(/border/);
    for (const v of [0, 1, 2, 3]) expect(BACKDROPS.some((b) => drawPrompt(couple, style, v).prompt.includes(b) || drawPrompt(couple, null, v).prompt.includes(b))).toBe(false);
    const portrait = cleanBrief({ mode: "portrait", subject: "my dad", finish: "fade" }, "portrait");
    expect(drawPrompt(portrait, null, 0, { refs: 1 }).prompt).not.toMatch(/backdrop|shield/);
    expect(cardLines(couple).find((l) => l.label === "Print")!.value).toMatch(/fades into the shirt/);
  });
  it("neon is allowed when the look is neon", () => {
    const neon = STARTER_STYLES.find((s) => s.name === "The Neon Identity")!;
    expect(drawPrompt(couple, neon).prompt).not.toMatch(/No neon outlines/);
  });
});

const W = 120;
const paint = (fn: (x: number, y: number) => [number, number, number]): Pixels => {
  const data = new Uint8ClampedArray(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) data.set([...fn(x, y), 255], (y * W + x) * 4);
  return { data, width: W, height: W };
};
const rgba = (p: Pixels, x: number, y: number) => Array.from(p.data.slice((y * W + x) * 4, (y * W + x) * 4 + 4));

describe("dissolveIntoShirt", () => {
  const black: [number, number, number] = [17, 17, 17];
  const drawn = () =>
    paint((x, y) => {
      const d = Math.hypot(x - 60, y - 60);
      if (d < 5) return black; // a dark eye in the middle
      const k = Math.max(0, Math.min(1, (52 - d) / 25)); // light melting outward
      return [17 + 220 * k, 17 + 120 * k, 17 + 60 * k];
    });
  it("fades to nothing at the edge, stays solid inside, and looks identical on that shirt", () => {
    const before = drawn();
    const p = drawn();
    expect(dissolveIntoShirt(p, black).softened).toEqual([]);
    expect(alphaReport(p).realAlpha).toBe(true);
    expect(rgba(p, 60, 60)[3]).toBe(255);
    expect(rgba(p, 60, 45)[3]).toBe(255);
    let worst = 0;
    let graded = 0;
    for (let i = 0; i < p.data.length; i += 4) {
      const a = p.data[i + 3] / 255;
      if (a > 0.05 && a < 0.95) graded++;
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(p.data[i + c] * a + black[c] * (1 - a) - before.data[i + c]));
    }
    expect(graded).toBeGreaterThan(300);
    expect(worst).toBeLessThanOrEqual(15); // only what is a hair off the shirt colour is dropped
  });
  it("dark clothes on a dark shirt stay solid ink, even touching the melted edge", () => {
    const p = paint((x, y) => (x > 40 && x < 80 && y > 20 ? [40, 44, 52] : Math.hypot(x - 60, y - 60) < 45 ? [230, 140, 40] : black));
    dissolveIntoShirt(p, black);
    expect(rgba(p, 60, 60)).toEqual([40, 44, 52, 255]);
    expect(rgba(p, 60, 85)[3]).toBe(255);
    expect(rgba(p, 5, 5)[3]).toBe(0);
  });
  it("works on a white and a coloured shirt too", () => {
    for (const shirt of [[255, 255, 255], [27, 79, 216]] as [number, number, number][]) {
      const p = paint((x, y) => (Math.hypot(x - 60, y - 60) < 35 ? [200, 40, 30] : shirt));
      dissolveIntoShirt(p, shirt);
      expect(alphaReport(p).cornersClear).toBe(true);
      expect(rgba(p, 60, 60)).toEqual([200, 40, 30, 255]);
    }
  });
  it("a picture drawn edge to edge can never print as a box", () => {
    const p = paint((x, y) => [120 + (x % 40), 90 + (y % 50), 160]);
    expect(dissolveIntoShirt(p, black).softened).toHaveLength(4);
    for (let i = 0; i < W; i++) for (const [x, y] of [[i, 0], [i, W - 1], [0, i], [W - 1, i]]) expect(rgba(p, x, y)[3]).toBeLessThan(20);
    expect(rgba(p, 60, 60)[3]).toBe(255);
  });
});

describe("halftoneFades", () => {
  it("turns a wide fade into solid dots that cover the same share, and leaves clean edges alone", () => {
    const w = 600;
    const data = new Uint8ClampedArray(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) data.set([255, 80, 40, x < 300 ? 77 : 0], (y * w + x) * 4);
    for (let y = 200; y < 400; y++) for (let x = 400; x < 500; x++) data[(y * w + x) * 4 + 3] = x === 400 || x === 499 ? 128 : 255; // a letter with a soft rim
    expect(halftoneFades(data, w, w).changed).toBeGreaterThan(150_000);
    let on = 0;
    for (let y = 0; y < w; y++) for (let x = 0; x < 280; x++) {
      const a = data[(y * w + x) * 4 + 3];
      expect(a === 0 || a === 255).toBe(true);
      if (a) on++;
    }
    expect(on / (w * 280)).toBeGreaterThan(0.27);
    expect(on / (w * 280)).toBeLessThan(0.34);
    expect(data[(300 * w + 400) * 4 + 3]).toBe(128);
    expect(data[(300 * w + 450) * 4 + 3]).toBe(255);
  });
});

describe("Last used", () => {
  it("shows only what was used, newest first", () => {
    const [a, b, c] = STARTER_STYLES;
    const list = exploreList([{ ...a, lastUsedAt: "2026-12-30" }, b, { ...c, lastUsedAt: "2026-12-31", favorite: false }], { category: "Last used" });
    expect(list.map((s) => s.id)).toEqual([c.id, a.id]);
  });
});
