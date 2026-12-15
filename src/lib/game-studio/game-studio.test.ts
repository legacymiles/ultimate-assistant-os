import { describe, expect, it } from "vitest";
import { chooseEngine, type EngineNeeds } from "./engine";
import { rigCoverage, roleForClip, summarize, upsertAsset } from "./assets";
import { computeGates } from "./gates";
import { intake, matchProject, newProject, nextStep, recordQa, recordRun, setSection, stageOf } from "./project";
import type { GameProject, PlaytestRun, QaReport } from "./types";

const NOW = "2026-12-10T12:00:00.000Z";

const base: EngineNeeds = {
  browser: true,
  dimension: "3d",
  skeletal: true,
  characters: 8,
  photoreal: false,
  metahuman: false,
  physics: "character",
  splats: false,
  multiplayer: true,
  nativeStores: false,
  xr: false,
  shaderArt: false,
};

describe("engine selection", () => {
  it("defaults a browser 3D game with rigged characters to Babylon.js", () => {
    const c = chooseEngine(base);
    expect(c.engine).toBe("babylon");
    expect(c.why.join(" ")).toMatch(/browser/i);
  });
  it("sends photoreal or MetaHuman work to Unreal and names Pixel Streaming for the browser", () => {
    const c = chooseEngine({ ...base, photoreal: true });
    expect(c.engine).toBe("unreal");
    expect(c.why.join(" ")).toMatch(/Pixel Streaming/);
    expect(chooseEngine({ ...base, metahuman: true }).engine).toBe("unreal");
  });
  it("sends native store or XR builds to Unity", () => {
    expect(chooseEngine({ ...base, nativeStores: true }).engine).toBe("unity");
  });
  it("keeps three.js for shader art with no characters", () => {
    expect(chooseEngine({ ...base, skeletal: false, multiplayer: false, shaderArt: true }).engine).toBe("three");
  });
  it("never picks three.js just because a game used it before, once it needs rigs", () => {
    expect(chooseEngine({ ...base, existing: "three" }).engine).toBe("babylon");
  });
});

describe("intake: one project per game", () => {
  it("creates a project the first time and resumes it after", () => {
    const a = intake([], { text: "make a game called God's Army for Willie", from: "jarvis", now: NOW });
    expect(a.created).toBe(true);
    expect(a.project.id).toBe("gods-army");
    const b = intake([a.project], { text: "make the gods army characters cooler", from: "claude-code", now: NOW });
    expect(b.created).toBe(false);
    expect(b.project.id).toBe("gods-army");
    expect(b.project.requests).toHaveLength(2);
  });
  it("resumes by id even when the words do not match", () => {
    const p = newProject({ title: "Slippery Escape", origin: "seed", now: NOW });
    expect(matchProject([p], "fix the ice physics", "slippery-escape")?.id).toBe("slippery-escape");
  });
  it("does not merge two different games that share a word", () => {
    const p = newProject({ title: "Item Storm Arena", origin: "seed", now: NOW });
    const r = intake([p], { text: "a racing game in the arena of a stadium", title: "Stadium Racer", from: "jarvis", now: NOW });
    expect(r.created).toBe(true);
  });
  it("never reuses an id", () => {
    const p = newProject({ title: "Racer", origin: "seed", now: NOW });
    const r = intake([p], { text: "x", title: "Racer!", id: "nope", from: "jarvis", now: NOW });
    // Same title words → resumes rather than duplicating.
    expect(r.created).toBe(false);
  });
});

function withCharacter(): GameProject {
  let p = newProject({ title: "Test", origin: "seed", now: NOW });
  p = setSection(p, "visual", { ...p.blueprint.visual, characters: [{ id: "wolf", name: "Wolf", brief: "", silhouette: "", face: "", wardrobe: "", palette: [], model: "m-wolf", accessories: [], variants: [] }] }, "test", NOW);
  p = setSection(p, "animation", { rigs: [], transitions: [], advanced: [], moves: [
    { role: "run", for: ["*"], how: "", required: true, source: "model" },
    { role: "jump", for: ["*"], how: "", required: true, source: "mixamo" },
  ] }, "test", NOW);
  return p;
}

describe("asset manifest", () => {
  it("catches a Mixamo clip assigned to a quadruped rig", () => {
    let p = withCharacter();
    let m = upsertAsset(p.blueprint.assets, { id: "m-wolf", kind: "character", name: "Wolf", required: true, status: "sourced", skeleton: "quaternius-quadruped", clips: [{ clip: "Gallop", role: "run", verified: false }], usedIn: ["wolf"], source: { kind: "quaternius", license: "CC0" } });
    m = upsertAsset(m, { id: "a-jump", kind: "animation", name: "Mixamo Jump", required: false, status: "sourced", skeleton: "mixamo", clips: [{ clip: "Jump", role: "jump", verified: false }], usedIn: [], source: { kind: "mixamo", license: "Adobe Mixamo terms" } });
    p = setSection(p, "assets", m, "test", NOW);
    const probs = rigCoverage(p.blueprint);
    expect(probs).toHaveLength(1);
    expect(probs[0].move).toBe("jump");
    expect(probs[0].problem).toMatch(/mixamo skeleton, not quaternius-quadruped/);
  });
  it("unions usedIn instead of replacing it", () => {
    let m = upsertAsset({ entries: [] }, { id: "shelf", kind: "prop", name: "Shelf", required: true, status: "sourced", usedIn: ["megamart"] });
    m = upsertAsset(m, { id: "shelf", kind: "prop", name: "Shelf", required: true, status: "sourced", usedIn: ["office"] });
    expect(m.entries[0].usedIn).toEqual(["megamart", "office"]);
  });
  it("flags a sourced asset with no licence", () => {
    const m = upsertAsset({ entries: [] }, { id: "x", kind: "prop", name: "X", required: true, status: "sourced", usedIn: [], source: { kind: "other", url: "https://example.com/x.glb" } });
    expect(summarize(m).unlicensed).toHaveLength(1);
  });
  it("maps messy clip names to move roles", () => {
    expect(roleForClip("AnimalArmature|Gallop")).toBe("run");
    expect(roleForClip("Death")).toBe("death");
    expect(roleForClip("HitReact")).toBe("hit");
    expect(roleForClip("Idle_2")).toBe("idle");
    expect(roleForClip("Attack_Headbutt")).toBe("attack");
    expect(roleForClip("Jump_Start")).toBe("jump");
  });
});

describe("gates only pass on evidence", () => {
  it("reports not-run, never pass, with no evidence", () => {
    const g = computeGates(newProject({ title: "Empty", origin: "seed", now: NOW }));
    for (const x of g) expect(x.status).not.toBe("pass");
    expect(g.find((x) => x.id === "playable")?.status).toBe("not-run");
    expect(g.find((x) => x.id === "visual")?.status).toBe("not-run");
  });
  it("fails the playable gate on console errors and low fps", () => {
    let p = newProject({ title: "Run", origin: "seed", now: NOW });
    const run: PlaytestRun = { id: "r1", at: NOW, url: "/x", build: "b", launched: true, seconds: 30, fps: { avg: 20, p5: 12, min: 8 }, consoleErrors: ["TypeError: x"], checks: [], captures: [{ kind: "image", path: "a.png", label: "a" }] };
    p = recordRun(p, run);
    const g = computeGates(p).find((x) => x.id === "playable")!;
    expect(g.status).toBe("fail");
    expect(g.reasons.join(" ")).toMatch(/console error/);
    expect(g.reasons.join(" ")).toMatch(/20 fps/);
  });
  it("turns major QA problems into open issues that block the visual gate", () => {
    let p = newProject({ title: "QA", origin: "seed", now: NOW });
    p = recordRun(p, { id: "r1", at: NOW, url: "/x", build: "b", launched: true, seconds: 30, fps: { avg: 60, p5: 55, min: 50 }, consoleErrors: [], checks: [], captures: [{ kind: "image", path: "a.png", label: "a" }] });
    const qa: QaReport = { id: "q1", at: NOW, runId: "r1", judge: "claude-code", looked: ["a.png"], scores: [{ axis: "characters", score: 8, evidence: "rigged models" }], problems: [{ axis: "camera", severity: "major", what: "Camera clips into shelves", fix: "pull in on collision" }] };
    p = recordQa(p, qa);
    expect(p.issues).toHaveLength(1);
    const v = computeGates(p).find((x) => x.id === "visual")!;
    expect(v.status).toBe("fail");
    expect(v.reasons.join(" ")).toMatch(/Camera clips/);
  });
  it("a QA report of an older run does not pass the visual gate", () => {
    let p = newProject({ title: "Old", origin: "seed", now: NOW });
    const mk = (id: string, at: string): PlaytestRun => ({ id, at, url: "/x", build: "b", launched: true, seconds: 30, fps: { avg: 60, p5: 55, min: 50 }, consoleErrors: [], checks: [], captures: [{ kind: "image", path: "a.png", label: "a" }] });
    p = recordRun(p, mk("r1", "2026-12-10T10:00:00Z"));
    p = recordQa(p, { id: "q1", at: "2026-12-10T10:05:00Z", runId: "r1", judge: "x", looked: ["a.png"], scores: [], problems: [] });
    p = recordRun(p, mk("r2", "2026-12-10T11:00:00Z"));
    expect(computeGates(p).find((x) => x.id === "visual")!.reasons.join(" ")).toMatch(/older run/);
  });
});

describe("stages and next step", () => {
  it("starts at reference and asks for analysis of an unanalysed video", () => {
    let p = newProject({ title: "S", origin: "seed", now: NOW });
    expect(stageOf(p)).toBe("reference");
    p = { ...p, references: [{ id: "v1", kind: "video", role: "gameplay", title: "Clip 1", url: "https://x", addedAt: NOW }] };
    expect(stageOf(p)).toBe("analysis");
    expect(nextStep(p)).toMatch(/Reverse Engineer Studio/);
  });
  it("setSection changes one section and bumps the version", () => {
    const p = newProject({ title: "S", origin: "seed", now: NOW });
    const q = setSection(p, "design", { ...p.blueprint.design, concept: "x" }, "tester", "2026-12-11T00:00:00Z");
    expect(q.blueprint.version).toBe(2);
    expect(q.blueprint.visual).toBe(p.blueprint.visual);
    expect(q.blueprint.sections.design.by).toBe("tester");
    expect(q.blueprint.sections.visual.by).toBe("seed");
  });
});
