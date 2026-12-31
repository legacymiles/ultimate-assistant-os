import { describe, expect, it } from "vitest";
import { cleanBrief, drawPrompt } from "@/lib/dtf/create/brief";
import { briefSummary, QUEUE_MAX } from "@/lib/dtf/create/queueText";
import { cleanStyle, MAX_TRAIT, STARTER_STYLES, styleUsable } from "@/lib/dtf/create/styles";
import { STYLE_CATEGORIES } from "@/lib/dtf/create/types";
import { seedStyleprints } from "@/lib/image-studio/styleprint/seed";
import { PRINT_SHIRT_STYLES, PRINT_STYLES } from ".";

// The owner's two lists, 31 Dec 2026, name by name ("add ALL of these").
const ASKED = `The Bobblehead Collection|Action Figure Unboxed|The Mini-Me Universe|Designer Vinyl Collectibles|The World's Smallest World|Plushie Transformation|The Museum Collection|Build-a-Brick Characters|The Collector's Cabinet|The Trophy Room|Fake Billion-Dollar Brand|Custom Sneaker Drop|Celebrity Fragrance Campaign|Energy Drink Legend|The Cereal Superstar|Luxury Watch Society|World's Hottest Sauce|The Ultimate Food Commercial|Future Product Launch|The Pet Product Empire|Playable Character Select|The Video Game Cover|Arcade Legend|The Wrestling Superstar|Trading Card Legends|The Ultimate Fight Night|Music Superstar Rollout|The Fake Celebrity Tabloid|The Cartoon Show of You|The Retro Movie Rental Cover|Giant Among Us|Tiny Planet People|Gravity Doesn't Exist|Portal Jumper|The Living Headspace|The Impossible Museum|Frozen in Time|The Alternate Universe|Inside the Mirror|The Floating Empire|The Tarot Identity Deck|The Embroidered Legacy|The Enamel Pin Collection|The Neon Identity|The Blueprint of Me|The Commemorative Postage Collection|The Personal Banknote|The Stained Glass Portrait|The Luxury Magazine Spread|The Personal Time Capsule|Hollywood Blockbuster|Dark Thriller|Apocalypse Rising|Heaven & Hell|Legendary Warrior|Midnight Mafia|Intergalactic Empire|Monster Unleashed|Luxury Editorial|Artist Spotlight|Royal Renaissance|Double Exposure|Golden Sculpture|Street Legend|Surreal Dreamer|Mugshot Millionaire|The Last Photograph|Gothic Streetwear|Tokyo Underground|Chrome Culture|Royal Street Empire|Underground Grunge|Tattoo Society|Outlaw Heritage|Midnight Racing Club|Punk Propaganda|Luxury Parody|Absurdist Comedy|Vintage Comedy Club|Corporate Villain|Unbothered Energy|Fake Billionaire|Character Chaos|Internet Legend|Royal Crest|3D Chrome Emblem|Mascot Dynasty|Gothic Letter Society|Vintage Expedition Badge|Luxury Monogram|Mythical Insignia|Dreamscape Architecture|Biomechanical Nightmare|Godlike Visions|Nature Reclaimed|Psychedelic Dimension|Underwater Kingdom|Cosmic Royalty|Ancient Civilization|Surreal Luxury`.split("|");
const plain = (s: string) => s.toLowerCase().replace(/^the /, "");

describe("every style the owner listed is in both apps", () => {
  it("all one hundred, by name, in DTF Studio and in Styleprint", () => {
    expect(ASKED).toHaveLength(100);
    const dtf = new Set(STARTER_STYLES.map((s) => plain(s.name)));
    const web = new Set(seedStyleprints().map((s) => plain(s.name)));
    expect(ASKED.filter((n) => !dtf.has(plain(n)))).toEqual([]);
    // DTF Studio already had a "Luxury Monogram", so the shared one is "Interlocking Monogram".
    expect(ASKED.filter((n) => !web.has(plain(n)) && n !== "Luxury Monogram")).toEqual([]);
    expect(web.has("interlocking monogram")).toBe(true);
  });
  it("and the sports, family and movie extras", () => {
    const groups = [/athlete|action shot|sports card|championship/i, /family|pets run/i, /transformation|dynasty|captain|agents|one-sheet/i];
    for (const re of groups) expect(PRINT_STYLES.filter((s) => re.test(s.name)).length).toBeGreaterThanOrEqual(3);
  });
});

describe("DTF Studio starters", () => {
  it("no repeated id or name", () => {
    expect(new Set(STARTER_STYLES.map((s) => s.id)).size).toBe(STARTER_STYLES.length);
    expect(new Set(STARTER_STYLES.map((s) => plain(s.name))).size).toBe(STARTER_STYLES.length);
  });
  it.each(PRINT_SHIRT_STYLES.map((s) => [s.name, s] as const))("%s survives the same cleaning a saved style gets, word for word", (_n, s) => {
    expect(styleUsable(s)).toBe(true);
    expect(STYLE_CATEGORIES).toContain(s.category);
    const c = cleanStyle(s);
    expect(c.traits).toEqual(s.traits);
    expect(c.description).toBe(s.description);
    expect(c.colors).toEqual(s.colors);
    expect(c.finish).toBe(s.finish);
    for (const [id, t] of Object.entries(s.traits)) expect(t.length, id).toBeLessThanOrEqual(MAX_TRAIT);
  });
  it("the whole prompt fits an In Queue request for every one of them", () => {
    const long = { mode: "design", subject: "x".repeat(200), composition: "y ".repeat(150), text: ["THE DUE DATE", "COMING SOON"], palette: ["#ffffff", "#ff4fa3", "#1ea7ff"] };
    for (const s of PRINT_SHIRT_STYLES) {
      const b = { ...cleanBrief({ ...long, finish: s.finish }), styleId: s.id };
      const text = briefSummary(b, s);
      expect(text.length, s.name).toBeLessThanOrEqual(QUEUE_MAX);
      expect(text, s.name).toContain(drawPrompt(b, s).prompt);
    }
  });
});
