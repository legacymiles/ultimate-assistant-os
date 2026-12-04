import { describe, expect, it } from "vitest";
import {
  addStep,
  approve,
  appsWithTutorials,
  checkTutorial,
  createTutorial,
  emptyDoc,
  findTutorial,
  freeId,
  moveStep,
  nextStepId,
  normalizeDoc,
  patchStep,
  progressFor,
  publishedFor,
  recordProgress,
  removeTutorial,
  resumeAt,
  saveHealth,
  slugify,
  stepsFor,
  unapprove,
  updateTutorial,
} from "./engine";
import { checkHealth, healthSummary, byTrouble } from "./health";
import { fragileReason, hookIdOf, hookSelector, isFragile, missingNote, resolveStep, stateOf } from "./targets";
import type { StudioDoc, Tutorial, TutorialStep } from "./types";

const NOW = "2026-12-03T12:00:00.000Z";
const LATER = "2026-12-03T13:00:00.000Z";

const step = (over: Partial<TutorialStep> = {}): TutorialStep => ({
  id: "s1",
  title: "Press Add",
  body: "Press Add to put a note in.",
  targets: [hookSelector("add")],
  side: "bottom",
  device: "any",
  ...over,
});

function seeded(): { doc: StudioDoc; id: string } {
  const made = createTutorial(
    emptyDoc(),
    { slug: "iphone-notes", title: "Set up iPhone Notes", steps: [step(), step({ id: "s2", title: "That is it", targets: [] })] },
    NOW,
  );
  return { doc: made.doc, id: made.tutorial.id };
}

describe("ids", () => {
  it("makes a readable id from the title", () => {
    expect(slugify("Set up iPhone Notes!")).toBe("set-up-iphone-notes");
    expect(freeId("Set up iPhone Notes", [])).toBe("set-up-iphone-notes");
  });

  it("never collides with one already taken", () => {
    expect(freeId("Set up", ["set-up"])).toBe("set-up-2");
    expect(freeId("Set up", ["set-up", "set-up-2"])).toBe("set-up-3");
  });

  it("falls back to the slug when the title has no letters", () => {
    expect(freeId("!!!", [], "iphone-notes")).toBe("iphone-notes");
  });

  it("keeps step ids climbing, so progress keeps pointing at the right step", () => {
    expect(nextStepId([])).toBe("s1");
    expect(nextStepId([step({ id: "s1" }), step({ id: "s7" })])).toBe("s8");
  });
});

describe("targets", () => {
  it("prefers a data-tutorial hook and reads its id back", () => {
    expect(hookSelector("send")).toBe('[data-tutorial="send"]');
    expect(hookIdOf('[data-tutorial="send"]')).toBe("send");
    expect(hookIdOf(".send-button")).toBeNull();
  });

  it("calls a hook solid and a generated class shaky", () => {
    expect(isFragile('[data-tutorial="send"]')).toBe(false);
    expect(isFragile("#send")).toBe(false);
    expect(isFragile(".Button_x7f3a9")).toBe(true);
    // Hand-written, stable, and must not be nagged about.
    expect(isFragile(".my_button")).toBe(false);
    expect(isFragile("li:nth-child(3) span")).toBe(true);
    expect(isFragile("button")).toBe(true);
    expect(isFragile("main div section span")).toBe(true);
    expect(fragileReason("button")).toContain("every button");
  });

  it("uses the first target that is actually on the page", () => {
    const s = step({ targets: ['[data-tutorial="gone"]', "#still-here"] });
    const found = resolveStep(s, (sel) => sel === "#still-here");
    expect(found).toEqual({ kind: "found", selector: "#still-here", fragile: false });
  });

  it("skips with a plain-English note when nothing matches", () => {
    const resolution = resolveStep(step({ title: "Press Add Filter" }), () => false);
    expect(resolution.kind).toBe("missing");
    if (resolution.kind === "missing") {
      expect(resolution.note).toContain("Press Add Filter");
      expect(resolution.note).toContain("not on this screen");
      expect(resolution.note).not.toContain("selector");
    }
    expect(stateOf(resolution)).toBe("missing");
  });

  it("uses the step's own note when it has one", () => {
    expect(missingNote(step({ missingNote: "You already did this one." }))).toBe("You already did this one.");
  });

  it("treats an invalid selector as a miss rather than a crash", () => {
    const resolution = resolveStep(step({ targets: ["((("] }), () => {
      throw new Error("not a selector");
    });
    expect(resolution.kind).toBe("missing");
  });

  it("knows a step with no target is about the screen, or is a picture", () => {
    expect(resolveStep(step({ targets: [] }), () => false)).toEqual({ kind: "screen" });
    expect(resolveStep(step({ targets: [], image: "/a.png" }), () => false)).toEqual({ kind: "picture" });
  });
});

describe("creating and editing", () => {
  it("starts every tutorial as a draft", () => {
    const { doc, id } = seeded();
    expect(findTutorial(doc, id)?.status).toBe("draft");
    expect(publishedFor(doc, "iphone-notes")).toEqual([]);
  });

  it("adds, patches, moves and keeps step ids stable", () => {
    const { doc, id } = seeded();
    const three = addStep(doc, id, LATER, { title: "Open Shortcuts" });
    expect(findTutorial(three, id)?.steps.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    const moved = moveStep(three, id, "s3", -1, LATER);
    expect(findTutorial(moved, id)?.steps.map((s) => s.id)).toEqual(["s1", "s3", "s2"]);
    const patched = patchStep(moved, id, "s3", { title: "Open the Shortcuts app" }, LATER);
    expect(findTutorial(patched, id)?.steps.find((s) => s.id === "s3")?.title).toBe("Open the Shortcuts app");
  });

  it("refuses to move a step off either end", () => {
    const { doc, id } = seeded();
    expect(findTutorial(moveStep(doc, id, "s1", -1, LATER), id)?.steps.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(findTutorial(moveStep(doc, id, "s2", 1, LATER), id)?.steps.map((s) => s.id)).toEqual(["s1", "s2"]);
  });
});

describe("approval is the gate", () => {
  it("only publishes what a person approved", () => {
    const { doc, id } = seeded();
    const { doc: live } = approve(doc, id, LATER);
    expect(findTutorial(live, id)?.status).toBe("approved");
    expect(findTutorial(live, id)?.approvedAt).toBe(LATER);
    expect(publishedFor(live, "iphone-notes").map((t) => t.id)).toEqual([id]);
    expect(appsWithTutorials(live)).toEqual(["iphone-notes"]);
  });

  it("will not approve a tutorial with no steps", () => {
    const made = createTutorial(emptyDoc(), { slug: "jarvis", title: "Empty" }, NOW);
    const { doc, error } = approve(made.doc, made.tutorial.id, LATER);
    expect(error).toBe("It has no steps yet.");
    expect(findTutorial(doc, made.tutorial.id)?.status).toBe("draft");
  });

  it("will not approve a step that does not say what to do", () => {
    const made = createTutorial(emptyDoc(), { slug: "jarvis", title: "Thin", steps: [step({ body: "" })] }, NOW);
    const { error } = approve(made.doc, made.tutorial.id, LATER);
    expect(error).toContain("does not say what to do");
  });

  it("puts an approved tutorial back to draft the moment it is edited", () => {
    const { doc, id } = seeded();
    const { doc: live } = approve(doc, id, LATER);
    const edited = updateTutorial(live, id, { title: "Set up iPhone Notes on a phone" }, LATER);
    expect(findTutorial(edited, id)?.status).toBe("draft");
    expect(findTutorial(edited, id)?.approvedAt).toBeUndefined();
    expect(publishedFor(edited, "iphone-notes")).toEqual([]);
  });

  it("un-approves on request and keeps the words", () => {
    const { doc, id } = seeded();
    const { doc: live } = approve(doc, id, LATER);
    const pulled = unapprove(live, id, LATER);
    expect(findTutorial(pulled, id)?.status).toBe("draft");
    expect(findTutorial(pulled, id)?.steps).toHaveLength(2);
  });

  it("warns without blocking about shaky targets and one-device tutorials", () => {
    const t: Tutorial = {
      id: "x",
      slug: "jarvis",
      title: "Shaky",
      summary: "",
      steps: [step({ targets: [".Button_ab123"], device: "phone" })],
      status: "draft",
      source: "ai",
      createdAt: NOW,
      updatedAt: NOW,
      keywords: [],
    };
    const check = checkTutorial(t);
    expect(check.canApprove).toBe(true);
    expect(check.warnings.join(" ")).toContain("shaky");
    expect(check.warnings.join(" ")).toContain("phone only");
  });
});

describe("devices", () => {
  const t: Tutorial = {
    id: "d",
    slug: "iphone-notes",
    title: "Both screens",
    summary: "",
    steps: [step({ id: "s1", device: "any" }), step({ id: "s2", device: "phone" }), step({ id: "s3", device: "laptop" })],
    status: "approved",
    approvedAt: NOW,
    source: "hand",
    createdAt: NOW,
    updatedAt: NOW,
    keywords: [],
  };

  it("shows a phone the shared steps plus its own", () => {
    expect(stepsFor(t, "phone").map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(stepsFor(t, "laptop").map((s) => s.id)).toEqual(["s1", "s3"]);
    expect(stepsFor(t, "any")).toHaveLength(3);
  });

  it("hides a tutorial with nothing for this device", () => {
    const laptopOnly: Tutorial = { ...t, id: "l", steps: [step({ device: "laptop" })] };
    const doc: StudioDoc = { ...emptyDoc(), tutorials: [laptopOnly] };
    expect(publishedFor(doc, "iphone-notes", "laptop")).toHaveLength(1);
    expect(publishedFor(doc, "iphone-notes", "phone")).toHaveLength(0);
  });
});

describe("progress", () => {
  it("remembers where someone got to, per tutorial", () => {
    const { doc, id } = seeded();
    const moved = recordProgress(doc, { tutorialId: id, stepIndex: 1 }, NOW);
    expect(progressFor(moved, id)?.stepIndex).toBe(1);
    expect(resumeAt(moved, findTutorial(moved, id)!)).toEqual({ index: 1, resuming: true });
  });

  it("never walks the furthest step backwards", () => {
    const { doc, id } = seeded();
    const far = recordProgress(doc, { tutorialId: id, stepIndex: 1 }, NOW);
    const back = recordProgress(far, { tutorialId: id, stepIndex: 0 }, LATER);
    expect(progressFor(back, id)?.stepIndex).toBe(1);
  });

  it("starts a finished tutorial from the beginning again", () => {
    const { doc, id } = seeded();
    const done = recordProgress(doc, { tutorialId: id, stepIndex: 1, done: true }, NOW);
    expect(progressFor(done, id)?.completedAt).toBe(NOW);
    expect(resumeAt(done, findTutorial(done, id)!)).toEqual({ index: 0, resuming: false });
  });

  it("collects the steps that were skipped, without duplicates", () => {
    const { doc, id } = seeded();
    const once = recordProgress(doc, { tutorialId: id, stepIndex: 1, skipped: "s1" }, NOW);
    const twice = recordProgress(once, { tutorialId: id, stepIndex: 1, skipped: "s1" }, LATER);
    expect(progressFor(twice, id)?.skipped).toEqual(["s1"]);
  });

  it("takes a whole set of skips at once, because the runner sends them together", () => {
    // The runner coalesces its writes — several Nexts can happen inside one
    // round trip — so it sends every skip each time rather than one per step.
    const { doc, id } = seeded();
    const many = recordProgress(doc, { tutorialId: id, stepIndex: 1, skipped: ["s1", "s2", "s1"] }, NOW);
    expect(progressFor(many, id)?.skipped).toEqual(["s1", "s2"]);
    const more = recordProgress(many, { tutorialId: id, stepIndex: 1, skipped: ["s2"] }, LATER);
    expect(progressFor(more, id)?.skipped).toEqual(["s1", "s2"]);
    expect(progressFor(recordProgress(more, { tutorialId: id, stepIndex: 1 }, LATER), id)?.skipped).toEqual(["s1", "s2"]);
  });

  it("ignores progress for a tutorial that is not there", () => {
    const { doc } = seeded();
    expect(recordProgress(doc, { tutorialId: "ghost", stepIndex: 2 }, NOW).progress).toEqual([]);
  });

  it("drops progress when the tutorial is deleted", () => {
    const { doc, id } = seeded();
    const walked = recordProgress(doc, { tutorialId: id, stepIndex: 1 }, NOW);
    expect(removeTutorial(walked, id).progress).toEqual([]);
  });
});

describe("reading a stored document", () => {
  it("opens an empty or broken one instead of throwing", () => {
    expect(normalizeDoc(null)).toEqual(emptyDoc());
    expect(normalizeDoc("nonsense")).toEqual(emptyDoc());
    expect(normalizeDoc({ tutorials: "no" })).toEqual(emptyDoc());
  });

  it("refuses to treat approved-with-no-approval-time as approved", () => {
    const doc = normalizeDoc({ tutorials: [{ slug: "jarvis", title: "Forged", status: "approved", steps: [step()] }] });
    expect(doc.tutorials[0].status).toBe("draft");
  });

  it("keeps a real approval", () => {
    const doc = normalizeDoc({
      tutorials: [{ id: "a", slug: "jarvis", title: "Real", status: "approved", approvedAt: NOW, steps: [step()] }],
    });
    expect(doc.tutorials[0].status).toBe("approved");
  });

  it("throws away progress and health for tutorials that no longer exist", () => {
    const doc = normalizeDoc({
      tutorials: [{ id: "a", slug: "jarvis", title: "Real", steps: [step()] }],
      progress: [{ tutorialId: "a", stepIndex: 1 }, { tutorialId: "ghost", stepIndex: 1 }],
      health: [{ tutorialId: "ghost", steps: [] }],
    });
    expect(doc.progress.map((p) => p.tutorialId)).toEqual(["a"]);
    expect(doc.health).toEqual([]);
  });

  it("drops a step with no words at all and keeps the rest", () => {
    const doc = normalizeDoc({ tutorials: [{ id: "a", slug: "jarvis", title: "Mixed", steps: [{}, step()] }] });
    expect(doc.tutorials[0].steps).toHaveLength(1);
  });
});

describe("health check", () => {
  const t: Tutorial = {
    id: "h",
    slug: "iphone-notes",
    title: "Health",
    summary: "",
    steps: [
      step({ id: "s1", targets: [hookSelector("add")] }),
      step({ id: "s2", title: "Press Add Filter", targets: [hookSelector("filter")] }),
      step({ id: "s3", title: "Sort it", targets: [".Panel_9ab12"] }),
      step({ id: "s4", title: "That is it", targets: [] }),
    ],
    status: "approved",
    approvedAt: NOW,
    source: "ai",
    createdAt: NOW,
    updatedAt: NOW,
    keywords: [],
  };

  const report = checkHealth(t, "/apps/iphone-notes", (sel) => sel !== hookSelector("filter"), NOW);

  it("names the steps that would point at nothing", () => {
    expect(report.dead).toBe(1);
    expect(report.steps.find((s) => s.stepId === "s2")?.state).toBe("missing");
    expect(report.steps.find((s) => s.stepId === "s2")?.note).toContain("/apps/iphone-notes");
  });

  it("separates shaky from dead, and leaves screen steps alone", () => {
    expect(report.shaky).toBe(1);
    expect(report.steps.find((s) => s.stepId === "s3")?.state).toBe("fragile");
    expect(report.steps.find((s) => s.stepId === "s4")?.state).toBe("screen");
    expect(report.steps.find((s) => s.stepId === "s1")?.state).toBe("ok");
  });

  it("says it in one sentence", () => {
    expect(healthSummary(report)).toBe("1 step would point at nothing and 1 is shaky, out of 4.");
    expect(healthSummary({ ...report, dead: 0, shaky: 0 })).toBe("All 4 steps land on something real.");
  });

  it("keeps one report per tutorial, worst first", () => {
    const { doc, id } = seeded();
    const saved = saveHealth(saveHealth(doc, { ...report, tutorialId: id }), { ...report, tutorialId: id, dead: 0 });
    expect(saved.health).toHaveLength(1);
    expect(saved.health[0].dead).toBe(0);
    expect(byTrouble([{ ...report, tutorialId: "a", dead: 0 }, { ...report, tutorialId: "b", dead: 3 }])[0].tutorialId).toBe("b");
  });
});
