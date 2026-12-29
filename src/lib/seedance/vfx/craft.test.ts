import { describe, expect, it } from "vitest";
import { CAPABILITY, CRAFT, craftMenu, executionOf, ideaOf, readsOf, type Capability } from "./craft";
import { canRender, renderable, TECHNIQUES, techniqueById } from "./techniques";
import registry from "../../../../tools/studio-bridge/vfx/registry.json";

const has = (id: string, ...c: Capability[]) => c.forEach((x) => expect(readsOf(techniqueById(id)!), `${id} reads ${x}`).toContain(x));

describe("knowing a technique and being able to perform it", () => {
  it("has execution knowledge for every technique, and none for things that do not exist", () => {
    for (const t of TECHNIQUES) {
      const k = CRAFT[t.id] ?? (t.id.startsWith("weather-") ? CRAFT[t.id] : undefined);
      expect(k, `${t.id} has no craft`).toBeTruthy();
      const x = executionOf(t.id)!;
      for (const v of [x.does, x.when, x.footage, x.acts, x.depth, x.time, x.mix, x.method]) expect(v.length, t.id).toBeGreaterThan(5);
    }
    for (const id of Object.keys(CRAFT)) expect(techniqueById(id), id).toBeTruthy();
  });

  it("claims a tracker, depth or light only where the code that draws it uses one", () => {
    for (const e of [...registry.effects, ...registry.transitions]) for (const c of e.uses) expect(CAPABILITY[c as Capability], c).toBeTruthy();
    // The words an editor would hold us to, against what the source really calls.
    has("scene-locked-type", "camera-solve", "scene-lock", "cut-out", "depth-map");
    has("grounded-object", "camera-solve", "floor-plane", "depth-map", "solid-3d", "scene-light");
    has("wall-projection", "planar-track", "cut-out");
    has("hand-light", "joint-track", "surface-light");
    has("body-impact", "cut-out");
    has("object-removal", "point-track", "clean-plate", "inpaint");
    has("relight-sweep", "surface-light");
    has("rack-focus", "depth-map");
    has("dolly-zoom", "depth-map", "cut-out", "clean-plate");
    has("camera-matched-cut", "camera-direction", "second-shot");
    has("jewelry-sparkle", "motion-read");
  });

  it("never says 3D, joint, planar or depth in its own words without the measurement behind them", () => {
    const words: [RegExp, Capability[]][] = [
      [/planar[- ]track/i, ["planar-track"]], [/\bjoint\b/i, ["joint-track"]], [/solved (3D )?scene|3D camera/i, ["camera-solve"]], [/real distance|own depth|with depth map/i, ["depth-map", "particles", "cut-out"]], [/contact shadow/i, ["floor-plane"]],
    ];
    for (const t of renderable()) {
      const said = `${t.what} ${t.how} ${CRAFT[t.id].acts}`;
      for (const [re, caps] of words) if (re.test(said) && !/not one hand or joint/.test(said)) expect(caps.some((c) => readsOf(t).includes(c)), `${t.id} says "${said.match(re)![0]}"`).toBe(true);
    }
  });

  it("offers a planner only what can be rendered", () => {
    const menu = craftMenu();
    for (const id of ["set-extension", "ai-interpolation", "reflection-correction", "subject-isolation"]) expect(menu).not.toContain(`- ${id}:`);
    for (const line of menu.split("\n")) expect(canRender(techniqueById(line.slice(2, line.indexOf(":")))!)).toBe(true);
    expect(ideaOf("shockwave-ring")).toBe(ideaOf("body-impact"));
  });
});
