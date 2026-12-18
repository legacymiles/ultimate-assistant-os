import { describe, expect, it } from "vitest";
import {
  applyAiClassification,
  categoryOf,
  classifyOffline,
  classifyPrompt,
  isAdultOnly,
  kindOf,
  parseAiClassification,
  priceTierOf,
  recurrenceOf,
  tagsOf,
} from "./classify";
import { audienceAllows, autoCollectionFor } from "./categories";

describe("categoryOf", () => {
  it("files a food pantry as a community resource, not a restaurant", () => {
    const { category } = categoryOf({
      name: "Eastside Food Pantry",
      description: "Free food distribution every Thursday.",
    });
    expect(category).toBe("community");
  });

  it("files a toy drive as community", () => {
    expect(categoryOf({ name: "Christmas Toy Drive", description: "Donate a toy for a child" }).category).toBe("community");
  });

  it("keeps a free concert a concert", () => {
    expect(categoryOf({ name: "Free Summer Concert", description: "Live music in the park" }).category).toBe("concert");
  });

  it("recognises the obvious ones", () => {
    expect(categoryOf({ name: "Thai Garden Restaurant" }).category).toBe("restaurant");
    expect(categoryOf({ name: "Riverside Trail" }).category).toBe("parks");
    expect(categoryOf({ name: "Goodwill Thrift Store" }).category).toBe("shopping");
    expect(categoryOf({ name: "Shell Gas Station" }).category).toBe("gas");
  });

  it("falls back to other with low confidence rather than guessing", () => {
    const got = categoryOf({ name: "Zyx Qwp" });
    expect(got.category).toBe("other");
    expect(got.confidence).toBeLessThan(0.5);
  });

  it("weights a name hit above a description hit", () => {
    const inName = categoryOf({ name: "Riverside Park" });
    const inBody = categoryOf({ name: "Riverside", description: "near a park" });
    expect(inName.confidence).toBeGreaterThan(inBody.confidence);
  });
});

describe("priceTierOf", () => {
  it("does not guess paid when nothing is stated", () => {
    expect(priceTierOf({ name: "Thai Garden" })).toBe("unknown");
  });

  it("reads free, donation and a dollar figure", () => {
    expect(priceTierOf({ name: "Free Movie Night" })).toBe("free");
    expect(priceTierOf({ name: "Concert", priceNote: "pay what you can" })).toBe("donation");
    expect(priceTierOf({ name: "Concert", priceNote: "$10 at the door" })).toBe("paid");
  });

  it("treats $0 as free, not paid", () => {
    expect(priceTierOf({ name: "Workshop", priceNote: "$0" })).toBe("free");
  });
});

describe("recurrenceOf", () => {
  it("reads a weekly market", () => {
    expect(recurrenceOf({ name: "Farmers Market", scheduleNote: "Every Saturday 9am-1pm" })).toBe("weekly");
  });

  it("reads monthly, seasonal and ongoing", () => {
    expect(recurrenceOf({ name: "Art Walk", scheduleNote: "first friday of the month" })).toBe("monthly");
    expect(recurrenceOf({ name: "Ice Rink", description: "winter only" })).toBe("seasonal");
    expect(recurrenceOf({ name: "Museum", description: "open daily" })).toBe("ongoing");
  });

  it("uses once when there is a single date", () => {
    expect(recurrenceOf({ name: "Gig", startsAt: "2027-04-01T19:00:00Z" })).toBe("once");
  });
});

describe("isAdultOnly — the audience floor", () => {
  it("flags the venues that must stay out of child feeds", () => {
    expect(isAdultOnly({ name: "The Vault Nightclub", description: "21+ only" })).toBe(true);
    expect(isAdultOnly({ name: "Riverside Distillery", description: "Tastings and tours" })).toBe(true);
    expect(isAdultOnly({ name: "Hollywood Casino" })).toBe(true);
  });

  it("leaves a family place alone", () => {
    expect(isAdultOnly({ name: "Children's Museum" })).toBe(false);
  });

  it("combines with audienceAllows to keep nightlife out of kids categories", () => {
    expect(audienceAllows("kids", true)).toBe(false);
    expect(audienceAllows("family", true)).toBe(false);
    expect(audienceAllows("baby", true)).toBe(false);
    expect(audienceAllows("nightlife", true)).toBe(true);
    expect(audienceAllows("kids", false)).toBe(true);
  });
});

describe("kindOf", () => {
  it("calls a dated thing an event", () => {
    expect(kindOf({ name: "Gig", startsAt: "2027-04-01T19:00:00Z" })).toBe("event");
  });

  it("calls a scheduled thing an event", () => {
    expect(kindOf({ name: "Market", scheduleNote: "Saturdays" })).toBe("event");
  });

  it("falls back to place, so nothing disappears from the map", () => {
    expect(kindOf({ name: "Thai Garden" })).toBe("place");
  });

  it("reads event words", () => {
    expect(kindOf({ name: "Spring Festival" })).toBe("event");
    expect(kindOf({ name: "Back to School Giveaway Drive" })).toBe("event");
  });
});

describe("tagsOf", () => {
  it("adds the cross-cutting truths a category cannot hold", () => {
    const tags = tagsOf({ name: "Free outdoor family friendly concert", description: "wheelchair accessible" });
    expect(tags).toContain("free");
    expect(tags).toContain("outdoor");
    expect(tags).toContain("family-friendly");
    expect(tags).toContain("accessible");
  });

  it("keeps tags the caller already had", () => {
    expect(tagsOf({ name: "X", tags: ["custom"] })).toContain("custom");
  });

  it("is sorted, so the value is stable", () => {
    const tags = tagsOf({ name: "Free outdoor" });
    expect([...tags].sort()).toEqual(tags);
  });
});

describe("classifyOffline", () => {
  it("files a save without touching the network", () => {
    const got = classifyOffline({ name: "Eastside Food Pantry", description: "Free food every Thursday" });
    expect(got.category).toBe("community");
    expect(got.autoKey).toBe("church");
    expect(got.priceTier).toBe("free");
  });

  it("sends a travel save to Travel Destinations whatever it is", () => {
    const got = classifyOffline({ name: "Thai Garden Restaurant" }, { travel: true });
    expect(got.category).toBe("restaurant");
    expect(got.autoKey).toBe("travel");
  });

  it("sends a birthday offer to Birthday Freebies whatever its category", () => {
    expect(autoCollectionFor("birthday", "restaurant")).toBe("birthday");
  });

  it("respects an explicit kind hint", () => {
    expect(classifyOffline({ name: "Thai Garden" }, { kindHint: "event" }).kind).toBe("event");
  });
});

describe("applyAiClassification", () => {
  const base = classifyOffline({ name: "The Vault Nightclub", description: "21+ only" });

  it("drops an unrecognised category rather than coercing it", () => {
    const out = applyAiClassification(base, { category: "food & drink", confidence: 0.99 });
    expect(out.category).toBe(base.category);
  });

  it("never lets a model clear the adult flag", () => {
    expect(base.adultOnly).toBe(true);
    const out = applyAiClassification(base, { adultOnly: false });
    expect(out.adultOnly).toBe(true);
  });

  it("lets a model set the adult flag", () => {
    const mild = classifyOffline({ name: "The Quiet Room" });
    expect(applyAiClassification(mild, { adultOnly: true }).adultOnly).toBe(true);
  });

  it("only overrides the category when it is more confident", () => {
    const confident = classifyOffline({ name: "Riverside Park Trail" }); // high confidence
    const weak = applyAiClassification(confident, { category: "other", confidence: 0.2 });
    expect(weak.category).toBe("parks");
    const strong = applyAiClassification(confident, { category: "attraction", confidence: 0.99 });
    expect(strong.category).toBe("attraction");
  });

  it("merges tags without losing the offline ones", () => {
    const out = applyAiClassification(base, { tags: ["Live Music"] });
    expect(out.tags).toContain("live-music");
  });

  it("is a no-op when there is no model answer", () => {
    expect(applyAiClassification(base, null)).toEqual(base);
  });

  it("re-derives the collection after a category change", () => {
    const out = applyAiClassification(classifyOffline({ name: "Something" }), { category: "parks", confidence: 0.9 });
    expect(out.autoKey).toBe("parks");
  });
});

describe("parseAiClassification", () => {
  it("reads JSON out of a chatty answer", () => {
    const got = parseAiClassification('Sure! {"category":"parks","confidence":0.8} hope that helps');
    expect(got?.category).toBe("parks");
    expect(got?.confidence).toBe(0.8);
  });

  it("returns null on nonsense rather than throwing", () => {
    expect(parseAiClassification("no json here")).toBeNull();
    expect(parseAiClassification("{broken")).toBeNull();
  });

  it("clamps confidence into range", () => {
    expect(parseAiClassification('{"confidence": 5}')?.confidence).toBe(1);
    expect(parseAiClassification('{"confidence": -2}')?.confidence).toBe(0);
  });

  it("ignores non-string tags", () => {
    expect(parseAiClassification('{"tags":["ok",3,null]}')?.tags).toEqual(["ok"]);
  });
});

describe("classifyPrompt", () => {
  it("tells the model the rules that matter, so the parser is not fighting it", () => {
    const p = classifyPrompt({ name: "Eastside Food Pantry" });
    expect(p).toMatch(/food pantry/i);
    expect(p).toMatch(/Never guess "paid"/);
    expect(p).toMatch(/adultOnly/);
  });
});

// ---------------------------------------------------------------------------
// Found live: saving a row that already had a category re-derived it from the
// title. "Worthington Farmers Market" is a community resource in the database
// and was filed under Shopping, because "market" outscored everything else.
// ---------------------------------------------------------------------------

describe("a category that is already set", () => {
  it("beats the keywords in the title", () => {
    const out = categoryOf({ name: "Worthington Farmers Market", rawCategory: "community" });
    expect(out.category).toBe("community");
    expect(out.confidence).toBeGreaterThan(0.9);
  });

  it("still classifies when the raw category is not one of ours", () => {
    // A source's own wording ("amenity=marketplace") is evidence, not an answer.
    const out = categoryOf({ name: "Worthington Farmers Market", rawCategory: "amenity=marketplace" });
    expect(out.category).toBe("shopping");
  });

  it("files a saved community resource into the community collection", () => {
    const out = classifyOffline(
      { name: "Worthington Farmers Market", rawCategory: "community", city: "Worthington" },
      { kindHint: "event" },
    );
    expect(out.category).toBe("community");
  });
});
