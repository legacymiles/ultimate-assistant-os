import { describe, expect, it } from "vitest";
import {
  addAttempt,
  budgetLeft,
  cleanScores,
  emptyFolder,
  folderTree,
  lintSkill,
  nextAttemptNumber,
  overallScore,
  productionContext,
  replaceCast,
  setRefRole,
  skillDiff,
  skillText,
  stageFor,
  unclearRefs,
  updateAttempt,
} from "./director";
import { CATEGORIES, galleryFor, RUBRIC_IDS, STARTER_WORKFLOWS, starterById } from "./workflows";
import type { Attempt, Production } from "./types";

const attempt = (n: number, over: Partial<Attempt> = {}): Attempt => ({ n, at: "2026-12-14T00:00:00Z", skillVersion: 1, concept: "c", prompts: ["p"], clips: [], posters: [], status: "rendering", scores: [], problems: [], ...over });

describe("the starter workflows", () => {
  it("has the 22 the brief asked for, in four categories", () => {
    expect(STARTER_WORKFLOWS).toHaveLength(22);
    const by = (c: string) => STARTER_WORKFLOWS.filter((w) => w.category === c).length;
    expect([by("film"), by("music"), by("style"), by("commercial")]).toEqual([7, 5, 5, 5]);
    expect(CATEGORIES.map((c) => c.id)).toContain("custom");
  });

  it("every skill passes its own checks and is its own specialist", () => {
    for (const w of STARTER_WORKFLOWS) expect(lintSkill(w.skill), w.id).toEqual({ ok: true, problems: [] });
    const prompts = new Set(STARTER_WORKFLOWS.map((w) => w.skill.systemPrompt));
    expect(prompts.size).toBe(22);
    const templates = new Set(STARTER_WORKFLOWS.map((w) => w.skill.h3.template));
    expect(templates.size).toBe(22);
  });

  it("ids are unique and every card has a picture and an intake", () => {
    expect(new Set(STARTER_WORKFLOWS.map((w) => w.id)).size).toBe(22);
    for (const w of STARTER_WORKFLOWS) {
      expect(w.image).toMatch(/^\/(studio|video-director)\/cards\/[a-z0-9-]+\.webp$/);
      expect(w.intake.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("the music video has the three modes from OpenArt's intake", () => {
    expect(starterById("music-video")?.modes?.map((m) => m.id)).toEqual(["narrative", "lyric", "visualizer"]);
  });

  it("a gallery leads with the workflow's own picture", () => {
    const w = starterById("horror-story")!;
    expect(galleryFor(w)[0]).toBe(w.image);
    expect(galleryFor(w).length).toBeGreaterThan(1);
  });
});

describe("scoring", () => {
  const skill = starterById("micro-drama")!.skill;

  it("weights the categories the workflow cares about", () => {
    const flat = RUBRIC_IDS.map((id) => ({ id, score: 6, note: "" }));
    expect(overallScore(flat, skill)).toBe(6);
    const goodFace = flat.map((s) => (s.id === "character" ? { ...s, score: 10 } : s));
    const goodEnv = flat.map((s) => (s.id === "environment" ? { ...s, score: 10 } : s));
    expect(overallScore(goodFace, skill)!).toBeGreaterThan(overallScore(goodEnv, skill)!);
  });

  it("never scores nothing as a number", () => {
    expect(overallScore([], skill)).toBeNull();
  });

  it("drops anything the judge didn't really give", () => {
    expect(cleanScores([{ id: "visual", score: 8, note: "sharp" }, { id: "visual", score: 2 }, { id: "made-up", score: 9 }, { id: "motion", score: 14 }, { id: "continuity", score: "x" }])).toEqual([{ id: "visual", score: 8, note: "sharp" }]);
    expect(cleanScores({ motion: { score: 6.25, note: "ok" } })).toEqual([{ id: "motion", score: 6.3, note: "ok" }]);
    expect(cleanScores(null)).toEqual([]);
  });
});

describe("the lab folder", () => {
  it("numbers attempts once and refuses to overwrite one", () => {
    let f = emptyFolder("micro-drama", 3);
    f = addAttempt(f, attempt(nextAttemptNumber(f)));
    expect(nextAttemptNumber(f)).toBe(2);
    expect(() => addAttempt(f, attempt(1))).toThrow(/never overwritten/);
  });

  it("counts budget when a shot is sent, and a finished attempt is frozen", () => {
    let f = addAttempt(emptyFolder("x", 3), attempt(1, { prompts: ["a", "b"] }));
    expect(budgetLeft(f)).toBe(1);
    f = updateAttempt(f, 1, { status: "failed", failure: "bridge off" });
    expect(f.budget.used).toBe(2);
    expect(() => updateAttempt(f, 1, { status: "scored", overall: 9 })).toThrow(/kept as it was/);
  });

  it("validates only on a real scored attempt at the pass mark", () => {
    let f = addAttempt(emptyFolder("x"), attempt(1));
    expect(f.status).toBe("testing");
    f = updateAttempt(f, 1, { status: "scored", overall: 6.4 });
    expect(f.status).toBe("below-bar");
    f = addAttempt(f, attempt(2, { skillVersion: 2 }));
    f = updateAttempt(f, 2, { status: "scored", overall: 7.3 });
    expect(f).toMatchObject({ status: "validated", best: 2, finalVersion: 2 });
    f = addAttempt(f, attempt(3));
    f = updateAttempt(f, 3, { status: "failed", failure: "judge unreachable", overall: 9.9 });
    expect(f.best).toBe(2);
  });

  it("draws the Reverse Engineer tree", () => {
    const w = starterById("micro-drama")!;
    let f = addAttempt(emptyFolder(w.id), attempt(1));
    f = updateAttempt(f, 1, { status: "scored", overall: 7.1 });
    const t = folderTree(w, f);
    expect(t.path).toBe("Video Director Chat/Micro Drama");
    expect(t.children!.map((c) => c.name)).toEqual(["Original References", "Skill Versions", "Test Attempts", "Best Results", "Quality Reports", "Final System Prompt"]);
    expect(t.children![2].children![0]).toMatchObject({ name: "Attempt 001", score: 7.1 });
  });
});

describe("skills", () => {
  it("lint names what is missing", () => {
    const s = { ...starterById("ugc-ad")!.skill, method: ["one"], testConcept: "" };
    const r = lintSkill(s);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/method/);
    expect(r.problems.join(" ")).toMatch(/test concept/);
  });

  it("diffs versions line by line", () => {
    const a = starterById("ugc-ad")!.skill;
    const b = { ...a, h3: { ...a.h3, avoid: [...a.h3.avoid, "Mirrors — the creator appears twice"] } };
    expect(skillDiff(a, b)).toEqual({ added: ["Avoid: Mirrors — the creator appears twice"], removed: [] });
  });

  it("the director reads the specialist, mode included", () => {
    const w = starterById("music-video")!;
    const t = skillText(w, w.skill, "lyric");
    expect(t).toContain("Lyrics video");
    expect(t).toContain("SCORECARD");
    expect(t).toContain(w.skill.h3.template);
  });
});

const prod = (): Production => ({
  id: "prod-abc123",
  title: "Coffee notes",
  workflowId: "micro-drama",
  stage: "storyboard",
  createdAt: "",
  updatedAt: "",
  intake: { story: "A barista finds notes in cups" },
  cast: [{ token: "maya", name: "Maya", role: "barista", images: ["a.jpg"], source: "library" }],
  refs: [
    { id: "r1", name: "cafe.jpg", kind: "image", role: "ask" },
    { id: "r2", name: "maya2.jpg", kind: "image", role: "character", castToken: "maya" },
  ],
  scenes: [{ id: "s1", title: "Morning", place: "café", durationSec: 10, shots: [{ id: "a", label: "1.1", framing: "close-up", move: "push in", action: "Maya lifts the lid", durationSec: 5, prompt: "Maya in a green apron lifts the lid", cast: ["maya"], status: "done", score: 8 }] }],
  turns: [],
  notes: "",
});

describe("productions", () => {
  it("replacing a person updates the cast, shots, prompts and refs, and flags rendered shots", () => {
    const p = replaceCast(prod(), "maya", { name: "Zara", role: "", images: ["z.jpg"], source: "upload" });
    expect(p.cast[0]).toMatchObject({ token: "zara", name: "Zara", role: "barista", replaced: "Maya" });
    const shot = p.scenes[0].shots[0];
    expect(shot.cast).toEqual(["zara"]);
    expect(shot.prompt).toBe("Zara in a green apron lifts the lid");
    expect(shot.status).toBe("fix");
    expect(p.refs[1].castToken).toBe("zara");
  });

  it("a new upload is never assumed to be a character", () => {
    expect(unclearRefs(prod()).map((r) => r.id)).toEqual(["r1"]);
    const p = setRefRole(prod(), "r1", "location");
    expect(unclearRefs(p)).toEqual([]);
    expect(productionContext(prod(), starterById("micro-drama")!)).toContain("ROLE UNKNOWN");
  });

  it("the stage follows the board", () => {
    const p = prod();
    expect(stageFor(p)).toBe("final");
    expect(stageFor({ ...p, scenes: [] })).toBe("cast");
    expect(stageFor({ ...p, scenes: [], cast: [] })).toBe("concept");
    expect(stageFor({ ...p, scenes: [{ ...p.scenes[0], shots: [{ ...p.scenes[0].shots[0], status: "planned" }] }] })).toBe("storyboard");
  });
});
