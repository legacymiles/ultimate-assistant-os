import { describe, expect, it } from "vitest";
import { technique } from "../fx/catalog";
import { RENDERING_STYLES, COMPOSITIONS } from "../taxonomy";
import { CANDIDATE_PRESETS } from "./candidates";
import { BUILT_IN_PRESETS } from "./library";
import {
  allPresets,
  approve,
  disable,
  editPreset,
  emptyPresetState,
  fileCandidate,
  publishedPresets,
  recommend,
  rollback,
  setStatus,
} from "./registry";
import type { DirectorPreset } from "./types";

const idsIn = (p: DirectorPreset): string[] => [
  ...p.transitions.palette.map((w) => w.id),
  ...p.transitions.sectionChange.map((w) => w.id),
  ...p.vfx.accents.map((w) => w.id),
  ...p.vfx.treatments.map((w) => w.id),
  ...p.overlays.map((o) => o.id),
  ...p.grade.stack.map((g) => g.id),
  ...Object.values(p.grade.shifts).flatMap((s) => (s ?? []).map((g) => g.id)),
  ...p.camera.post.map((w) => w.id),
  ...p.camera.shoot,
];

describe("the built-in library", () => {
  it("names only real techniques, styles and compositions", () => {
    for (const p of [...BUILT_IN_PRESETS, ...CANDIDATE_PRESETS]) {
      for (const id of idsIn(p)) expect(technique(id), `${p.id}: ${id}`).toBeTruthy();
      for (const id of p.camera.post) expect(technique(id.id)?.realisation, `${p.id}: ${id.id}`).toBe("post");
      for (const id of p.camera.shoot) expect(technique(id)?.realisation, `${p.id}: ${id}`).toBe("shoot");
      for (const s of p.visual.renderingStyles) expect(RENDERING_STYLES.some((r) => r.id === s), `${p.id}: ${s}`).toBe(true);
      for (const c of Object.keys(p.composition.mix)) expect(COMPOSITIONS.some((x) => x.id === c), `${p.id}: ${c}`).toBe(true);
      for (const t of p.transitions.palette) expect(technique(t.id)?.category).toBe("transition");
      for (const g of p.grade.stack) expect(technique(g.id)?.category).toBe("grade");
    }
  });

  it("is the 30 VFX editing styles plus the director styles, all distinct and approved", () => {
    expect(BUILT_IN_PRESETS.length).toBeGreaterThanOrEqual(55);
    expect(new Set(BUILT_IN_PRESETS.map((p) => p.id)).size).toBe(BUILT_IN_PRESETS.length);
    expect(new Set(BUILT_IN_PRESETS.map((p) => p.name)).size).toBe(BUILT_IN_PRESETS.length);
    for (const p of BUILT_IN_PRESETS) expect(p.status).toBe("approved");
  });

  it("cites principles, never copies", () => {
    for (const p of BUILT_IN_PRESETS) {
      expect(p.references.length).toBeGreaterThan(0);
      for (const r of p.references) expect(r.principle.length).toBeGreaterThan(30);
    }
  });

  it("research candidates can never ship approved", () => {
    for (const p of CANDIDATE_PRESETS) expect(["researching", "in-development", "testing", "awaiting-approval"]).toContain(p.status);
  });
});

const candidate = (over: Partial<DirectorPreset> = {}): DirectorPreset => ({ ...BUILT_IN_PRESETS[2], id: "new-idea", name: "New Idea", status: "approved", ...over });

describe("the approval lifecycle", () => {
  it("files research candidates as awaiting approval, even if they claim otherwise", () => {
    const s = fileCandidate(emptyPresetState(), candidate());
    const p = allPresets(s).find((x) => x.id === "new-idea")!;
    expect(p.status).toBe("awaiting-approval");
    expect(publishedPresets(s).some((x) => x.id === "new-idea")).toBe(false);
  });

  it("only the owner approves", () => {
    const s = fileCandidate(emptyPresetState(), candidate());
    expect(() => setStatus(s, "new-idea", "approved", "research")).toThrow();
    const ok = approve(s, "new-idea");
    expect(publishedPresets(ok).some((x) => x.id === "new-idea")).toBe(true);
  });

  it("research cannot edit a production preset", () => {
    expect(() => editPreset(emptyPresetState(), "velvet-suspension", { tagline: "x" }, "research", "tweak")).toThrow();
  });

  it("disables, and rolls back to an earlier version", () => {
    let s = editPreset(emptyPresetState(), "velvet-suspension", { tagline: "Edited" }, "owner", "new tagline");
    expect(allPresets(s).find((p) => p.id === "velvet-suspension")!.version).toBe(2);
    s = rollback(s, "velvet-suspension", 1);
    const back = allPresets(s).find((p) => p.id === "velvet-suspension")!;
    expect(back.tagline).toBe(BUILT_IN_PRESETS.find((p) => p.id === "velvet-suspension")!.tagline);
    expect(back.version).toBe(3);
    expect(back.history.map((h) => h.what)).toEqual(["new tagline", "rolled back to v1"]);
    s = disable(s, "velvet-suspension");
    expect(publishedPresets(s).some((p) => p.id === "velvet-suspension")).toBe(false);
  });

  it("recommends by genre without hiding anything", () => {
    const list = recommend(BUILT_IN_PRESETS, "country");
    expect(list[0].id).toBe("golden-hour-road");
    expect(list).toHaveLength(BUILT_IN_PRESETS.length);
  });
});
