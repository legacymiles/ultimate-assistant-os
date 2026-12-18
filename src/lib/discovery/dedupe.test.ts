import { describe, expect, it } from "vitest";
import {
  canonicalKey,
  eventKey,
  findDuplicate,
  findDuplicates,
  nameSimilarity,
  normalizeName,
} from "./dedupe";

describe("normalizeName", () => {
  it("drops punctuation, case and accents", () => {
    expect(normalizeName("Café  Münch!")).toBe(normalizeName("cafe munch"));
  });

  it("drops noise words so 'The X' and 'X' agree", () => {
    expect(normalizeName("The Coffee Shop")).toBe(normalizeName("Coffee Shop"));
    expect(normalizeName("Dana's Diner LLC")).toBe(normalizeName("Dana's Diner"));
  });

  it("sorts words, because sources reorder business names", () => {
    expect(normalizeName("Joe's Pizza")).toBe(normalizeName("Pizza Joe's"));
  });

  it("folds known synonyms", () => {
    expect(normalizeName("Saint Mary Park")).toBe(normalizeName("St Mary Park"));
  });

  it("never returns an empty key, even when every word is noise", () => {
    const key = normalizeName("The Co.");
    expect(key.length).toBeGreaterThan(0);
    expect(key).not.toBe(normalizeName("An Inc."));
  });
});

describe("canonicalKey", () => {
  const joes = { lat: 39.9612, lng: -82.9988 };

  it("is stable for the same place", () => {
    expect(canonicalKey("Joe's Pizza", joes)).toBe(canonicalKey("Joe's Pizza", joes));
  });

  it("catches the exact repeat — the same listing imported twice", () => {
    expect(canonicalKey("Joe's Pizza Co.", joes)).toBe(canonicalKey("Joes Pizza", joes));
  });

  it("does NOT promise to absorb a small offset — that is findDuplicates' job", () => {
    // ~60 m east, which may or may not land in the same cell depending on where
    // the boundary falls. The key makes no claim here; the fuzzy pass does.
    const carPark = { lat: 39.9612, lng: -82.9981 };
    const hit = findDuplicate({ name: "Joe's Pizza", coords: carPark }, [
      { name: "Joe's Pizza", coords: joes },
    ]);
    expect(hit).not.toBeNull();
  });

  it("keeps two different venues in one plaza apart", () => {
    expect(canonicalKey("Joe's Pizza", joes)).not.toBe(canonicalKey("Thai Garden", joes));
  });

  it("keeps the same chain in two cities apart", () => {
    const cincinnati = { lat: 39.1031, lng: -84.512 };
    expect(canonicalKey("Joe's Pizza", joes)).not.toBe(canonicalKey("Joe's Pizza", cincinnati));
  });

  it("treats -0 and 0 as the same cell", () => {
    expect(canonicalKey("Null Island Diner", { lat: 0, lng: 0 })).toBe(
      canonicalKey("Null Island Diner", { lat: -0, lng: -0 }),
    );
  });
});

describe("eventKey", () => {
  it("agrees when two sources disagree about the start time but not the day", () => {
    const a = eventKey("Spring Fest", { startsAt: "2027-04-10T19:00:00Z", city: "Columbus" });
    const b = eventKey("Spring Fest", { startsAt: "2027-04-10T20:30:00Z", city: "Columbus" });
    expect(a).toBe(b);
  });

  it("separates the same event on two different days", () => {
    const a = eventKey("Spring Fest", { startsAt: "2027-04-10T19:00:00Z", city: "Columbus" });
    const b = eventKey("Spring Fest", { startsAt: "2027-04-11T19:00:00Z", city: "Columbus" });
    expect(a).not.toBe(b);
  });

  it("keeps a recurring market as one row rather than one per week", () => {
    const a = eventKey("Farmers Market", { scheduleNote: "Every Saturday 9am-1pm", city: "Columbus" });
    const b = eventKey("Farmers Market", { scheduleNote: "every saturday 9am - 1pm", city: "Columbus" });
    expect(a).toBe(b);
  });
});

describe("nameSimilarity", () => {
  it("is 1 for the same name written differently", () => {
    expect(nameSimilarity("The Rock Bar", "Rock Bar")).toBe(1);
  });

  it("is 0 for unrelated names", () => {
    expect(nameSimilarity("Thai Garden", "Joe's Pizza")).toBe(0);
  });

  it("is partial for a shared word", () => {
    const s = nameSimilarity("Joe's Pizza", "Joe's Tacos");
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThan(1);
  });
});

describe("findDuplicates", () => {
  const rows = [
    { id: "a", name: "Joe's Pizza Co.", coords: { lat: 39.9612, lng: -82.9988 } },
    { id: "b", name: "Thai Garden", coords: { lat: 39.9613, lng: -82.9989 } },
    { id: "c", name: "Joe's Pizza", coords: { lat: 39.2, lng: -83.6 } },
  ];

  it("finds the near-miss a canonical key would let through", () => {
    const hits = findDuplicates({ name: "Joes Pizza", coords: { lat: 39.9614, lng: -82.9986 } }, rows);
    expect(hits[0]?.row.id).toBe("a");
    expect(hits[0]?.why).toMatch(/m apart/);
  });

  it("ignores a same-named place in another town", () => {
    const hits = findDuplicates({ name: "Joes Pizza", coords: { lat: 39.9614, lng: -82.9986 } }, rows);
    expect(hits.map((h) => h.row.id)).not.toContain("c");
  });

  it("ignores a different business next door", () => {
    const hits = findDuplicates({ name: "Joes Pizza", coords: { lat: 39.9614, lng: -82.9986 } }, rows);
    expect(hits.map((h) => h.row.id)).not.toContain("b");
  });

  it("returns nothing rather than a weak guess when nothing is close", () => {
    expect(findDuplicates({ name: "Brand New Cafe", coords: { lat: 41.5, lng: -81.7 } }, rows)).toEqual([]);
  });

  it("findDuplicate only commits above the confidence bar", () => {
    const strong = findDuplicate({ name: "Joes Pizza", coords: { lat: 39.9612, lng: -82.9988 } }, rows);
    expect(strong?.row.id).toBe("a");
    const weak = findDuplicate({ name: "Joe's Tacos", coords: { lat: 39.9612, lng: -82.9988 } }, rows);
    expect(weak).toBeNull();
  });
});
