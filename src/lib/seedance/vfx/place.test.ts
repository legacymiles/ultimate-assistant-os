import { describe, expect, it } from "vitest";
import { carries, type ShotLook } from "./look";
import { techniqueById, TECHNIQUES } from "./techniques";

const shot: ShotLook = { person: 0.9, size: "medium", faces: 1, steady: true, dark: true, shine: true, move: 0.4, role: "performance", warm: 0.5 };
const ok = (id: string, setting?: string) => carries(techniqueById(id)!, { ...shot, setting }).ok;

describe("effects belong where the shot is", () => {
  it("lights no fire and drops no rain under water", () => {
    for (const id of ["fireline-orbit", "ember-pass", "spark-shower", "smoke-pass", "weather-rain", "weather-dust"]) {
      expect(ok(id, "underwater"), id).toBe(false);
      expect(ok(id, "outdoors"), id).toBe(true);
    }
    expect(ok("light-shafts", "underwater")).toBe(true);
    expect(ok("fireline-orbit", "vehicle")).toBe(false);
    expect(ok("weather-snow", "indoors")).toBe(false);
  });
  it("puts nothing more into a shot that is already full", () => {
    const busy = (id: string) => carries(techniqueById(id)!, { ...shot, busy: true }).ok;
    for (const id of ["fireline-orbit", "chrome-orbit-rig", "kinetic-graffiti", "floating-objects", "cutout-collage"]) expect(busy(id), id).toBe(false);
    for (const id of ["analog-finish", "lens-sweep", "slow-time"]) expect(busy(id), id).toBe(true);
  });
  it("leaves plenty to do in every place", () => {
    for (const setting of ["underwater", "vehicle", "indoors"]) expect(TECHNIQUES.filter((t) => t.effects.length && ok(t.id, setting)).length).toBeGreaterThan(25);
  });
});
