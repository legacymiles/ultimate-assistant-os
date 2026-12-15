import { describe, expect, it } from "vitest";
import {
  accepted,
  addFeatures,
  addOwnFeature,
  briefText,
  canUndo,
  coerceFeatures,
  declined,
  draftFor,
  failDraft,
  featureTally,
  isBuildable,
  normalizeDraft,
  offlineFeatures,
  offlineReword,
  MAX_DRAFT,
  readyToBuild,
  REVISE_SYSTEM,
  reviseUser,
  setFeature,
  undoDraft,
  withText,
  type Draft,
  type DraftFeature,
} from "./draft";

const fresh = (text = "improve my baby app"): Draft => draftFor({ text });

const feature = (title: string, state: DraftFeature["state"] = "offered"): DraftFeature => ({
  id: `id-${title}`,
  title,
  why: "because",
  impact: 2,
  effort: "M",
  state,
  source: "agent",
});

describe("which items earn a draft", () => {
  it("is the ones that send work somewhere", () => {
    expect(isBuildable("edit")).toBe(true);
    expect(isBuildable("queue")).toBe(true);
    expect(isBuildable("task")).toBe(true);
  });

  it("is not the ones that just file something", () => {
    for (const a of ["todo", "buy", "event", "birthday", "memory", "save", "ask", "nothing"]) {
      expect(isBuildable(a)).toBe(false);
    }
  });
});

describe("draftFor", () => {
  it("starts from what the note proposed, and keeps it as the original", () => {
    const d = draftFor({ text: "add dark mode", label: "Dark mode" });
    expect(d.text).toBe("add dark mode");
    expect(d.original).toBe("add dark mode");
    expect(d.pass).toBe("raw");
  });

  it("falls back to the label when there is no text", () => {
    expect(draftFor({ label: "Dark mode" }).text).toBe("Dark mode");
  });

  it("returns the stored draft untouched when there is one", () => {
    const stored = { ...fresh(), text: "worked on" };
    expect(draftFor({ text: "ignored", draft: stored })).toBe(stored);
  });
});

describe("offlineReword", () => {
  it("expands the shorthand a phone note is full of", () => {
    const out = offlineReword("pls make it work w/ ur phone bc i cant read it");
    expect(out).toContain("Please");
    expect(out).toContain("your");
    expect(out).toContain("because");
    expect(out).toContain("can't");
    expect(out).not.toMatch(/\bpls\b/);
  });

  it("capitalises the sentence and closes it", () => {
    expect(offlineReword("make the buttons bigger")).toBe("Make the buttons bigger.");
  });

  it("writes the lone pronoun as I", () => {
    expect(offlineReword("i need this fixed")).toBe("I need this fixed.");
  });

  it("does not put a full stop on a two-word fragment", () => {
    expect(offlineReword("dark mode")).toBe("Dark mode");
  });

  it("keeps bullets as bullets and never closes them", () => {
    const out = offlineReword("- bigger buttons\n- dark mode on by default");
    expect(out.split("\n")).toEqual(["- Bigger buttons", "- Dark mode on by default"]);
  });

  it("adds no requirement that was not already there", () => {
    const out = offlineReword("improve my baby app");
    expect(out.toLowerCase()).not.toContain("login");
    expect(out.toLowerCase()).not.toContain("feature");
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(6);
  });

  it("tidies spacing without eating blank lines between paragraphs", () => {
    expect(offlineReword("one thing   here\n\n\n\nanother thing here")).toBe("One thing here.\n\nAnother thing here.");
  });

  it("survives an empty note", () => {
    expect(offlineReword("   \n  ")).toBe("");
  });
});

describe("moving the draft on", () => {
  it("keeps the previous version so undo has somewhere to go", () => {
    const d = withText(fresh(), "Improve my baby app.", "reworded");
    expect(d.text).toBe("Improve my baby app.");
    expect(d.pass).toBe("reworded");
    expect(d.history).toEqual([{ pass: "raw", text: "improve my baby app" }]);
    expect(canUndo(d)).toBe(true);
  });

  it("ignores a pass that changed nothing", () => {
    const d = fresh();
    expect(withText(d, d.text, "reworded").history).toEqual([]);
  });

  it("steps back one version at a time", () => {
    const one = withText(fresh(), "Improve my baby app.", "reworded");
    const two = withText(one, "<goal>…</goal>", "enhanced");
    const back = undoDraft(two);
    expect(back.text).toBe("Improve my baby app.");
    expect(back.pass).toBe("reworded");
    expect(undoDraft(back).text).toBe("improve my baby app");
  });

  it("falls back to the note's own words when there is no history left", () => {
    const edited = { ...fresh(), text: "something else", history: [] };
    expect(undoDraft(edited).text).toBe("improve my baby app");
    expect(undoDraft(edited).pass).toBe("raw");
  });

  it("says there is nothing to undo on an untouched draft", () => {
    expect(canUndo(fresh())).toBe(false);
  });

  it("clears the last error when the draft moves on", () => {
    const failed = failDraft(fresh(), "the model was down");
    expect(failed.error).toBe("the model was down");
    expect(withText(failed, "Improve my baby app.", "reworded").error).toBeUndefined();
  });
});

describe("features", () => {
  it("keeps every decision when the list is asked for again", () => {
    let d = addFeatures(fresh(), [feature("Child lock"), feature("Big buttons")]);
    d = setFeature(d, "id-Child lock", "in");
    d = setFeature(d, "id-Big buttons", "out");
    const again = addFeatures(d, [feature("Child lock"), feature("Big buttons"), feature("Sleep timer")]);
    expect(accepted(again).map((f) => f.title)).toEqual(["Child lock"]);
    expect(declined(again).map((f) => f.title)).toEqual(["Big buttons"]);
    expect(again.features.filter((f) => f.state === "offered").map((f) => f.title)).toEqual(["Sleep timer"]);
  });

  it("does not offer a declined feature back as new, however it is spelled", () => {
    let d = addFeatures(fresh(), [feature("Child lock")]);
    d = setFeature(d, "id-Child lock", "out");
    const again = addFeatures(d, [feature("child  LOCK")]);
    expect(again.features).toHaveLength(1);
    expect(again.features[0].state).toBe("out");
  });

  it("marks that features have been asked for, so an empty list reads as an answer", () => {
    expect(fresh().featuresAsked).toBeUndefined();
    expect(addFeatures(fresh(), []).featuresAsked).toBe(true);
  });

  it("takes one the owner typed, already accepted", () => {
    const d = addOwnFeature(fresh(), "Night light");
    expect(d.features[0].state).toBe("in");
    expect(d.features[0].source).toBe("you");
  });

  it("ignores an empty one", () => {
    expect(addOwnFeature(fresh(), "   ").features).toEqual([]);
  });

  it("counts what is in, out and still waiting", () => {
    let d = addFeatures(fresh(), [feature("A"), feature("B"), feature("C")]);
    d = setFeature(d, "id-A", "in");
    d = setFeature(d, "id-B", "out");
    expect(featureTally(d)).toEqual({ offered: 1, in: 1, out: 1 });
  });
});

describe("offlineFeatures", () => {
  it("picks up what the request is about", () => {
    const titles = offlineFeatures("improve my baby app").map((f) => f.title);
    expect(titles).toContain("Child lock");
  });

  it("tops the list up so the button is never empty", () => {
    expect(offlineFeatures("do the thing").length).toBeGreaterThanOrEqual(5);
  });

  it("never proposes the same thing twice", () => {
    const titles = offlineFeatures("a baby photo list to share with family").map((f) => f.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("offers everything for a decision, nothing pre-accepted", () => {
    expect(offlineFeatures("improve my baby app").every((f) => f.state === "offered")).toBe(true);
  });
});

describe("coerceFeatures", () => {
  it("reads the model's shape and fills the gaps", () => {
    const out = coerceFeatures({ features: [{ title: "Child lock", why: "safety", impact: 3, effort: "S" }] });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ title: "Child lock", why: "safety", impact: 3, effort: "S", state: "offered" });
  });

  it("drops anything without a title", () => {
    expect(coerceFeatures([{ why: "no title" }, null, "nope", { title: "Kept" }])).toHaveLength(1);
  });

  it("pins a silly impact or effort back to the middle", () => {
    const [f] = coerceFeatures([{ title: "X", impact: 9, effort: "XXL" }]);
    expect(f.impact).toBe(2);
    expect(f.effort).toBe("M");
  });

  it("returns nothing for junk", () => {
    expect(coerceFeatures(null)).toEqual([]);
    expect(coerceFeatures({ nope: 1 })).toEqual([]);
  });
});

describe("briefText", () => {
  const target = { noteTitle: "Improve my baby app" };

  it("leads with the request as it stands", () => {
    const out = briefText({ ...target, draft: withText(fresh(), "Make Baby No Scroll easier to use.", "reworded") });
    expect(out).toContain("<request>\nMake Baby No Scroll easier to use.\n</request>");
  });

  it("names the app's record so it gets read and updated", () => {
    const out = briefText({ ...target, app: { slug: "baby-no-scroll", title: "Baby No Scroll", path: "/apps/baby-no-scroll" }, draft: fresh() });
    expect(out).toContain("docs/apps/baby-no-scroll.md");
    expect(out).toContain("/apps/baby-no-scroll");
  });

  it("lists only the accepted features", () => {
    let d = addFeatures(fresh(), [feature("Child lock"), feature("Sleep timer"), feature("Big buttons")]);
    d = setFeature(d, "id-Child lock", "in");
    d = setFeature(d, "id-Big buttons", "out");
    const out = briefText({ ...target, draft: d });
    expect(out).toContain("1. Child lock — because");
    expect(out).not.toContain("Sleep timer");
  });

  it("names what was turned down, so it does not get helpfully added back", () => {
    let d = addFeatures(fresh(), [feature("Ads")]);
    d = setFeature(d, "id-Ads", "out");
    const out = briefText({ ...target, draft: d });
    expect(out).toContain("<do_not_build>");
    expect(out).toContain("- Ads");
  });

  it("leaves both lists out when nothing was decided", () => {
    const out = briefText({ ...target, draft: fresh() });
    expect(out).not.toContain("<build_these>");
    expect(out).not.toContain("<do_not_build>");
  });

  it("always carries the owner's own words, even after an enhance", () => {
    const d = withText(fresh(), "<goal>A calmer baby app</goal>", "enhanced");
    expect(briefText({ ...target, draft: d })).toContain("improve my baby app");
  });
});

describe("readyToBuild", () => {
  it("refuses a request too short to build from", () => {
    expect(readyToBuild(fresh("fix it")).ok).toBe(false);
  });

  it("accepts a real one", () => {
    expect(readyToBuild(fresh("Make the buttons bigger on Baby No Scroll")).ok).toBe(true);
  });

  it("refuses to start a second build of the same draft", () => {
    const d = { ...fresh("Make the buttons bigger"), build: { threadId: "t1", startedAt: "now", where: "pc" as const } };
    expect(readyToBuild(d)).toEqual({ ok: false, why: "This one is already building." });
  });
});

describe("normalizeDraft", () => {
  it("reads back everything that was stored", () => {
    let d = addFeatures(withText(fresh(), "Improve Baby No Scroll.", "reworded"), [feature("Child lock")]);
    d = setFeature(d, "id-Child lock", "in");
    d = { ...d, build: { threadId: "t_1", startedAt: "2026-12-12T00:00:00.000Z", model: "opus", base: "abc1234", where: "pc" } };
    const back = normalizeDraft(JSON.parse(JSON.stringify(d)));
    expect(back).toEqual(d);
  });

  it("returns nothing for junk", () => {
    expect(normalizeDraft(null)).toBeUndefined();
    expect(normalizeDraft({})).toBeUndefined();
    expect(normalizeDraft("words")).toBeUndefined();
  });

  it("drops a half-written build rather than showing one that never started", () => {
    expect(normalizeDraft({ text: "x", original: "x", build: { threadId: "t" } })?.build).toBeUndefined();
  });

  it("pins an unknown pass back to raw", () => {
    expect(normalizeDraft({ text: "x", original: "x", pass: "wizardry" })?.pass).toBe("raw");
  });

  it("survives features and history that are the wrong shape", () => {
    const back = normalizeDraft({ text: "x", original: "x", features: ["nope", null, { title: "Kept" }], history: [1, { text: "" }] });
    expect(back?.features.map((f) => f.title)).toEqual(["Kept"]);
    expect(back?.history).toEqual([]);
  });
});

describe("reviseUser", () => {
  it("gives the model the request and the words, clearly apart", () => {
    const out = reviseUser("Make the buttons bigger.", "take the login bit out");
    expect(out).toContain("THE REQUEST AS IT STANDS:");
    expect(out).toContain("Make the buttons bigger.");
    expect(out).toContain("WHAT THEY SAID TO CHANGE ABOUT IT:");
    expect(out).toContain("take the login bit out");
  });

  it("caps both, so a pasted essay can't run away with the call", () => {
    const out = reviseUser("x".repeat(20_000), "y".repeat(2_000));
    expect(out.length).toBeLessThan(MAX_DRAFT + 900);
  });
});

describe("REVISE_SYSTEM", () => {
  it("says a removal is a removal, which is the instruction models soften", () => {
    expect(REVISE_SYSTEM).toMatch(/taking something out means it is gone/i);
  });

  it("tells it to return the whole request, not a reply about it", () => {
    expect(REVISE_SYSTEM).toMatch(/never answer them/i);
    expect(REVISE_SYSTEM).toMatch(/whole changed request/i);
  });
});

// ---------------------------------------------------------------------------
// The owner's words survive, whole
// ---------------------------------------------------------------------------

describe("draftFor — whose words start the draft", () => {
  const note = "Improve my baby app\n\nBig buttons. Games by age. Fix the camera filter so it snaps on like a magnet.";

  it("starts from the whole note when that note is this one request", () => {
    // The model echoes a request back and can shorten it; the note cannot be
    // wrong about what the owner wrote.
    const d = draftFor({ text: "Improve my baby app", label: "Improve my baby app" }, note, true);
    expect(d.text).toBe(note);
    expect(d.original).toBe(note);
  });

  it("keeps the item's own share when the note held several requests", () => {
    const d = draftFor({ text: "Improve my baby app", label: "x" }, note, false);
    expect(d.text).toBe("Improve my baby app");
  });

  it("keeps the model's text when it is already the fuller of the two", () => {
    const fuller = note + " And a texting game for all ages.";
    const d = draftFor({ text: fuller, label: "x" }, note, true);
    expect(d.text).toBe(fuller);
  });

  it("leaves a draft that already exists alone", () => {
    const mine = { text: "mine", original: "mine", pass: "yours" as const, history: [], features: [] };
    expect(draftFor({ text: "other", draft: mine }, note, true)).toBe(mine);
  });

  it("works with no note at all", () => {
    expect(draftFor({ text: "Just this" }).text).toBe("Just this");
  });
});

describe("briefText — the net under every pass", () => {
  const long = "Improve my baby app. " + "Another thing I want changed. ".repeat(60) + "THE-LAST-ASK";

  it("carries the owner's words in full, including the last line", () => {
    const d = { text: "A tidy version.", original: long, pass: "reworded" as const, history: [], features: [] };
    const out = briefText({ draft: d, noteTitle: "Improve my baby app" });
    expect(long.length).toBeGreaterThan(1_500);
    expect(out).toContain("THE-LAST-ASK");
    expect(out).toContain(long.trim());
  });

  it("keeps their line breaks, because a note is a list of asks", () => {
    const lines = "Big buttons.\nGames by age.\nFix the camera.";
    const d = { text: "x", original: lines, pass: "raw" as const, history: [], features: [] };
    expect(briefText({ draft: d, noteTitle: "n" })).toContain(lines);
  });
});

describe("MAX_DRAFT", () => {
  it("is as big as a note can be, so a draft can hold the longest one", () => {
    expect(MAX_DRAFT).toBe(20_000);
  });
});

describe("draftFor — repairing a draft saved while the cap was in force", () => {
  const note = "Improve my baby app\n\n" + "Another thing to change. ".repeat(100) + "THE-LAST-ASK";
  const cut = note.slice(0, 2_000);
  const raw = (text: string) => ({ text, original: text, pass: "raw" as const, history: [], features: [] });

  it("rebuilds an untouched draft from the note it was cut from", () => {
    const d = draftFor({ text: cut, draft: raw(cut) }, note, true);
    expect(d.text).toBe(note);
    expect(d.original).toBe(note);
    expect(d.text).toContain("THE-LAST-ASK");
  });

  it("keeps the features already decided while doing it", () => {
    const stored = { ...raw(cut), features: [{ id: "f1", title: "Child lock", why: "", impact: 3 as const, effort: "S" as const, state: "in" as const, source: "agent" as const }] };
    expect(draftFor({ text: cut, draft: stored }, note, true).features).toHaveLength(1);
  });

  it("never touches a draft the owner has reworded", () => {
    const mine = { ...raw("My own tidy version."), pass: "reworded" as const };
    expect(draftFor({ text: cut, draft: mine }, note, true)).toBe(mine);
  });

  it("never touches a draft they edited by hand", () => {
    const mine = { text: "edited", original: cut, pass: "raw" as const, history: [], features: [] };
    expect(draftFor({ text: cut, draft: mine }, note, true)).toBe(mine);
  });

  it("never touches a draft with history behind it", () => {
    const mine = { ...raw(cut), history: [{ pass: "raw" as const, text: "before" }] };
    expect(draftFor({ text: cut, draft: mine }, note, true)).toBe(mine);
  });

  it("never touches one that is already building", () => {
    const mine = { ...raw(cut), build: { threadId: "t1", startedAt: "2026-12-14T09:00:00.000Z", where: "pc" as const } };
    expect(draftFor({ text: cut, draft: mine }, note, true)).toBe(mine);
  });

  it("leaves it alone when the note held several requests", () => {
    const mine = raw(cut);
    expect(draftFor({ text: cut, draft: mine }, note, false)).toBe(mine);
  });

  it("leaves it alone when the draft is already the whole note", () => {
    const mine = raw(note);
    expect(draftFor({ text: note, draft: mine }, note, true)).toBe(mine);
  });
});
