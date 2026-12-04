import { describe, expect, it } from "vitest";
import { draftOffline, featureFor, featureTitle, firstSentence, keywordsFor, parseDraft, systemPrompt, userPrompt, type AppFacts } from "./draft";
import { LAUNCH_FLOOR, matchTutorials, pickTutorial, scoreTutorial, terms, tourUrl } from "./launch";
import { createTutorial, emptyDoc, normalizeTutorial } from "./engine";
import type { Tutorial } from "./types";

const facts: AppFacts = {
  slug: "iphone-notes",
  title: "iPhone Notes",
  route: "/apps/iphone-notes",
  whatItDoes: "An iPhone Shortcut sends the notes you wrote lately, and Jarvis reads each one into what it would do. Nothing runs until you tap Approve.",
  features: [
    "Nothing happens until you approve it. The action runs first and only then is the yes recorded.",
    "Shopping goes to To-Buy, as one card. One line of commas becomes a single card holding every thing.",
    "A setup walk-through that matches what the phone actually shows. Find Notes is set with Sort by.",
  ],
  pages: ["/apps/iphone-notes"],
  hooks: [
    { selector: '[data-tutorial="approve"]', label: "Approve", kind: "hook" },
    { selector: '[data-tutorial="shopping-card"]', label: "Shopping list card", kind: "hook" },
    { selector: "#ipn-setup", label: "Setup", kind: "id" },
  ],
};

describe("reading the record", () => {
  it("takes one sentence, not a paragraph", () => {
    expect(firstSentence(facts.whatItDoes)).toBe("An iPhone Shortcut sends the notes you wrote lately, and Jarvis reads each one into what it would do.");
  });

  it("cuts an over-long sentence with an ellipsis rather than mid-word nonsense", () => {
    const long = `${"word ".repeat(60)}end.`;
    const cut = firstSentence(long, 40);
    expect(cut.length).toBeLessThanOrEqual(40);
    expect(cut.endsWith("…")).toBe(true);
  });

  it("turns a feature bullet into a title with no full stop", () => {
    expect(featureTitle(facts.features[0])).toBe("Nothing happens until you approve it");
  });

  it("matches a button to the feature that explains it, and only on real overlap", () => {
    expect(featureFor(facts.hooks[0], facts.features)).toContain("approve");
    expect(featureFor(facts.hooks[1], facts.features)).toContain("Shopping");
    expect(featureFor({ selector: "#x", label: "Qzxv", kind: "id" }, facts.features)).toBeNull();
  });
});

describe("the offline draft (no AI key)", () => {
  const draft = draftOffline(facts);

  it("points its steps at buttons that were really on the page", () => {
    const targeted = draft.steps!.flatMap((s) => s.targets);
    expect(targeted).toEqual(['[data-tutorial="approve"]', '[data-tutorial="shopping-card"]', "#ipn-setup"]);
    for (const t of targeted) expect(facts.hooks.map((h) => h.selector)).toContain(t);
  });

  it("opens with what the app is for and closes with a sign-off", () => {
    expect(draft.steps![0].title).toBe("Welcome to iPhone Notes");
    expect(draft.steps![0].path).toBe("/apps/iphone-notes");
    expect(draft.steps!.at(-1)!.title).toBe("That is it");
  });

  it("says plainly that it was written without AI", () => {
    expect(draft.source).toBe("offline");
    expect(draft.note).toContain("without AI");
  });

  it("is good enough to approve as it stands", () => {
    const { doc, tutorial } = createTutorial(emptyDoc(), draft, "2026-12-03T12:00:00.000Z");
    expect(doc.tutorials).toHaveLength(1);
    const normalized = normalizeTutorial(tutorial);
    expect(normalized?.steps.length).toBe(draft.steps!.length);
  });

  it("falls back to the record's features when no button could be read", () => {
    const blind = draftOffline({ ...facts, hooks: [] });
    expect(blind.steps!.every((s) => s.targets.length === 0)).toBe(true);
    expect(blind.steps!.map((s) => s.title)).toContain("Nothing happens until you approve it");
    expect(blind.summary).toContain("from its record");
  });

  it("takes its title from what was asked for", () => {
    expect(draftOffline(facts, "How do I set up the Shortcut?").title).toBe("How do I set up the Shortcut?");
  });

  it("never writes more steps than a tutorial may hold", () => {
    const many = draftOffline({
      ...facts,
      hooks: Array.from({ length: 40 }, (_, i) => ({ selector: `#b${i}`, label: `Button ${i}`, kind: "id" as const })),
    });
    expect(many.steps!.length).toBeLessThanOrEqual(10);
  });
});

describe("what the model is told", () => {
  const system = systemPrompt(facts);

  it("hands it the real elements, with the words on them", () => {
    expect(system).toContain('[data-tutorial="approve"]');
    expect(system).toContain("the words on it: Approve");
    expect(system).toContain("ELEMENTS ON THE PAGE (3)");
  });

  it("forbids inventing a selector, and says what to do instead", () => {
    expect(system).toContain("copied EXACTLY");
    expect(system).toContain("empty");
  });

  it("tells it there is nothing to point at when the page could not be read", () => {
    expect(systemPrompt({ ...facts, hooks: [] })).toContain("NO ELEMENTS COULD BE READ");
  });

  it("asks for what was actually requested", () => {
    expect(userPrompt(facts, "setting up the Shortcut")).toContain("setting up the Shortcut");
    expect(userPrompt(facts, "")).toContain("for the first time");
  });
});

describe("the model's answer", () => {
  const answer = {
    title: "Set up iPhone Notes",
    summary: "From the Shortcut to your first approved note.",
    steps: [
      { title: "What this is for", body: "Your notes arrive here.", target: "" },
      { title: "Approve one", body: "Press Approve and it runs.", target: '[data-tutorial="approve"]', side: "left", device: "laptop" },
      { title: "Open settings", body: "Tap the gear.", target: ".settings-button", missingNote: "No gear on this screen." },
    ],
  };

  const parsed = parseDraft(answer, facts, "set up");

  it("keeps a target it was given and drops one it invented", () => {
    expect(parsed).not.toBeNull();
    const steps = parsed!.draft.steps!;
    expect(steps[1].targets).toEqual(['[data-tutorial="approve"]']);
    expect(steps[2].targets).toEqual([]);
    expect(parsed!.invented).toEqual([".settings-button"]);
  });

  it("keeps the invented step's words as a note about the screen", () => {
    const steps = parsed!.draft.steps!;
    expect(steps[2].title).toBe("Open settings");
    expect(steps[2].body).toBe("Tap the gear.");
    expect(steps[2].missingNote).toBe("No gear on this screen.");
  });

  it("tells the owner how many steps lost their button", () => {
    expect(parsed!.draft.note).toContain("1 step asked for a button that is not on the page");
    expect(parsed!.draft.source).toBe("ai");
  });

  it("says nothing about dropped buttons when none were dropped", () => {
    const clean = parseDraft({ ...answer, steps: answer.steps.slice(0, 2) }, facts);
    expect(clean!.draft.note).not.toContain("asked for a button");
    expect(clean!.draft.note).toContain("Preview it");
  });

  it("keeps the side and device it chose", () => {
    const steps = parsed!.draft.steps!;
    expect(steps[1].side).toBe("left");
    expect(steps[1].device).toBe("laptop");
    expect(steps[0].side).toBe("bottom");
    expect(steps[0].device).toBe("any");
  });

  it("returns nothing for an answer with no usable steps", () => {
    expect(parseDraft({ steps: [] }, facts)).toBeNull();
    expect(parseDraft("not json", facts)).toBeNull();
    expect(parseDraft({ steps: [{}, { title: "" }] }, facts)).toBeNull();
  });

  it("collects the words that should launch it", () => {
    expect(keywordsFor(facts, "set up the shortcut")).toContain("iphone-notes");
    expect(keywordsFor(facts, "set up the shortcut")).toContain("shortcut");
  });
});

describe("launching from a question", () => {
  const base = {
    summary: "From the Shortcut to your first approved note.",
    steps: [{ id: "s1", title: "Press Approve", body: "x", targets: [], side: "bottom" as const, device: "any" as const }],
    source: "ai" as const,
    createdAt: "2026-12-03T12:00:00.000Z",
    updatedAt: "2026-12-03T12:00:00.000Z",
  };
  const notes: Tutorial = {
    ...base,
    id: "set-up-iphone-notes",
    slug: "iphone-notes",
    title: "Set up iPhone Notes",
    status: "approved",
    approvedAt: "2026-12-03T12:00:00.000Z",
    keywords: ["shortcut", "notes", "approve"],
  };
  const draft: Tutorial = { ...base, id: "d", slug: "jarvis", title: "Jarvis voice", status: "draft", keywords: ["voice"] };

  it("ignores the words everybody uses", () => {
    expect(terms("How do I use the thing?")).toEqual(["thing"]);
  });

  it("scores naming the app highest", () => {
    expect(scoreTutorial(notes, "iphone notes").score).toBeGreaterThanOrEqual(LAUNCH_FLOOR);
    expect(scoreTutorial(notes, "shortcut").score).toBe(3);
  });

  it("launches a real question about an app", () => {
    const hit = pickTutorial([notes, draft], "How do I set up the Shortcut in iPhone Notes?");
    expect(hit?.tutorial.id).toBe("set-up-iphone-notes");
    expect(hit?.hit).toContain("shortcut");
  });

  it("stays quiet when nothing really matches, so Jarvis answers in words", () => {
    expect(pickTutorial([notes, draft], "what is the weather")).toBeNull();
    expect(pickTutorial([notes, draft], "notes")).toBeNull();
  });

  it("never offers a draft, however well it matches", () => {
    expect(matchTutorials([draft], "jarvis voice")).toEqual([]);
    expect(pickTutorial([draft], "jarvis voice jarvis voice")).toBeNull();
  });

  it("builds a link that opens the app with the tour running", () => {
    expect(tourUrl(notes)).toBe("/apps/iphone-notes?tutorial=set-up-iphone-notes");
    expect(tourUrl(notes, "/apps/jarvis?tab=x")).toBe("/apps/jarvis?tab=x&tutorial=set-up-iphone-notes");
  });
});
