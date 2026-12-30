import { describe, expect, it } from "vitest";
import { alphaReport, cutBackground, inkCount, keyOut, readBackground, trimBox, type Pixels } from "./alpha";
import { applyPatch, cardLines, cleanBrief, contrast, draftBrief, drawPrompt, drawSize, keyFor, kindFromWords, lowContrastInks, printPixels, printSize, quotedText, shirtFromWords } from "./brief";
import { addVersion, canRedo, canUndo, cleanDesign, duplicateDesign, libraryList, newDesign, redo, undo } from "./library";
import { cleanStyle, duplicateStyle, exploreList, STARTER_STYLES, styleBlock, styleUsable } from "./styles";
import { actionFor, isDrawYes, isSaveStyle } from "./turn";
import { TRAIT_IDS } from "./types";

// ----- pixels helpers --------------------------------------------------------------

function canvas(w: number, h: number, fill: [number, number, number, number]): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set(fill, i);
  return { data, width: w, height: h };
}
function rect(p: Pixels, x0: number, y0: number, x1: number, y1: number, c: [number, number, number, number]) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.data.set(c, (y * p.width + x) * 4);
}
const at = (p: Pixels, x: number, y: number) => Array.from(p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4));

describe("brief — T-shirt first", () => {
  it("never asks a drawer for a picture, a poster or a frame, and puts the key colour last", () => {
    const b = draftBrief("design", "a raccoon stealing money, funny, for a black tee");
    const p = drawPrompt(b);
    expect(p.prompt).toMatch(/^T-shirt print artwork for DTF printing/);
    expect(p.prompt).toMatch(/no mockup, no model wearing it, not a rectangular poster/);
    expect(p.prompt).toMatch(/no vignette, no checkerboard/);
    expect(p.prompt).toMatch(/nothing touches the edges of the image/);
    expect(p.negative).toMatch(/t-shirt mockup/);
    expect(p.negative).toMatch(/checkerboard transparency pattern/);
    expect(p.prompt.indexOf("Everything outside the design")).toBeGreaterThan(p.prompt.indexOf("Subject:"));
    expect(p.prompt).not.toMatch(/\n/);
  });

  it("reads the shirt colour, the kind and exact quoted words out of a sentence", () => {
    expect(shirtFromWords("for a black tee")).toBe("#111111");
    expect(kindFromWords("a logo for my bakery", "design")).toBe("logo");
    expect(kindFromWords("a funny dad joke", "design")).toBe("meme");
    expect(kindFromWords("anything", "portrait")).toBe("portrait");
    expect(quotedText('add "TRASH PANDA FINANCIAL" on top')).toEqual(["TRASH PANDA FINANCIAL"]);
    expect(quotedText("my dad's shirt")).toEqual([]);
  });

  it("spells the words exactly, and says no text when there is none", () => {
    const withText = drawPrompt(draftBrief("meme", 'grill dad shirt "LICENSE TO GRILL"'));
    expect(withText.prompt).toContain('"LICENSE TO GRILL"');
    expect(withText.prompt).toMatch(/Typography is part of the artwork/);
    expect(drawPrompt(draftBrief("design", "a tiger")).prompt).toMatch(/No text, no letters/);
  });

  it("picks a key colour that is not one of the inks", () => {
    expect(keyFor(["#111111", "#d7263d"]).hex).toBe("#00ff00");
    expect(keyFor(["#1f9d55", "#ffffff"]).hex).toBe("#ff00ff");
    expect(keyFor(["#1f9d55", "#ff5fa2"]).hex).toBe("#0000ff");
  });

  it("keeps portraits recognisable and never boxes the photo", () => {
    const b = draftBrief("portrait", "make us a streetwear graphic, the two of us");
    expect(b.portrait?.subjects).toBe(2);
    const p = drawPrompt({ ...b, portrait: { ...b.portrait!, keep: ["his glasses"] } });
    expect(p.prompt).toMatch(/Keep every face recognisable/);
    expect(p.prompt).toContain("his glasses");
    expect(p.prompt).toMatch(/never a photo inside a rectangle/);
  });

  it("composes each kind differently and sizes it inside its placement", () => {
    const logo = printSize("logo", "left-chest");
    expect(logo.widthCm).toBeLessThanOrEqual(9);
    const full = printSize("illustration", "full-front");
    expect(full.widthCm).toBeLessThanOrEqual(28);
    expect(full.heightCm).toBeLessThanOrEqual(32);
    expect(printPixels({ widthCm: 25.4, heightCm: 25.4 })).toEqual({ width: 3000, height: 3000 });
    const d = drawSize({ widthCm: 28, heightCm: 32 });
    expect(d.width % 64).toBe(0);
    expect(d.width).toBeLessThan(d.height);
  });

  it("cleanBrief caps what a model can send", () => {
    const b = cleanBrief({ palette: Array(12).fill("#ff0000"), variations: 40, placement: "the moon", widthCm: 900 });
    expect(b.palette.length).toBeLessThanOrEqual(6);
    expect(b.variations).toBe(4);
    expect(b.placement).toBe("full-front");
    expect(b.widthCm).toBeLessThanOrEqual(28);
    expect(b.transparent).toBe(true);
  });

  it("a refine changes only what was said, and remembers what to keep", () => {
    const b = draftBrief("design", 'a raccoon "TRASH PANDA" for a black tee');
    const r = applyPatch(b, { palette: ["#d4a017"], keep: ["the raccoon's pose"], subject: "" });
    expect(r.subject).toBe(b.subject);
    expect(r.text).toEqual(["TRASH PANDA"]);
    expect(r.palette).toEqual(["#d4a017"]);
    expect(r.keep).toContain("the raccoon's pose");
  });

  it("warns about inks that vanish on the shirt", () => {
    expect(lowContrastInks(["#111111", "#ffffff"], "#111111")).toEqual(["#111111"]);
    expect(contrast("#ffffff", "#000000")).toBeGreaterThan(20);
  });

  it("the confirm card says size, DPI and transparency in shirt words", () => {
    const lines = cardLines(draftBrief("design", "a tiger for a white tee"));
    const print = lines.find((l) => l.label === "Print")!.value;
    expect(print).toMatch(/cm · 300 DPI · transparent background/);
    expect(lines.find((l) => l.label === "Inks")!.value).toMatch(/white shirt/);
  });

  it("a saved style is applied as instructions, not as a subject", () => {
    const p = drawPrompt(draftBrief("design", "a cactus"), STARTER_STYLES[0]);
    expect(p.prompt).toMatch(/Style "Vintage Mascot" — apply this visual language to the new subject/);
    expect(p.prompt).not.toMatch(/background & transparency/i);
  });
});

describe("turn — confirm before drawing", () => {
  const base = { pictures: 0, mode: "design" as const, awaitingConfirm: true, drawn: false };
  it("draws only on a whole-message yes", () => {
    for (const t of ["yes", "Draw it!", "ok go", "perfect, do it", "yes draw it", "looks good"]) expect(isDrawYes(t)).toBe(true);
    for (const t of ["yes but make it red", "perfect, now bigger text", "go darker", "draw it in gold"]) expect(isDrawYes(t)).toBe(false);
    expect(actionFor({ ...base, text: "yes" })).toBe("draw");
    expect(actionFor({ ...base, text: "yes but red" })).toBe("talk");
  });
  it("a picture is never swallowed by a yes, and a drawn design is refined", () => {
    expect(actionFor({ ...base, text: "yes", pictures: 1 })).toBe("talk");
    expect(actionFor({ ...base, awaitingConfirm: false, drawn: true, text: "make it bigger" })).toBe("refine");
  });
  it("style mode saves only a usable style on a plain save", () => {
    const s = { ...base, mode: "style" as const, awaitingConfirm: false };
    expect(isSaveStyle("save it")).toBe(true);
    expect(isSaveStyle("save it but warmer")).toBe(false);
    expect(actionFor({ ...s, text: "save it", styleUsable: true })).toBe("save-style");
    expect(actionFor({ ...s, text: "save it", styleUsable: false })).toBe("talk");
  });
});

describe("styles — reusable, never a copy", () => {
  it("every starter is a complete profile in a real category", () => {
    expect(STARTER_STYLES.length).toBeGreaterThanOrEqual(10);
    for (const s of STARTER_STYLES) {
      expect(styleUsable(s)).toBe(true);
      expect(new Set(STARTER_STYLES.map((x) => x.id)).size).toBe(STARTER_STYLES.length);
    }
  });
  it("cleanStyle scrubs the reference's subject out of the instructions and caps fields", () => {
    const s = cleanStyle({ name: "X", traits: { technique: "the tiger roaring on a rock is drawn in thick ink" }, colors: ["#ff0000", "bad"] });
    expect(s.traits.technique).not.toMatch(/tiger/);
    expect(s.colors).toEqual(["#ff0000"]);
    expect(Object.keys(s.traits)).toEqual([...TRAIT_IDS]);
  });
  it("Explore filters, searches and sorts", () => {
    const mine = cleanStyle({ name: "My Neon", category: "Psychedelic", origin: "read", uses: 9, favorite: true, traits: { technique: "neon tubes" } });
    const all = [...STARTER_STYLES, mine];
    expect(exploreList(all, { category: "Favourites" })).toEqual([mine]);
    expect(exploreList(all, { category: "Mine" })).toEqual([mine]);
    expect(exploreList(all, { q: "neon tubes" })[0].id).toBe(mine.id);
    expect(exploreList(all, { sort: "popular" })[0].id).toBe(mine.id);
    expect(exploreList(all, { category: "Tattoo" }).every((s) => s.category === "Tattoo")).toBe(true);
  });
  it("duplicating makes the person's own copy", () => {
    const d = duplicateStyle(STARTER_STYLES[0]);
    expect(d.id).not.toBe(STARTER_STYLES[0].id);
    expect(d.origin).toBe("duplicate");
    expect(d.name).toMatch(/copy$/);
    expect(styleBlock(d)).toMatch(/copy/);
  });
});

describe("library — designs keep every version", () => {
  const v = (n: number) => ({ id: `v${n}xx`, assetId: `asset${n}`, width: 10, height: 10, note: "drawn", transparentShare: 0.5, createdAt: `2026-12-29T00:00:0${n}Z` });
  it("undo, redo and a new edit after undo drop only the redo branch", () => {
    let d = newDesign(draftBrief("design", "a tiger"), v(1));
    d = addVersion(d, v(2));
    d = addVersion(d, v(3));
    expect(canUndo(d)).toBe(true);
    d = undo(undo(d));
    expect(d.current).toBe(0);
    expect(canRedo(d)).toBe(true);
    d = redo(d);
    d = addVersion(d, v(4));
    expect(d.versions.map((x) => x.assetId)).toEqual(["asset1", "asset2", "asset4"]);
    expect(d.versions[0].assetId).toBe("asset1");
  });
  it("search, favourites and newest first", () => {
    const a = { ...newDesign(draftBrief("design", "a tiger"), v(1)), updatedAt: "2026-12-29T01:00:00Z" };
    const b = { ...newDesign(draftBrief("meme", '"LICENSE TO GRILL"'), v(2)), updatedAt: "2026-12-29T02:00:00Z", favorite: true };
    expect(libraryList([a, b])[0].id).toBe(b.id);
    expect(libraryList([a, b], { q: "grill" })).toEqual([b]);
    expect(libraryList([a, b], { filter: "favourites" })).toEqual([b]);
    expect(libraryList([a, b], { filter: "meme" })).toEqual([b]);
    expect(duplicateDesign(b).versions).toHaveLength(1);
  });
  it("cleanDesign refuses a design with no real version", () => {
    expect(cleanDesign({ versions: [{ assetId: "../../etc" }] })).toBeNull();
    expect(cleanDesign({ versions: [v(1)], brief: {} })?.versions).toHaveLength(1);
  });
});

describe("alpha — real transparency, measured", () => {
  it("keys out a drifted green, including holes inside the art, and the corners come out clear", () => {
    const p = canvas(60, 60, [30, 224, 40, 255]); // drawer drifted off #00ff00
    rect(p, 15, 15, 45, 45, [200, 20, 40, 255]); // the art
    rect(p, 27, 27, 33, 33, [30, 224, 40, 255]); // a hole, like the inside of an O
    expect(readBackground(p, [0, 255, 0]).kind).toBe("key");
    cutBackground(p, [0, 255, 0]);
    const r = alphaReport(p);
    expect(r.realAlpha).toBe(true);
    expect(r.cornersClear).toBe(true);
    expect(at(p, 30, 30)[3]).toBe(0); // hole cleared
    expect(at(p, 20, 20)[3]).toBe(255); // art kept
    expect(r.box).toEqual({ x: 15, y: 15, w: 30, h: 30 });
  });

  it("never punches holes in a face: a pale, greenish highlight inside the art is kept", () => {
    // The 29 Dec 2026 portrait: beard and cheek highlights came out as holes,
    // because the old key cut removed anything near the key, anywhere.
    const p = canvas(80, 80, [0, 250, 10, 255]);
    rect(p, 15, 15, 65, 65, [120, 80, 60, 255]); // a face
    rect(p, 30, 30, 40, 40, [170, 215, 150, 255]); // pale highlight, green-ish under the light
    rect(p, 50, 50, 52, 52, [10, 245, 20, 255]); // 4 stray pixels of pure backdrop green
    cutBackground(p, [0, 255, 0]);
    expect(at(p, 0, 0)[3]).toBe(0);
    expect(at(p, 35, 35)[3]).toBe(255); // the highlight: solid, untouched
    expect(at(p, 35, 35).slice(0, 3)).toEqual([170, 215, 150]);
    expect(at(p, 20, 20)[3]).toBe(255);
    // pure backdrop specks are spill: never left as green ink
    const speck = at(p, 51, 51);
    expect(speck[1]).toBeLessThanOrEqual(Math.max(speck[0], speck[2]));
  });

  it("a white background that bleeds into a white shirt is kept whole, not cut", () => {
    const p = canvas(80, 80, [255, 255, 255, 255]);
    rect(p, 25, 10, 55, 40, [150, 100, 80, 255]); // face
    // a white shirt fading out to the white background, touching the bottom edge
    for (let y = 40; y < 80; y++) rect(p, 15, y, 65, y + 1, [255 - Math.round((80 - y) * 0.9), 255 - Math.round((80 - y) * 0.9), 255 - Math.round((80 - y) * 0.9), 255]);
    const before = Array.from(p.data);
    const r = cutBackground(p);
    expect(r.kept).toBeTruthy();
    expect(Array.from(p.data)).toEqual(before);
  });

  it("a design that runs to the edges is left exactly as drawn", () => {
    const p = canvas(40, 40, [0, 0, 0, 255]);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) rect(p, x, y, x + 1, y + 1, [(x * 67 + y * 29) % 256, (x * 13 + y * 101) % 256, (x * 41 + y * 7) % 256, 255]); // a scene, edge to edge
    const before = Array.from(p.data);
    expect(cutBackground(p, [0, 255, 0]).kind).toBe("none");
    expect(Array.from(p.data)).toEqual(before);
  });

  it("a plain white background is flooded from the edges only — white inside the art stays", () => {
    const p = canvas(40, 40, [255, 255, 255, 255]);
    rect(p, 10, 10, 30, 30, [10, 10, 10, 255]);
    rect(p, 18, 18, 22, 22, [255, 255, 255, 255]); // white eye, enclosed
    expect(readBackground(p).kind).toBe("plain");
    cutBackground(p);
    expect(at(p, 0, 0)[3]).toBe(0);
    expect(at(p, 20, 20)[3]).toBe(255);
    expect(alphaReport(p).realAlpha).toBe(true);
  });

  it("a painted fake checkerboard is recognised and removed", () => {
    const p = canvas(64, 64, [255, 255, 255, 255]);
    for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8) if (((x + y) / 8) % 2 === 0) rect(p, x, y, x + 8, y + 8, [204, 204, 204, 255]);
    rect(p, 20, 20, 44, 44, [20, 60, 200, 255]);
    expect(readBackground(p).kind).toBe("checker");
    cutBackground(p);
    expect(alphaReport(p).realAlpha).toBe(true);
    expect(at(p, 30, 30)[3]).toBe(255);
  });

  it("a square white box is NOT real alpha, and an already transparent PNG is left alone", () => {
    const box = canvas(30, 30, [255, 255, 255, 255]);
    expect(alphaReport(box).realAlpha).toBe(false);
    const clear = canvas(30, 30, [0, 0, 0, 0]);
    rect(clear, 10, 10, 20, 20, [0, 255, 0, 255]); // green art on real alpha
    expect(readBackground(clear, [0, 255, 0]).kind).toBe("none");
  });

  it("despills the green rim and trims empty space", () => {
    const p = canvas(20, 20, [0, 255, 0, 255]);
    rect(p, 5, 5, 15, 15, [120, 200, 110, 255]); // a greenish rim-ish pixel block
    keyOut(p, [0, 255, 0], { tolerance: 60, soft: 200 });
    const [r, g, b] = at(p, 10, 10);
    expect(g).toBeLessThanOrEqual(Math.max(r, b));
    const t = trimBox(alphaReport(p), 20, 20, 0);
    expect(t.w).toBeLessThanOrEqual(20);
  });

  it("counts inks roughly", () => {
    const p = canvas(40, 40, [0, 0, 0, 0]);
    rect(p, 0, 0, 20, 40, [255, 0, 0, 255]);
    rect(p, 20, 0, 40, 40, [0, 0, 255, 255]);
    expect(inkCount(p)).toBe(2);
  });
});

describe("queue text", () => {
  it("carries the confirmed prompt and stays under In Queue's limit", async () => {
    const { briefSummary, QUEUE_MAX } = await import("./queueText");
    const t = briefSummary(draftBrief("design", 'a raccoon "TRASH PANDA FINANCIAL" for a black tee'), STARTER_STYLES[0]);
    expect(t.length).toBeLessThanOrEqual(QUEUE_MAX);
    expect(t).toContain("PROMPT: T-shirt print artwork");
    expect(t).toContain("TRASH PANDA FINANCIAL");
  });
});

describe("drawPrompt never draws the garment", () => {
  it("names the fabric tone, never 'on a black shirt', and bans the mockup", async () => {
    const { draftBrief, drawPrompt } = await import("./brief");
    const p = drawPrompt({ ...draftBrief("design", "a howling wolf"), shirtColor: "#121212" });
    expect(p.prompt).not.toMatch(/on a \w+ shirt/i);
    expect(p.prompt).toMatch(/no T-shirt, no garment/);
    expect(p.negative).toMatch(/t-shirt mockup/);
    expect(p.negative).toMatch(/garment/);
  });
});

describe("readBackground — a flat colour on a bucket edge", () => {
  it("still reads a JPEG green wobbling across G 158–162 as the key", () => {
    const w = 120;
    const h = 80;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const wobble = i % 2;
      data.set([10 + wobble * 4, 158 + wobble * 4, 50 + wobble * 3, 255], i * 4);
    }
    // the art in the middle
    for (let y = 20; y < 60; y++) for (let x = 30; x < 90; x++) data.set([240, 230, 210, 255], (y * w + x) * 4);
    const p = { data, width: w, height: h };
    expect(readBackground(p, [0, 255, 0]).kind).toBe("key");
    cutBackground(p, [0, 255, 0]);
    const r = alphaReport(p);
    expect(r.realAlpha).toBe(true);
    expect(r.box).toEqual({ x: 30, y: 20, w: 60, h: 40 });
  });
});

describe("craft rules reach the drawer and the artist", () => {
  it("a transparent design gets the backdrop rule; an opaque one does not", async () => {
    const { draftBrief, drawPrompt } = await import("./brief");
    const { BACKDROP_RULE, CRAFT, craftBlock } = await import("./craft");
    const b = draftBrief("design", "a howling wolf");
    expect(drawPrompt(b).prompt).toContain(BACKDROP_RULE);
    expect(drawPrompt({ ...b, transparent: false }).prompt).not.toContain(BACKDROP_RULE);
    // the key colour instruction is still the LAST thing the drawer reads
    expect(drawPrompt(b).prompt.trim().endsWith("inside the artwork.")).toBe(true);
    expect(craftBlock().split("\n")).toHaveLength(CRAFT.length);
  });
});

describe("peel geometry", () => {
  it("covers everything at 0, nothing at 1, and folds the corner back over the film", async () => {
    const { peel, clipPath } = await import("./peel");
    const area = (poly: [number, number][]) => Math.abs(poly.reduce((s, [x, y], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
    expect(area(peel(0).film)).toBeCloseTo(1);
    expect(peel(0).flap).toEqual([]);
    expect(area(peel(1).film)).toBeCloseTo(0);
    const half = peel(0.25); // fold line x + y = 1.5
    expect(area(half.film) + area(half.flap)).toBeCloseTo(1);
    // every flap point is on the film side of the fold
    for (const [x, y] of half.flap) expect(x + y).toBeLessThanOrEqual(1.5 + 1e-9);
    expect(clipPath(peel(0).film)).toMatch(/^polygon\(/);
  });
});

describe("faces only on a portrait", () => {
  it("drops a portrait block the model filled in for a non-portrait design", async () => {
    const { cleanBrief } = await import("./brief");
    const b = cleanBrief({ mode: "design", kind: "illustration", subject: "a grizzly blacksmith", portrait: { subjects: 1, treatment: "bold-outline" } }, "design");
    expect(b.portrait).toBeUndefined();
    const p = cleanBrief({ mode: "portrait", subject: "my dad", portrait: { subjects: 2, treatment: "comic" } }, "portrait");
    expect(p.portrait?.subjects).toBe(2);
  });
});

describe("spelling check", () => {
  it("passes the exact words, stacked or punctuated, and names a misspelling", async () => {
    const { checkSpelling } = await import("./spelling");
    expect(checkSpelling(["IRON WILL"], ["IRON", "WILL"]).ok).toBe(true);
    expect(checkSpelling(["Iron Will!"], ["iron-will"]).ok).toBe(true);
    expect(checkSpelling(["DON'T PANIC"], ["DONT", "PANIC", "EST. 2024"]).ok).toBe(true);
    const bad = checkSpelling(["IRON WILL"], ["IRON VILL", "IRON WILL"]);
    expect(bad.ok).toBe(false); // a big "IRON VILL" over a small right one still ruins the shirt
    expect(bad.nearMisses).toEqual(["VILL"]);
    const wrong = checkSpelling(["IRON WILL", "FORGED"], ["IIBN WIL"]);
    expect(wrong.ok).toBe(false);
    expect(wrong.missing).toEqual(["IRON WILL", "FORGED"]);
    expect(checkSpelling([], ["anything"]).ok).toBe(true);
  });
});

describe("a style never brings lettering to a design with no words", () => {
  it("drops the style's typography and ends on no-text", async () => {
    const { drawPrompt, cleanBrief } = await import("./brief");
    const { STARTER_STYLES } = await import("./styles");
    const style = { ...STARTER_STYLES[0], prompt: "huge arched graffiti title lettering", traits: { ...STARTER_STYLES[0].traits, typography: "ARCHED GRAFFITI TITLE" } };
    const b = cleanBrief({ mode: "design", subject: "a cat astronaut", text: [] }, "design");
    const p = drawPrompt(b, style).prompt;
    expect(p).not.toContain("ARCHED GRAFFITI TITLE");
    expect(p).not.toContain("huge arched graffiti title lettering");
    expect(p.indexOf("No text, no letters")).toBeGreaterThan(p.indexOf(`Style "${style.name}"`));
    const withWords = drawPrompt(cleanBrief({ mode: "design", subject: "x", text: ["HI"] }, "design"), style).prompt;
    expect(withWords).toContain("huge arched graffiti title lettering");
  });
});

describe("a reference guides the look, never the subject", () => {
  it("says so for a design with a reference, and not for a portrait", async () => {
    const { drawPrompt, cleanBrief } = await import("./brief");
    const design = drawPrompt(cleanBrief({ mode: "design", subject: "a wolf" }, "design"), null, 0, { refs: 1 }).prompt;
    expect(design).toContain("not the character or object in the reference");
    const plain = drawPrompt(cleanBrief({ mode: "design", subject: "a wolf" }, "design")).prompt;
    expect(plain).not.toContain("reference picture");
    const portrait = drawPrompt(cleanBrief({ mode: "portrait", kind: "portrait", subject: "dad", portrait: { subjects: 1, keep: [], treatment: "comic" } }, "portrait"), null, 0, { refs: 1 }).prompt;
    expect(portrait).not.toContain("not the character or object");
  });
});

describe("refRole", () => {
  it("is kept only as copy or inspire, and copy keeps the reference as the subject", async () => {
    const { drawPrompt, cleanBrief } = await import("./brief");
    expect(cleanBrief({ refRole: "inspire" }).refRole).toBe("inspire");
    expect(cleanBrief({ refRole: "steal" }).refRole).toBeUndefined();
    const copy = drawPrompt(cleanBrief({ mode: "design", subject: "my dog", refRole: "copy" }, "design"), null, 0, { refs: 1 }).prompt;
    expect(copy).not.toContain("not the character or object in the reference");
  });
});

describe("long brief fields", () => {
  it("are cut at a word with an ellipsis", async () => {
    const { cleanBrief } = await import("./brief");
    const subject = cleanBrief({ subject: "word ".repeat(200) }).subject;
    expect(subject.endsWith("word…")).toBe(true);
  });
});

describe("copyName", () => {
  it("numbers a second copy instead of repeating the name", async () => {
    const { copyName } = await import("./library");
    expect(copyName("Neon", ["Neon"])).toBe("Neon copy");
    expect(copyName("Neon", ["Neon", "Neon copy"])).toBe("Neon copy 2");
    expect(copyName("Neon copy", ["Neon", "Neon copy", "Neon copy 2"])).toBe("Neon copy 3");
  });
});

describe("nameFor", () => {
  it("gives a short name from the subject's first clause, or the words on it", async () => {
    const { nameFor } = await import("./library");
    const { cleanBrief } = await import("./brief");
    expect(nameFor(cleanBrief({ subject: "A muscular grey wolf blacksmith, half-body, wearing goggles" }))).toBe("Muscular grey wolf blacksmith");
    expect(nameFor(cleanBrief({ subject: "a grinning cat astronaut riding a skateboard through space" }))).toBe("Grinning cat astronaut");
    expect(nameFor(cleanBrief({ subject: "x", text: ["GRILL DAD"] }))).toBe("GRILL DAD");
    expect(nameFor(cleanBrief({}))).toBe("Untitled design");
  });
});

describe("real first — realistic people inside a designed backdrop", () => {
  it("a design with people is drawn photoreal with a designed backdrop, and variants change the backdrop", async () => {
    const { BACKDROPS } = await import("./craft");
    const b = cleanBrief({ mode: "design", kind: "illustration", subject: "a dad holding his baby daughter, both laughing", composition: "two heads cheek to cheek, big smiles" }, "design");
    const p0 = drawPrompt(b, null, 0).prompt;
    const p1 = drawPrompt(b, null, 1).prompt;
    expect(p0).toContain("PHOTOREALISTIC");
    expect(BACKDROPS.some((x) => p0.includes(x))).toBe(true);
    expect(p0).not.toEqual(p1);
    expect(BACKDROPS.filter((x) => p1.includes(x))).not.toEqual(BACKDROPS.filter((x) => p0.includes(x)));
  });

  it("a cartoon, a logo or a drawn portrait look is NOT forced photoreal", () => {
    expect(drawPrompt(cleanBrief({ mode: "design", kind: "illustration", subject: "a cartoon raccoon stealing money" }, "design")).prompt).not.toContain("PHOTOREALISTIC");
    expect(drawPrompt(cleanBrief({ mode: "design", kind: "logo", subject: "a bakery logo" }, "design")).prompt).not.toContain("PHOTOREALISTIC");
    const comic = cleanBrief({ mode: "portrait", subject: "my dad", portrait: { subjects: 1, keep: [], treatment: "comic" } }, "portrait");
    expect(drawPrompt(comic).prompt).not.toContain("Render it PHOTOREALISTIC");
  });

  it("portraits default to Photoreal", () => {
    expect(cleanBrief({ mode: "portrait", subject: "my dad" }, "portrait").portrait?.treatment).toBe("photoreal");
  });

  it("a brief that names its own backdrop keeps it on the first draw", () => {
    const b = cleanBrief({ mode: "design", kind: "illustration", subject: "a couple in leather jackets", composition: "busts in front of a tattoo-flash backdrop of roses and swallows" }, "design");
    expect(drawPrompt(b, null, 0).prompt).not.toContain("Behind the subject,");
  });
});

describe("Remove background, pressed on purpose", () => {
  it("cuts a bleeding white backdrop when forced, after the automatic cut kept it", () => {
    const w = 60, h = 60;
    const p = { data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h };
    // a dark figure whose white shirt touches the white backdrop
    for (let y = 10; y < 50; y++) for (let x = 20; x < 40; x++) { const i = (y * w + x) * 4; const shirt = y > 30; p.data[i] = shirt ? 238 : 40; p.data[i + 1] = shirt ? 238 : 30; p.data[i + 2] = shirt ? 238 : 30; }
    const kept = cutBackground({ ...p, data: new Uint8ClampedArray(p.data) });
    expect(kept.kind).toBe("none");
    const cut = cutBackground(p, undefined, { force: true });
    expect(cut.kind).toBe("plain");
    expect(p.data[3]).toBe(0);
    expect(p.data[(20 * w + 30) * 4 + 3]).toBe(255); // the dark head stays
  });
});

describe("Save style to Explore without the AI reader", () => {
  it("keeps how the design was made, never its subject or words", async () => {
    const { styleFromBrief } = await import("./brief");
    const { styleUsable } = await import("./styles");
    const b = cleanBrief({ mode: "design", kind: "illustration", subject: "a laughing dad and his baby daughter", text: ["DAY ONE"], palette: ["#7b3fe4", "#ff8a3d"], composition: "two heads cheek to cheek" }, "design");
    const st = styleFromBrief(b, "ast_abcdef12");
    expect(styleUsable(st)).toBe(true);
    expect(st.name).toMatch(/Photoreal/);
    expect(st.category).toBe("Realistic");
    expect(st.previewAssetId).toBe("ast_abcdef12");
    const all = JSON.stringify(st).toLowerCase();
    expect(all).not.toContain("dad");
    expect(all).not.toContain("baby");
    expect(all).not.toContain("day one");
  });
});

