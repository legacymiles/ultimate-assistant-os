import { describe, expect, it } from "vitest";
import {
  applyRead,
  askAgain,
  clearRemoved,
  decide,
  emptyDoc,
  ingest,
  keyOf,
  localItems,
  matchApp,
  normalizeDoc,
  parseItems,
  purgeRemoved,
  readIncoming,
  readRoster,
  reconcile,
  readBudget,
  spendDaily,
  splitList,
  stuck,
  systemPrompt,
  userPrompt,
  viewNote,
  DAILY_AI_CAP,
  MAX_BODY,
  MAX_LIST,
  READ_CEILING,
  READ_FLOOR,
  REMOVED_MS,
  type NotesDoc,
} from "./engine";

const NOW = new Date("2026-10-25T23:00:00Z");

function withNote(body = "Mom bday Nov 12", title = "Mom bday") {
  return ingest(emptyDoc(), { title, body, created: "Oct 25, 2026 at 7:40 PM" }, NOW);
}

describe("readIncoming — whatever the Shortcut sends", () => {
  it("reads JSON fields however they were named", () => {
    const n = readIncoming({ Title: "Groceries", Body: "milk\neggs", Folder: "Notes", "Creation Date": "Oct 1, 2026", "Last Modified Date": "Oct 2, 2026" });
    expect(n).toMatchObject({ title: "Groceries", body: "milk\neggs", folder: "Notes", created: "Oct 1, 2026", modified: "Oct 2, 2026" });
  });
  it("takes a plain text body as the note, first line as the title", () => {
    expect(readIncoming("Call dentist\nbefore Friday")).toMatchObject({ title: "Call dentist", body: "Call dentist\nbefore Friday" });
  });
  it("ignores setup words typed in place of a variable", () => {
    const n = readIncoming({ title: "Repeat Item > tap it > Name", body: "Call dentist Friday", created: "Repeat Item → Creation Date" });
    expect(n).toMatchObject({ title: "Call dentist Friday", body: "Call dentist Friday", created: undefined });
    expect(readIncoming({ body: "Repeat Item" })).toBeNull();
  });
  it("fixes a note's title when the corrected Shortcut sends it again", () => {
    let { doc } = ingest(emptyDoc(), { title: "Call dentist Friday", body: "Call dentist Friday" }, NOW);
    const again = ingest(doc, { title: "Dentist", body: "Call dentist Friday", created: "Oct 27, 2026" }, NOW);
    expect(again.out.kind).toBe("same");
    expect(again.doc.notes).toHaveLength(1);
    expect(again.doc.notes[0].title).toBe("Dentist");
    doc = again.doc;
  });
  it("spots many notes glued into one push", async () => {
    const { isBatched } = await import("./engine");
    expect(isBatched({ title: "a\nb", body: "x", folder: "Notes\nNotes", created: "Oct 1\nOct 2" })).toBe(true);
    expect(isBatched({ title: "Groceries", body: "milk\neggs", folder: "Notes", created: "Oct 1, 2026" })).toBe(false);
  });
  it("never saves Jarvis's own earlier answer as a note", async () => {
    const { isEcho } = await import("./engine");
    expect(isEcho({ title: "push", body: '{"error":"No note came through.","ok":false}' })).toBe(true);
    expect(isEcho({ body: "Buy milk" })).toBe(false);
  });
  it("takes the note from a field with an unexpected name", () => {
    expect(readIncoming({ "Repeat Item": "Call mom tonight" })).toMatchObject({ body: "Call mom tonight", title: "Call mom tonight" });
  });
  it("describes what arrived without its words", async () => {
    const { describeArrival } = await import("./engine");
    expect(describeArrival({ body: "" }, "application/json")).toBe('Jarvis got: JSON with "body" (empty).');
    expect(describeArrival({ body: "secret stuff" }, "application/json")).not.toContain("secret");
  });
  it("refuses an empty note", () => {
    expect(readIncoming({ title: "", body: "  " })).toBeNull();
    expect(readIncoming(null)).toBeNull();
  });
});

describe("ingest — no duplicates, edits noticed", () => {
  it("adds a new note at the top, waiting to be read", () => {
    const { doc, out } = withNote();
    expect(out.kind).toBe("new");
    expect(doc.notes[0].status).toBe("reading");
  });
  it("the same note sent again is a no-op", () => {
    const { doc } = withNote();
    const again = ingest(doc, { title: "Mom bday", body: "Mom bday Nov 12", created: "Oct 25, 2026 at 7:40 PM" }, NOW);
    expect(again.out.kind).toBe("same");
    expect(again.doc.notes).toHaveLength(1);
  });
  it("an edited note is read again and keeps what was decided", () => {
    let { doc } = withNote();
    const id = doc.notes[0].id;
    doc = applyRead(doc, id, parseItems([{ action: "birthday", name: "Mom", when: "Nov 12", confidence: 0.9 }]));
    doc = decide(doc, { noteId: id, itemId: doc.notes[0].items[0].id, decision: "approve" }, NOW);
    const edited = ingest(doc, { title: "Mom bday", body: "Mom bday Nov 12\nget cake", created: "Oct 25, 2026 at 7:40 PM" }, NOW);
    expect(edited.out.kind).toBe("edited");
    expect(edited.doc.notes).toHaveLength(1);
    expect(edited.doc.notes[0].status).toBe("reading");
    expect(edited.doc.notes[0].items.map((i) => i.state)).toEqual(["done"]);
  });
  it("keys the same note the same way", () => {
    expect(keyOf({ title: "A", created: "x", body: "1" })).toBe(keyOf({ title: " a ", created: "X", body: "2" }));
  });
});

describe("parseItems — the trust boundary", () => {
  it("drops unknown actions and items missing what they need", () => {
    const items = parseItems({ items: [{ action: "launch-rockets" }, { action: "todo", text: "" }, { action: "birthday", name: "Sam" }, { action: "todo", text: "Buy milk", confidence: 0.8 }] });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ action: "todo", text: "Buy milk", raw: 0.8, state: "waiting" });
  });
  it("turns a dateless event into a to-do instead of guessing a date", () => {
    const [i] = parseItems([{ action: "event", label: "Dinner with Sam", text: "Dinner with Sam", confidence: 0.9 }]);
    expect(i.action).toBe("todo");
    expect(i.raw).toBeLessThanOrEqual(0.5);
  });
  it("caps how many things one note can propose", () => {
    const many = Array.from({ length: 20 }, (_, n) => ({ action: "todo", text: `t${n}` }));
    expect(parseItems(many)).toHaveLength(6);
  });
});

describe("decide — nothing runs without a yes, and it learns", () => {
  function ready(): { doc: NotesDoc; noteId: string; itemId: string } {
    let { doc } = withNote("Buy milk", "Buy milk");
    const noteId = doc.notes[0].id;
    doc = applyRead(doc, noteId, parseItems([{ action: "todo", text: "Buy milk", confidence: 0.7 }]));
    return { doc, noteId, itemId: doc.notes[0].items[0].id };
  }
  it("a fresh read waits — nothing is done until decided", () => {
    const { doc } = ready();
    expect(doc.notes[0].items.every((i) => i.state === "waiting")).toBe(true);
  });
  it("approve marks it done and records a right guess", () => {
    const { doc, noteId, itemId } = ready();
    const next = decide(doc, { noteId, itemId, decision: "approve" }, NOW);
    expect(next.notes[0].items[0].state).toBe("done");
    expect(next.outcomes.at(-1)).toMatchObject({ kind: "todo", ok: true });
    expect(next.examples.at(-1)).toMatchObject({ action: "todo", ok: true });
  });
  it("approving an edited version counts as a miss for the guess", () => {
    const { doc, noteId, itemId } = ready();
    const next = decide(doc, { noteId, itemId, decision: "approve", changed: true, patch: { text: "Buy oat milk" } }, NOW);
    expect(next.notes[0].items[0].text).toBe("Buy oat milk");
    expect(next.outcomes.at(-1)?.ok).toBe(false);
  });
  it("a second tap can't count twice", () => {
    const { doc, noteId, itemId } = ready();
    const once = decide(doc, { noteId, itemId, decision: "decline" }, NOW);
    expect(decide(once, { noteId, itemId, decision: "approve" }, NOW).outcomes).toHaveLength(1);
  });
  it("the score falls after the owner declines this kind a few times", () => {
    let doc: NotesDoc = emptyDoc();
    for (let n = 0; n < 6; n++) {
      doc = ingest(doc, { title: `n${n}`, body: `buy thing ${n}` }, NOW).doc;
      const id = doc.notes[0].id;
      doc = applyRead(doc, id, parseItems([{ action: "todo", text: `thing ${n}`, confidence: 0.9 }]));
      doc = decide(doc, { noteId: id, itemId: doc.notes[0].items[0].id, decision: "decline" }, NOW);
    }
    doc = ingest(doc, { title: "new", body: "buy bread" }, NOW).doc;
    doc = applyRead(doc, doc.notes[0].id, parseItems([{ action: "todo", text: "bread", confidence: 0.9 }]));
    const v = viewNote(doc.notes[0], doc.outcomes);
    expect(v.items[0].confidence.score).toBeLessThan(60);
    expect(v.waiting).toBe(1);
  });
  it("'change it' declines the old guesses and keeps the owner's words for the re-read", () => {
    const { doc, noteId } = ready();
    const r = askAgain(doc, noteId, "this is for my wife, put it on the calendar Saturday");
    expect(r.note.instruction).toMatch(/calendar/);
    expect(r.note.items).toHaveLength(0);
    expect(r.doc.outcomes.at(-1)?.ok).toBe(false);
  });
});

describe("splitList — the things on a list note", () => {
  it("splits the owner's own one-line shopping note", () => {
    expect(splitList("Eggs, relish, water, crackers, tuna")).toEqual(["Eggs", "relish", "water", "crackers", "tuna"]);
  });
  it("splits a column of lines, bullets and checkboxes off", () => {
    expect(splitList("- eggs\n* bread\n1. milk\n[ ] tuna\n[x] jam")).toEqual(["eggs", "bread", "milk", "tuna", "jam"]);
  });
  it("keeps a quantity that only looks like a bullet", () => {
    expect(splitList("2% milk\n12 eggs")).toEqual(["2% milk", "12 eggs"]);
  });
  it("drops the same thing twice, however it was written", () => {
    expect(splitList("Eggs\neggs\n- EGGS ")).toEqual(["Eggs"]);
  });
  it("takes an array as readily as a string, and caps a runaway note", () => {
    expect(splitList(["eggs", "bread"])).toEqual(["eggs", "bread"]);
    expect(splitList(Array.from({ length: 80 }, (_, n) => `thing ${n}`))).toHaveLength(MAX_LIST);
  });
  it("is empty for nothing, not a row of blanks", () => {
    expect(splitList("  ,  ,\n\n")).toEqual([]);
    expect(splitList(undefined)).toEqual([]);
  });
});

describe("matchApp — which project a note means", () => {
  // The real catalog's shape: several titles share "Studio", which is what
  // makes a loose name hard.
  const APPS = [
    { slug: "music-video-studio", title: "Music Video Studio" },
    { slug: "projects-timeline", title: "Projects Timeline" },
    { slug: "image-studio", title: "Image Studio" },
    { slug: "website-studio", title: "Website Studio" },
    { slug: "app-builder", title: "App Builder" },
    { slug: "jarvis", title: "Jarvis" },
  ];
  it('finds Music Video Studio from "the music studio"', () => {
    expect(matchApp("the music studio", APPS)?.slug).toBe("music-video-studio");
  });
  it("takes a slug or a path", () => {
    expect(matchApp("projects-timeline", APPS)?.slug).toBe("projects-timeline");
    expect(matchApp("/apps/image-studio", APPS)?.slug).toBe("image-studio");
  });
  it("takes the whole name, however it was capitalised", () => {
    expect(matchApp("Projects Timeline", APPS)?.slug).toBe("projects-timeline");
    expect(matchApp("my App Builder app", APPS)?.slug).toBe("app-builder");
  });
  it("refuses a category that fits several apps", () => {
    // Four titles hold "Studio"; guessing one of them would file the change
    // under the wrong project.
    expect(matchApp("studio", APPS)).toBeNull();
    expect(matchApp("the studio", APPS)).toBeNull();
  });
  it("refuses a name no app has", () => {
    expect(matchApp("the budgeting app", APPS)).toBeNull();
    expect(matchApp("", APPS)).toBeNull();
  });
  it("matches nothing when there are no apps to match", () => {
    expect(matchApp("music studio", [])).toBeNull();
  });
});

describe("the destinations the owner asked for", () => {
  it('reads a shopping list as ONE To-Buy card ("Eggs, relish, water, crackers, tuna")', () => {
    const [item] = parseItems([
      { action: "buy", things: ["Eggs", "relish", "water", "crackers", "tuna"], confidence: 0.9, why: "A shopping list." },
    ]);
    expect(item.action).toBe("buy");
    expect(item.lines).toHaveLength(5);
    expect(item.label).toBe("5 things to buy");
    // The card's text keeps every line, so an edit before approving sees them all.
    expect(item.text).toContain("crackers");
  });
  it("accepts a buy list the model sent as one comma string", () => {
    const [item] = parseItems([{ action: "buy", text: "Eggs, relish, tuna", confidence: 0.8 }]);
    expect(item.lines).toEqual(["Eggs", "relish", "tuna"]);
  });
  it("names one thing plainly rather than counting to one", () => {
    const [item] = parseItems([{ action: "buy", things: ["Tuna"], confidence: 0.8 }]);
    expect(item.label).toBe("Tuna");
  });
  it('routes an app change to a named project ("dark mode to the music studio")', () => {
    const [item] = parseItems([
      { action: "edit", app: "the music studio", text: "Add dark mode and improve the timeline", confidence: 0.85, why: "Names an app that exists." },
    ]);
    expect(item.action).toBe("edit");
    expect(item.app).toBe("the music studio");
    expect(item.raw).toBeGreaterThan(0.5);
  });
  it("never sounds sure about a change with no project named", () => {
    const [item] = parseItems([{ action: "edit", text: "add dark mode", confidence: 0.95 }]);
    expect(item.app).toBeUndefined();
    expect(item.raw).toBeLessThanOrEqual(0.45);
    expect(item.why).toMatch(/doesn't say which app/);
  });
  it("keeps a brand-new idea as queue, not an edit", () => {
    const [item] = parseItems([{ action: "queue", text: "Build an AI video prompt analyzer", confidence: 0.8 }]);
    expect(item.action).toBe("queue");
  });
  it("turns a note it cannot read into a question, with nothing to be sure of", () => {
    const [item] = parseItems([
      { action: "ask", question: "Is this a shopping list or a packing list?", confidence: 0.9 },
    ]);
    expect(item.action).toBe("ask");
    expect(item.question).toBe("Is this a shopping list or a packing list?");
    expect(item.raw).toBe(0);
    expect(item.label).toBe("Is this a shopping list or a packing list?");
  });
  it("drops an ask with no question in it", () => {
    expect(parseItems([{ action: "ask", confidence: 0.5 }])).toHaveLength(0);
  });
  it("teaches the model every destination, and that the note is never touched", () => {
    const p = systemPrompt("2026-10-25", []);
    for (const word of ['"buy"', '"edit"', '"ask"', '"queue"']) expect(p).toContain(word);
    expect(p).toMatch(/never delete, rewrite or move/i);
    expect(p).toMatch(/ONE "buy" item/);
  });
});

describe("a question is answered, not approved", () => {
  function withAsk() {
    const { doc, out } = withNote("Tuna, relish, batteries", "List");
    const items = parseItems([{ action: "ask", question: "Shopping or packing?", confidence: 0.5 }]);
    return { doc: applyRead(doc, out.note.id, items), noteId: out.note.id };
  }
  it("refuses an approve on a question", () => {
    const { doc, noteId } = withAsk();
    const itemId = doc.notes[0].items[0].id;
    expect(() => decide(doc, { noteId, itemId, decision: "approve" })).toThrow(/nothing to approve/i);
  });
  it("lets a question be dismissed", () => {
    const { doc, noteId } = withAsk();
    const itemId = doc.notes[0].items[0].id;
    expect(decide(doc, { noteId, itemId, decision: "decline" }).notes[0].items[0].state).toBe("declined");
  });
  it("counts an answered question as asking well, not as a wrong guess", () => {
    const { doc, noteId } = withAsk();
    const after = askAgain(doc, noteId, "It's a shopping list").doc;
    const last = after.outcomes.at(-1);
    expect(last?.kind).toBe("ask");
    expect(last?.ok).toBe(true);
  });
  it("still counts a replaced guess as declined", () => {
    const { doc, out } = withNote("Pay the water bill", "Bill");
    const withGuess = applyRead(doc, out.note.id, parseItems([{ action: "todo", text: "Pay water bill", confidence: 0.8 }]));
    const after = askAgain(withGuess, out.note.id, "No, remember it for later").doc;
    expect(after.outcomes.at(-1)).toMatchObject({ kind: "todo", ok: false });
  });
});

describe("simple mode and housekeeping", () => {
  it("still proposes something useful without AI, scored low", () => {
    // A grocery note is one To-Buy card holding every line, not a to-do per
    // line: approving a shop five times is the hand-copying this app replaces.
    const items = localItems({ title: "Groceries", body: "- buy milk\n- eggs\n- bread" });
    expect(items).toHaveLength(1);
    expect(items[0].action).toBe("buy");
    expect(items[0].lines).toEqual(["buy milk", "eggs", "bread"]);
    expect(items.every((i) => i.raw < 0.5 && i.engine === "simple")).toBe(true);
    expect(localItems({ title: "Jay birthday", body: "Jay birthday March 3" })[0].action).toBe("birthday");
  });
  it("names the project in simple mode too, from the owner's own note", () => {
    // With no AI key this is all the owner gets, so it still has to reach the
    // right project rather than shrugging the note into Folders.
    const apps = [
      { slug: "music-video-studio", title: "Music Video Studio" },
      { slug: "projects-timeline", title: "Projects Timeline" },
    ];
    const [item] = localItems({ title: "Music studio", body: "Add dark mode to the music studio and improve the timeline" }, apps);
    expect(item.action).toBe("edit");
    expect(item.app).toBe("Music Video Studio");
    expect(item.engine).toBe("simple");
  });
  it("leaves an app change unfiled rather than guessing, with no apps to match", () => {
    const [item] = localItems({ title: "Site", body: "Fix the header on the website" });
    expect(item.action).toBe("edit");
    expect(item.app).toBeUndefined();
  });
  it("keeps a brand-new build an idea, not a change", () => {
    const [item] = localItems({ title: "Idea", body: "Build an AI video prompt analyzer app" });
    expect(item.action).toBe("queue");
  });
  it("still reads a job list as to-dos, not a shop", () => {
    const items = localItems({ title: "Today", body: "call the dentist\nbook the car in" });
    expect(items.every((i) => i.action === "todo")).toBe(true);
    expect(items).toHaveLength(2);
  });
  it("tells the model today's date and the owner's recent habits", () => {
    const p = systemPrompt("2026-10-25", [{ note: "Mom bday", action: "birthday", label: "Mom", ok: true, at: "" }]);
    expect(p).toContain("2026-10-25");
    expect(p).toContain("approved");
  });
  it("caps AI reads per day", () => {
    let doc: NotesDoc = { ...emptyDoc(), daily: { day: "2026-10-25", count: DAILY_AI_CAP } };
    const r = spendDaily(doc, NOW);
    expect(r.allowed).toBe(false);
    doc = { ...emptyDoc(), daily: { day: "2026-10-24", count: DAILY_AI_CAP } };
    expect(spendDaily(doc, NOW).allowed).toBe(true);
  });
  it("finds reads that never finished", () => {
    const { doc } = withNote();
    expect(stuck(doc, new Date(NOW.getTime() + 5 * 60_000))).toHaveLength(1);
    expect(stuck(doc, NOW)).toHaveLength(0);
  });
  it("survives a junk stored doc", () => {
    expect(normalizeDoc("nope")).toEqual(emptyDoc());
    expect(normalizeDoc({ notes: [{ id: "x" }, 4] }).notes).toHaveLength(1);
  });
});

describe("notes deleted on the phone", () => {
  /** Three notes, newest first: "Third", "Second", "First". */
  function three(): NotesDoc {
    let doc = emptyDoc();
    for (const [i, title] of ["First", "Second", "Third"].entries()) {
      doc = ingest(doc, { title, body: `${title} body`, created: `Oct ${20 + i}, 2026` }, NOW).doc;
    }
    return doc;
  }

  it("reads the roster however Shortcuts joined it", () => {
    expect(readRoster({ names: "Third\nSecond\nFirst" })).toEqual(["Third", "Second", "First"]);
    expect(readRoster({ Names: "Third, Second" })).toEqual(["Third", "Second"]);
    // A note whose own NAME has commas must not become three names.
    expect(readRoster({ names: "Eggs, milk, bread\nSecond" })).toEqual(["Eggs, milk, bread", "Second"]);
  });
  it("is not a roster when there is no roster field", () => {
    expect(readRoster({ body: "Call dentist" })).toBeNull();
    expect(readRoster("Call dentist")).toBeNull();
  });

  it("removes the note the phone no longer lists", () => {
    const r = reconcile(three(), ["Third", "First"], NOW);
    expect(r.removed.map((n) => n.title)).toEqual(["Second"]);
    expect(r.doc.notes.filter((n) => !n.removedAt)).toHaveLength(2);
  });
  it("never removes anything on an empty or one-name roster", () => {
    expect(reconcile(three(), [], NOW).removed).toHaveLength(0);
    expect(reconcile(three(), ["Third"], NOW).removed).toHaveLength(0);
    expect(reconcile(three(), [], NOW).skipped).not.toBe("");
  });
  it("never removes anything when no name matches — a wrong link is not an empty phone", () => {
    const r = reconcile(three(), ["Shopping", "Gym", "Work"], NOW);
    expect(r.removed).toHaveLength(0);
    expect(r.skipped).not.toBe("");
  });
  it("leaves notes older than the roster's reach alone", () => {
    // The phone only listed its newest two; "First" is below that and unjudged.
    const r = reconcile(three(), ["Third", "Second"], NOW);
    expect(r.removed).toHaveLength(0);
  });
  it("still finds a note when the roster carried bodies instead of names", () => {
    const r = reconcile(three(), ["Third body", "First body"], NOW);
    expect(r.removed.map((n) => n.title)).toEqual(["Second"]);
  });
  it("brings a note back when it returns from Recently Deleted", () => {
    const gone = reconcile(three(), ["Third", "First"], NOW).doc;
    expect(gone.notes.find((n) => n.title === "Second")?.removedAt).toBeTruthy();
    const back = ingest(gone, { title: "Second", body: "Second body", created: "Oct 21, 2026" }, NOW).doc;
    expect(back.notes.find((n) => n.title === "Second")?.removedAt).toBeUndefined();
  });
  it("purges the trail after a day, and on demand", () => {
    const gone = reconcile(three(), ["Third", "First"], NOW).doc;
    expect(purgeRemoved(gone, NOW).notes).toHaveLength(3);
    expect(purgeRemoved(gone, new Date(NOW.getTime() + REMOVED_MS + 1)).notes).toHaveLength(2);
    expect(clearRemoved(gone).notes).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Nothing of the owner's words is cut
//
// A 2,600-character note reached the owner with everything past character 2,000
// gone, mid-word. Three ceilings stacked up: the proposal text was sliced at
// 2,000, the model was given 6,000 characters of the note, and it was allowed
// 900 tokens — too few to echo a long request, so the JSON came back cut, the
// parse threw, and the note dropped to simple mode which then hit the slice.
// ---------------------------------------------------------------------------

describe("a long note keeps every word", () => {
  const long = "Improve my baby app\n\n" + "I need this changed. ".repeat(140);

  it("does not cut a proposal's text at 2,000 characters", () => {
    expect(long.length).toBeGreaterThan(2_000);
    const [item] = parseItems({ items: [{ action: "queue", label: "Improve my baby app", text: long, confidence: 0.7 }] });
    // `str` trims, so the fixture's trailing space is the only difference.
    expect(item.text).toBe(long.trim());
    expect(item.text.length).toBeGreaterThan(2_000);
  });

  it("caps a proposal only at what a note itself can hold", () => {
    const huge = "x".repeat(MAX_BODY + 500);
    const [item] = parseItems({ items: [{ action: "queue", label: "Big", text: huge, confidence: 0.7 }] });
    expect(item.text.length).toBe(MAX_BODY);
  });

  it("shows the model the whole note, not its first few thousand characters", () => {
    const body = "a".repeat(9_000) + "THE-TAIL";
    expect(userPrompt({ title: "Long", body, folder: undefined, instruction: undefined })).toContain("THE-TAIL");
  });

  it("gives the read room to echo a long request back", () => {
    // 900 flat could not hold a 2,600-character request plus the JSON around it.
    expect(readBudget(long)).toBeGreaterThan(READ_FLOOR);
    expect(readBudget("Milk and eggs")).toBe(READ_FLOOR + 7);
    expect(readBudget("x".repeat(MAX_BODY))).toBe(READ_CEILING);
  });

  it("never asks for more tokens than the ceiling, however long the note", () => {
    expect(readBudget("x".repeat(500_000))).toBe(READ_CEILING);
  });
});
