import { describe, expect, it } from "vitest";
import { QUIET_DAYS, daysSince, scan, scanApp, summarize, type AppFacts } from "./scan";
import {
  accept,
  addChat,
  addOwnIdea,
  board,
  deny,
  markShipped,
  queueFolder,
  queueText,
  removeOwnIdea,
  undecide,
  DecideError,
} from "./decide";
import { appFromText, draftFromChat, offlineReply, titleFrom, buildDeepenDigest } from "./chat";
import { coerceDoc, coerceImprovement, emptyDoc, improvementId, type Improvement } from "./types";
import {
  crashesBySlug,
  driftWhy,
  healthOf,
  queueOpenBySlug,
  queueStuckBySlug,
  severityOf,
  slugFromUrl,
  tilesFrom,
  worstOf,
  type AppTile,
} from "./facts";

const NOW = new Date("2026-12-23T12:00:00.000Z");

function app(over: Partial<AppFacts> = {}): AppFacts {
  return {
    slug: "cook-connect",
    title: "Cook Connect",
    category: "Apps",
    reviewed: "2026-12-20",
    requested: [],
    features: ["Spades"],
    mustKeep: [],
    tests: 3,
    api: 4,
    tables: 2,
    policies: 4,
    signIn: 2,
    editCount: 40,
    lastEdit: "2026-12-22",
    editsSinceReview: 1,
    crashes: 0,
    queueOpen: 0,
    queueStuck: 0,
    ...over,
  };
}

describe("daysSince", () => {
  it("counts whole days and never goes negative", () => {
    expect(daysSince("2026-12-13", NOW)).toBe(10);
    expect(daysSince("2027-01-01", NOW)).toBe(0);
    expect(daysSince(null, NOW)).toBeNull();
    expect(daysSince("not a date", NOW)).toBeNull();
  });
});

describe("scanApp", () => {
  it("finds nothing when an app is healthy", () => {
    expect(scanApp(app(), NOW)).toEqual([]);
  });

  it("raises every written-down request as its own card, at the highest confidence", () => {
    const found = scanApp(app({ requested: ["Rematch button", "Show the bid wheel on phones"] }), NOW);
    expect(found).toHaveLength(2);
    expect(found.every((i) => i.kind === "requested")).toBe(true);
    expect(found.every((i) => i.confidence === 95)).toBe(true);
    expect(found[0].title).toBe("Rematch button");
  });

  it("quotes the request in the evidence, so accepting is never a leap", () => {
    const [idea] = scanApp(app({ requested: ["Rematch button"] }), NOW);
    expect(idea.evidence[0]).toContain("docs/apps/cook-connect.md");
    expect(idea.evidence[0]).toContain("Rematch button");
  });

  it("flags unfixed crashes", () => {
    const found = scanApp(app({ crashes: 3 }), NOW);
    expect(found.map((i) => i.kind)).toContain("crash");
    expect(found.find((i) => i.kind === "crash")?.title).toContain("3 unfixed crashes");
  });

  it("flags tables with no policy", () => {
    const found = scanApp(app({ policies: 0 }), NOW);
    expect(found.find((i) => i.kind === "security")?.title).toContain("row-level security");
  });

  it("flags data routes with no sign-in check, but only when there is data", () => {
    expect(scanApp(app({ signIn: 0 }), NOW).some((i) => i.kind === "security")).toBe(true);
    expect(scanApp(app({ signIn: 0, tables: 0, policies: 0, api: 2 }), NOW).some((i) => i.kind === "security")).toBe(
      false,
    );
  });

  it("flags routes with no tests, and stays quiet when there are no routes", () => {
    expect(scanApp(app({ tests: 0 }), NOW).some((i) => i.kind === "tests")).toBe(true);
    expect(scanApp(app({ tests: 0, api: 0 }), NOW).some((i) => i.kind === "tests")).toBe(false);
  });

  it("flags a record that is five or more edits behind", () => {
    expect(scanApp(app({ editsSinceReview: 4 }), NOW).some((i) => i.kind === "record")).toBe(false);
    const found = scanApp(app({ editsSinceReview: 9 }), NOW);
    expect(found.find((i) => i.kind === "record")?.title).toContain("9 changes");
  });

  it("counts every edit as unreviewed when the record was never reviewed", () => {
    const found = scanApp(app({ reviewed: null, editsSinceReview: 40 }), NOW);
    expect(found.find((i) => i.kind === "record")?.evidence[0]).toContain("never been reviewed");
  });

  it("only calls an app quiet when work is still open", () => {
    const old = { lastEdit: "2026-06-01", editsSinceReview: 0 };
    expect(scanApp(app(old), NOW).some((i) => i.kind === "quiet")).toBe(false);
    const found = scanApp(app({ ...old, requested: ["Rematch button"] }), NOW);
    expect(found.some((i) => i.kind === "quiet")).toBe(true);
    expect(daysSince("2026-06-01", NOW)).toBeGreaterThanOrEqual(QUIET_DAYS);
  });

  it("flags stuck 24/7 tasks", () => {
    expect(scanApp(app({ queueStuck: 2 }), NOW).some((i) => i.kind === "queue")).toBe(true);
  });

  it("gives every card evidence and a first step — no generic filler", () => {
    const found = scanApp(
      app({ requested: ["Rematch"], crashes: 1, policies: 0, tests: 0, editsSinceReview: 7, queueStuck: 1 }),
      NOW,
    );
    expect(found.length).toBeGreaterThan(4);
    for (const i of found) {
      expect(i.evidence.length).toBeGreaterThan(0);
      expect(i.evidence.every((e) => e.trim().length > 0)).toBe(true);
      expect(i.firstStep.trim().length).toBeGreaterThan(0);
      expect(i.prompt.trim().length).toBeGreaterThan(0);
    }
  });

  it("gives an idea the same id every rescan, so a denial sticks", () => {
    const a = scanApp(app({ crashes: 2 }), NOW).find((i) => i.kind === "crash");
    const b = scanApp(app({ crashes: 2 }), new Date("2027-01-05T00:00:00Z")).find((i) => i.kind === "crash");
    expect(a?.id).toBe(b?.id);
  });
});

describe("scan", () => {
  it("sorts the surest findings first", () => {
    const found = scan({ apps: [app({ requested: ["Rematch"], tests: 0, signIn: 0 })], now: NOW });
    expect(found[0].confidence).toBe(95);
    expect(found.at(-1)?.confidence).toBe(65);
  });

  it("summarizes only the signals it really read", () => {
    const s = summarize([app({ requested: ["x"], crashes: 2 })], scan({ apps: [app({ crashes: 2 })], now: NOW }));
    expect(s.apps).toBe(1);
    expect(s.signals.map((x) => x.label)).toContain("unfixed crashes");
    expect(s.signals.some((x) => x.n === 0)).toBe(false);
  });
});

// --- decisions ----------------------------------------------------------------

const idea = (over: Partial<Improvement> = {}): Improvement => ({
  id: "requested:cook-connect:rematch-button",
  slug: "cook-connect",
  app: "Cook Connect",
  kind: "requested",
  title: "Rematch button",
  why: "You wrote it down.",
  firstStep: "Build it.",
  effort: "hours",
  confidence: 95,
  evidence: ["record › Requested"],
  prompt: "Cook Connect: rematch button",
  source: "scan",
  at: NOW.toISOString(),
  ...over,
});

describe("accept and deny", () => {
  it("moves an idea off the open board and remembers why", () => {
    const one = idea();
    let doc = emptyDoc();
    expect(board([one], doc, NOW).counts.open).toBe(1);

    doc = accept(doc, one.id, NOW, "q1");
    const after = board([one], doc, NOW);
    expect(after.counts.open).toBe(0);
    expect(after.counts.accepted).toBe(1);
    expect(after.decisions[one.id].queueId).toBe("q1");
  });

  it("keeps a denial even after the scan raises it again", () => {
    const one = idea();
    const doc = deny(emptyDoc(), one.id, NOW, "not worth it");
    const again = board([one], doc, NOW);
    expect(again.counts.open).toBe(0);
    expect(again.counts.denied).toBe(1);
    expect(again.decisions[one.id].note).toBe("not worth it");
  });

  it("reopens on undecide, and marks shipped without losing the queue id", () => {
    const one = idea();
    let doc = accept(emptyDoc(), one.id, NOW, "q1");
    doc = markShipped(doc, one.id, NOW);
    expect(board([one], doc, NOW).counts.shipped).toBe(1);
    expect(doc.decisions[one.id].queueId).toBe("q1");
    doc = undecide(doc, one.id);
    expect(board([one], doc, NOW).counts.open).toBe(1);
  });

  it("refuses to delete a scanned idea — that is what deny is for", () => {
    const one = idea();
    expect(() => removeOwnIdea(emptyDoc(), one.id)).toThrow(DecideError);
    const doc = addOwnIdea(emptyDoc(), idea({ id: "owner:cook-connect:mine", source: "you", kind: "owner" }));
    expect(removeOwnIdea(doc, "owner:cook-connect:mine").own).toHaveLength(0);
  });
});

describe("board", () => {
  it("merges the owner's ideas with the scan and counts them per app", () => {
    const mine = idea({ id: "owner:jarvis:mine", slug: "jarvis", app: "Jarvis", kind: "owner", source: "you" });
    const doc = addOwnIdea(emptyDoc(), mine);
    const b = board([idea()], doc, NOW);
    expect(b.counts.open).toBe(2);
    expect(b.byApp["cook-connect"]).toBe(1);
    expect(b.byApp.jarvis).toBe(1);
    expect(b.byKind.owner).toBe(1);
  });

  it("lets the scan's measured wording win over a model's for the same id", () => {
    const measured = idea({ why: "measured" });
    const guessed = idea({ why: "guessed", source: "jarvis" });
    const b = board([measured], addOwnIdea(emptyDoc(), guessed), NOW);
    expect(b.ideas).toHaveLength(1);
    expect(b.ideas[0].why).toBe("measured");
  });

  it("filters by app, kind and words", () => {
    const list = [idea(), idea({ id: "tests:jarvis:first-test", slug: "jarvis", app: "Jarvis", kind: "tests", title: "Write the first test" })];
    expect(board(list, emptyDoc(), NOW, { slug: "jarvis" }).ideas).toHaveLength(1);
    expect(board(list, emptyDoc(), NOW, { kind: "tests" }).ideas).toHaveLength(1);
    expect(board(list, emptyDoc(), NOW, { search: "rematch" }).ideas).toHaveLength(1);
    expect(board(list, emptyDoc(), NOW, { search: "nothing here" }).ideas).toHaveLength(0);
  });

  it("counts kinds for the view being read, not always the open pile", () => {
    const one = idea();
    const doc = accept(emptyDoc(), one.id, NOW, "q1");
    expect(board([one], doc, NOW, { view: "open" }).byKind.requested).toBe(0);
    expect(board([one], doc, NOW, { view: "accepted" }).byKind.requested).toBe(1);
    // The app tiles always count open ideas, whichever view is on screen.
    expect(board([one], doc, NOW, { view: "accepted" }).byApp["cook-connect"]).toBeUndefined();
  });

  it("counts only recently raised open ideas as fresh", () => {
    const old = idea({ id: "requested:cook-connect:old", at: "2026-11-01T00:00:00.000Z" });
    expect(board([idea(), old], emptyDoc(), NOW).fresh).toBe(1);
  });
});

describe("queueText", () => {
  it("carries the evidence into the brief so the next session need not come back", () => {
    const text = queueText(idea());
    expect(text).toContain("Cook Connect: rematch button");
    expect(text).toContain("What was noticed:");
    expect(text).toContain("record › Requested");
    expect(text).toContain("confidence 95%");
  });

  it("stays inside the queue's size limit", () => {
    const text = queueText(idea({ prompt: "x".repeat(5000) }));
    expect(text.length).toBeLessThanOrEqual(3800);
  });

  it("files against the app, or the hub when no app was named", () => {
    expect(queueFolder(idea())).toBe("app:cook-connect");
    expect(queueFolder(idea({ slug: "" }))).toBe("app:ultimate-assistant-os");
  });
});

// --- the chat -------------------------------------------------------------------

const APPS = [
  { slug: "cook-connect", title: "Cook Connect" },
  { slug: "jarvis", title: "Jarvis" },
  { slug: "seedance-studio", title: "Music Video Studio" },
  { slug: "music-creator", title: "Music Creator" },
];

describe("appFromText", () => {
  it("finds the app by name", () => {
    expect(appFromText("cook connect should remember my last bid", APPS)?.slug).toBe("cook-connect");
  });

  it("prefers the longest name, so Music Video Studio is not read as Music Creator", () => {
    expect(appFromText("music video studio needs a loop button", APPS)?.slug).toBe("seedance-studio");
  });

  it("takes an explicit @slug over anything in the sentence", () => {
    expect(appFromText("@jarvis cook connect is fine", APPS)?.slug).toBe("jarvis");
  });

  it("falls back to the app whose page the chat is on", () => {
    expect(appFromText("add a rematch button", APPS, "cook-connect")?.slug).toBe("cook-connect");
    expect(appFromText("add a rematch button", APPS)).toBeNull();
  });
});

describe("titleFrom", () => {
  it("takes the first sentence and drops the @mention", () => {
    expect(titleFrom("@jarvis Remember my last bid. Also show it on the table.")).toBe("Remember my last bid");
  });

  it("keeps a short fragment rather than returning nothing", () => {
    expect(titleFrom("Dark mode.")).toBe("Dark mode");
  });
});

describe("draftFromChat", () => {
  it("makes a real card with the owner's own words, with no model involved", () => {
    const made = draftFromChat({ text: "Cook Connect should remember my last bid", apps: APPS, now: NOW });
    expect(made?.slug).toBe("cook-connect");
    expect(made?.kind).toBe("owner");
    expect(made?.confidence).toBe(100);
    expect(made?.evidence[0]).toContain("Cook Connect should remember my last bid");
    expect(made?.prompt).toContain("Cook Connect should remember my last bid");
  });

  it("refuses a typo", () => {
    expect(draftFromChat({ text: "hm", apps: APPS, now: NOW })).toBeNull();
  });

  it("says plainly when it could not tell which app", () => {
    const made = draftFromChat({ text: "make the buttons bigger everywhere", apps: APPS, now: NOW });
    expect(made?.slug).toBe("");
    expect(offlineReply(made, "x")).toContain("couldn't tell which app");
  });

  it("gives the same id for the same idea, so it is not filed twice", () => {
    const a = draftFromChat({ text: "Cook Connect should remember my last bid", apps: APPS, now: NOW });
    const b = draftFromChat({ text: "cook connect should remember my last bid!", apps: APPS, now: NOW });
    expect(a?.id).toBe(b?.id);
  });
});

describe("buildDeepenDigest", () => {
  it("shows the model the facts and what not to repeat", () => {
    const text = buildDeepenDigest({
      app: {
        slug: "cook-connect",
        title: "Cook Connect",
        whatItDoes: "Recipes and card games.",
        features: ["Spades"],
        mustKeep: ["Renig rule"],
        requested: ["Rematch button"],
      },
      edits: ["2026-12-22 · Spades: bid wheel"],
      known: ["Write the first test"],
      denied: ["Add a paywall"],
    });
    expect(text).toContain("Recipes and card games.");
    expect(text).toContain("do not propose these again");
    expect(text).toContain("never propose removing these");
    expect(text).toContain("Add a paywall");
  });
});

// --- facts ------------------------------------------------------------------------

describe("fact counting", () => {
  it("reads the app slug out of a page url", () => {
    expect(slugFromUrl("https://bighomieai.com/apps/cook-connect/play")).toBe("cook-connect");
    expect(slugFromUrl("/login")).toBe("");
  });

  it("counts unresolved crashes once per app, however many pages they hit", () => {
    const counts = crashesBySlug([
      { urls: ["/apps/jarvis", "/apps/jarvis#x"], count: 9 },
      { urls: ["/apps/jarvis"], resolvedAt: "2026-12-01" },
      { urls: ["/apps/cook-connect"] },
    ]);
    expect(counts.jarvis).toBe(1);
    expect(counts["cook-connect"]).toBe(1);
  });

  it("counts queue rows by folder and stuck 24/7 tasks by status", () => {
    expect(queueOpenBySlug([{ folder: "app:jarvis" }, { folder: "app:jarvis" }, { folder: "inbox" }]).jarvis).toBe(2);
    const stuck = queueStuckBySlug([
      { app: "jarvis", status: "failed" },
      { app: "jarvis", status: "running" },
      { app: "cook-connect", status: "needs_input" },
    ]);
    expect(stuck.jarvis).toBe(1);
    expect(stuck["cook-connect"]).toBe(1);
  });

  it("calls an app healthy, watched or in trouble from evidence only", () => {
    expect(healthOf({ crashes: 0, queueStuck: 0, editsSinceReview: 1, tests: 2, api: 3 })).toBe("good");
    expect(healthOf({ crashes: 0, queueStuck: 0, editsSinceReview: 1, tests: 0, api: 3 })).toBe("watch");
    expect(healthOf({ crashes: 1, queueStuck: 0, editsSinceReview: 0, tests: 9, api: 3 })).toBe("attention");
  });

  it("puts the apps needing attention at the top of the board", () => {
    const tiles = tilesFrom([
      app({ slug: "a", title: "A", crashes: 0 }),
      app({ slug: "b", title: "B", crashes: 2 }),
    ]);
    expect(tiles[0].slug).toBe("b");
    expect(tiles.find((t) => t.slug === "a")?.health).toBe("good");
  });
});

// --- stored blobs -------------------------------------------------------------------

describe("coerceDoc", () => {
  it("repairs anything, including nothing at all", () => {
    expect(coerceDoc(null)).toEqual(emptyDoc());
    expect(coerceDoc({ own: "nope", decisions: 7, chat: null }).own).toEqual([]);
  });

  it("drops a decision with a status it does not know", () => {
    const doc = coerceDoc({ decisions: { a: { status: "maybe" }, b: { status: "denied", at: NOW.toISOString() } } });
    expect(Object.keys(doc.decisions)).toEqual(["b"]);
  });

  it("keeps the chat in order and drops empty turns", () => {
    let doc = addChat(emptyDoc(), "you", "first", [], NOW);
    doc = addChat(doc, "jarvis", "   ", [], NOW);
    doc = addChat(doc, "jarvis", "second", ["x"], NOW);
    expect(doc.chat.map((t) => t.text)).toEqual(["first", "second"]);
  });
});

describe("coerceImprovement", () => {
  it("drops a model's half-idea rather than patching it up", () => {
    expect(coerceImprovement({ kind: "jarvis", title: "x" })).toBeNull();
    expect(coerceImprovement({ kind: "jarvis", title: "x", why: "y", evidence: [] })).toBeNull();
    expect(coerceImprovement({ kind: "nonsense", title: "x", why: "y", evidence: ["z"] })).toBeNull();
  });

  it("accepts a whole one and clamps its confidence", () => {
    const made = coerceImprovement({
      kind: "jarvis",
      slug: "Cook-Connect!",
      title: "Do a thing",
      why: "Because",
      evidence: ["something"],
      confidence: 900,
    });
    expect(made?.slug).toBe("cook-connect");
    expect(made?.confidence).toBe(100);
    expect(made?.id).toBe(improvementId("jarvis", "cook-connect", "Do a thing"));
  });
});

describe("how far an app has drifted", () => {
  const tile = (over: Partial<AppTile>): AppTile => ({
    slug: "x",
    title: "X",
    category: "Apps",
    tag: "",
    route: "/apps/x",
    hasRecord: true,
    editCount: 0,
    lastEdit: null,
    reviewed: null,
    editsSinceReview: 0,
    crashes: 0,
    queueOpen: 0,
    queueStuck: 0,
    tests: 3,
    openIdeas: 0,
    health: "good",
    ...over,
  });

  it("puts one crash above a long documentation drift", () => {
    // Someone hit the crash today; the stale record has been stale for weeks.
    expect(severityOf(tile({ crashes: 1 }))).toBeGreaterThan(severityOf(tile({ editsSinceReview: 20 })));
  });

  it("counts one point per shipped change nobody wrote down", () => {
    expect(severityOf(tile({ editsSinceReview: 13 }))).toBe(13);
    expect(severityOf(tile({ editsSinceReview: 127 }))).toBeGreaterThan(severityOf(tile({ editsSinceReview: 13 })));
  });

  it("stops one wildly stale record from flattening every other bar", () => {
    // Without the cap a 400-behind app would make every other bar invisible.
    expect(severityOf(tile({ editsSinceReview: 400 }))).toBe(120);
  });

  it("treats an app with no record at all as drifting", () => {
    expect(severityOf(tile({ hasRecord: false }))).toBeGreaterThan(0);
  });

  it("never divides by zero when nothing has drifted", () => {
    expect(worstOf([tile({})])).toBe(1);
  });

  it("gives the band its worst app to scale against", () => {
    expect(worstOf([tile({ editsSinceReview: 5 }), tile({ editsSinceReview: 40 })])).toBe(40);
  });
});

describe("why an app scored what it scored", () => {
  const base: AppTile = {
    slug: "a",
    title: "A",
    category: "AI",
    tag: "",
    route: "/apps/a",
    hasRecord: true,
    reviewed: null,
    editCount: 0,
    editsSinceReview: 0,
    lastEdit: null,
    crashes: 0,
    queueOpen: 0,
    queueStuck: 0,
    tests: 3,
    openIdeas: 0,
    health: "good",
  };

  it("says the thing that outranks the behind count", () => {
    // The bug this exists for: a tile 13 behind sorted above a tile 18 behind,
    // and nothing on screen explained it.
    const quiet = { ...base, editsSinceReview: 13, tests: 0 };
    const behind = { ...base, editsSinceReview: 18 };
    expect(severityOf(quiet)).toBeGreaterThan(severityOf(behind));
    expect(driftWhy(quiet)).toEqual(["13 changes not written down", "no tests"]);
  });

  it("puts a crash first, because a crash is the headline", () => {
    expect(driftWhy({ ...base, crashes: 2, editsSinceReview: 4 })[0]).toBe("2 crashes");
  });

  it("counts one of a thing in the singular", () => {
    expect(driftWhy({ ...base, crashes: 1, editsSinceReview: 1 })).toEqual([
      "1 crash",
      "1 change not written down",
    ]);
  });

  it("says no record rather than no tests, which is the smaller worry", () => {
    expect(driftWhy({ ...base, hasRecord: false, tests: 0 })).toEqual(["no record"]);
  });

  it("says nothing at all about an app with nothing wrong", () => {
    expect(driftWhy(base)).toEqual([]);
    expect(severityOf(base)).toBe(0);
  });

  it("admits when the count was capped, so 'drift 120' over '127 behind' reads on purpose", () => {
    expect(driftWhy({ ...base, editsSinceReview: 127 })).toEqual([
      "127 changes not written down (counted to 120)",
    ]);
    expect(driftWhy({ ...base, editsSinceReview: 120 })).toEqual(["120 changes not written down"]);
  });

  it("names a stuck queue row", () => {
    expect(driftWhy({ ...base, queueStuck: 3 })).toEqual(["3 stuck in the queue"]);
  });
});
