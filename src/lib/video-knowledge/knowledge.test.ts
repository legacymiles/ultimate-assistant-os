import { describe, expect, it } from "vitest";
import { addLesson, cleanLesson, editEntry, knowledgeBlock, knowledgeStats, markUsed, normalizeKnowledge, retrieve, setConfidence, typesForWorkflow, typesIn } from "./knowledge";
import { EMPTY_KNOWLEDGE, type KnowledgeDoc } from "./types";

const fresh = (): KnowledgeDoc => structuredClone(EMPTY_KNOWLEDGE);
const T = "2026-12-10T00:00:00.000Z";
const lesson = (over: Record<string, unknown> = {}) =>
  cleanLesson({ kind: "technique", title: "Write the camera move as one big plain verb", body: "Say 'the camera pushes in fast' rather than a token; H3 follows plain verbs.", types: ["cinematic"], engines: ["h3"], ...over })!;

describe("typesIn", () => {
  it("reads the production type out of the owner's words", () => {
    expect(typesIn("Make a reaction video to this with Brandy, super surprised and scared")).toContain("reaction");
    expect(typesIn("Turn this real camera footage into a high-suspense cinematic AI video")).toEqual(expect.arrayContaining(["cinematic", "suspense"]));
    expect(typesIn("Create a music video with my uploaded song")[0]).toBe("music-video");
    expect(typesIn("a narrator roasting the gameplay")).toContain("commentary");
  });
  it("does not fire on parts of words", () => {
    expect(typesIn("the actionable plan")).not.toContain("action");
    expect(typesIn("a memento")).not.toContain("meme");
  });
  it("gives every card at least one type", () => {
    expect(typesForWorkflow({ id: "religious-story", name: "Religious Story", blurb: "A parable", category: "stories" }).length).toBeGreaterThan(0);
    expect(typesForWorkflow({ id: "custom-video-swap", name: "Custom Video Swap", blurb: "Swap the people in a clip" })).toContain("character-swap");
  });
});

describe("addLesson", () => {
  it("strengthens the same lesson instead of duplicating it", () => {
    const doc = fresh();
    const a = addLesson(doc, lesson(), { source: "study", ref: "st_1", note: "x" }, "reverse-engineer", T);
    const b = addLesson(doc, lesson({ title: "write the camera move as one BIG plain verb!", types: ["action"] }), { source: "study", ref: "st_2", note: "y" }, "reverse-engineer", T);
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(doc.entries).toHaveLength(1);
    expect(doc.entries[0].types).toEqual(["cinematic", "action"]);
    expect(doc.entries[0].evidence).toHaveLength(2);
  });
  it("counts the same study once", () => {
    const doc = fresh();
    addLesson(doc, lesson(), { source: "study", ref: "st_1", note: "x" }, "reverse-engineer", T);
    addLesson(doc, lesson(), { source: "study", ref: "st_1", note: "x" }, "reverse-engineer", T);
    expect(doc.entries[0].evidence).toHaveLength(1);
  });
  it("never revives a retired entry by re-learning it", () => {
    const doc = fresh();
    const { entry } = addLesson(doc, lesson(), { source: "study", note: "x" }, "reverse-engineer", T);
    setConfidence(doc, entry.id, "retired", "Wrong on H3.", "owner", T);
    addLesson(doc, lesson({ confidence: "proven", body: "a much longer body ".repeat(20) }), { source: "study", ref: "st_9", note: "again" }, "reverse-engineer", T);
    expect(doc.entries[0].confidence).toBe("retired");
    expect(doc.entries[0].body).not.toContain("much longer");
  });
  it("rejects junk", () => {
    expect(cleanLesson({ title: "x", body: "y" })).toBeNull();
    expect(cleanLesson(null)).toBeNull();
    expect(cleanLesson({ kind: "nonsense", title: "Good title", body: "A usable body here", types: ["not-a-type"] })?.kind).toBe("technique");
  });
});

describe("retrieve", () => {
  const seeded = () => {
    const doc = fresh();
    addLesson(doc, lesson(), { source: "study", note: "x" }, "reverse-engineer", T);
    addLesson(doc, cleanLesson({ kind: "failure", title: "Two faces in frame merge", body: "H3 blends two close faces; keep them a body-width apart.", types: ["reaction", "cinematic"], engines: ["h3"] })!, { source: "generation", note: "x" }, "reverse-engineer", T);
    addLesson(doc, cleanLesson({ kind: "template", title: "Music video verse shot", body: "[singer] performs [line] to camera, [move], [light].", types: ["music-video"], engines: ["h3"] })!, { source: "study", note: "x" }, "reverse-engineer", T);
    return doc;
  };
  it("hands a production only its own types", () => {
    const got = retrieve(seeded(), { types: ["music-video"] });
    expect(got.map((e) => e.title)).toEqual(["Music video verse shot"]);
  });
  it("ranks failures and proven entries up", () => {
    const doc = seeded();
    const got = retrieve(doc, { types: ["cinematic"] });
    expect(got[0].kind).toBe("failure");
    setConfidence(doc, got[1].id, "proven", "Won 4 of 5 pairs.", "generation", T);
    expect(retrieve(doc, { types: ["cinematic"] })[0].confidence).toBe("proven");
  });
  it("leaves retired entries out", () => {
    const doc = seeded();
    for (const e of doc.entries) setConfidence(doc, e.id, "retired", "no", "owner", T);
    expect(retrieve(doc, { types: ["cinematic"] })).toEqual([]);
  });
  it("filters by engine but keeps engine-free entries", () => {
    const doc = seeded();
    addLesson(doc, cleanLesson({ kind: "technique", title: "Hold the reaction a beat", body: "Let the face land for 12 frames before cutting away.", types: ["reaction"], engines: [] })!, { source: "owner", note: "x" }, "owner", T);
    const got = retrieve(doc, { types: ["reaction"], engines: ["viggle"] });
    expect(got.map((e) => e.title)).toEqual(["Hold the reaction a beat"]);
  });
});

describe("knowledgeBlock", () => {
  it("states trust on every line and puts failures first", () => {
    const doc = fresh();
    addLesson(doc, lesson(), { source: "study", note: "x" }, "reverse-engineer", T);
    addLesson(doc, cleanLesson({ kind: "failure", title: "Long takes drift", body: "Past 5 s faces drift; split into shots.", types: ["cinematic"] })!, { source: "study", note: "x" }, "reverse-engineer", T);
    const block = knowledgeBlock(retrieve(doc, { types: ["cinematic"] }), ["cinematic"]);
    expect(block).toContain("Cinematic transformation");
    expect(block.indexOf("Long takes drift")).toBeLessThan(block.indexOf("camera move"));
    expect(block).toMatch(/\[HYPOTHESIS\]/);
    expect(knowledgeBlock([])).toBe("");
  });
});

describe("bookkeeping", () => {
  it("counts uses, edits safely and survives a bad stored doc", () => {
    const doc = fresh();
    const { entry } = addLesson(doc, lesson(), { source: "study", note: "x" }, "reverse-engineer", T);
    markUsed(doc, [entry.id, entry.id]);
    expect(doc.entries[0].uses).toBe(1);
    editEntry(doc, entry.id, { title: "no", body: "A better, edited body." }, T);
    expect(doc.entries[0].title).toContain("camera move");
    expect(doc.entries[0].body).toBe("A better, edited body.");
    expect(normalizeKnowledge("garbage")).toEqual(EMPTY_KNOWLEDGE);
    expect(knowledgeStats(doc).byType.cinematic).toBe(1);
  });
});
