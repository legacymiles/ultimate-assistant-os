import { describe, expect, it } from "vitest";

import { newPersona } from "./logic";
import type { PersonaAsset } from "./types";
import { cloneBrief, CLONE_FLOOR_SECONDS, cloneReadiness } from "./voiceClone";

const note = (over: Partial<PersonaAsset> = {}): PersonaAsset => ({
  id: "v1",
  kind: "voice",
  role: "character",
  use: "reference",
  storageKey: "uid/p1/v1.m4a",
  name: "note.m4a",
  mime: "audio/mp4",
  bytes: 100,
  meta: {},
  addedAt: "2026-12-17T00:00:00.000Z",
  ...over,
});

describe("cloneReadiness", () => {
  it("asks for a note when there are none", () => {
    const r = cloneReadiness([]);
    expect(r.state).toBe("none");
    expect(r.reading).toMatch(/Record or upload/);
  });

  it("will not clone a note nobody allowed", () => {
    // A voice is a person: "reference" means listen to it, not copy it.
    const r = cloneReadiness([note({ use: "reference", meta: { seconds: 300 } })]);
    expect(r.state).toBe("not-allowed");
    expect(r.reading).toMatch(/may be cloned/);
    expect(r.sources).toEqual([]);
  });

  it("is ready once a note is marked clonable and long enough", () => {
    const r = cloneReadiness([note({ use: "clone-source", meta: { seconds: 180 } })]);
    expect(r.state).toBe("ready");
    expect(r.seconds).toBe(180);
    expect(r.reading).toMatch(/Ready to make/);
  });

  it("says plainly when there is not enough to clone from", () => {
    const r = cloneReadiness([note({ use: "clone-source", meta: { seconds: 9 } })]);
    expect(r.state).toBe("too-little");
    expect(r.reading).toContain(String(CLONE_FLOOR_SECONDS));
  });

  it("does not refuse a note whose length was never measured", () => {
    // Refusing on a missing number would block a note that is two minutes long.
    expect(cloneReadiness([note({ use: "clone-source", meta: {} })]).state).toBe("ready");
  });

  it("adds the notes up", () => {
    const r = cloneReadiness([
      note({ id: "a", use: "clone-source", meta: { seconds: 20 } }),
      note({ id: "b", use: "clone-source", storageKey: "uid/p1/b.m4a", meta: { seconds: 25 } }),
    ]);
    expect(r.seconds).toBe(45);
    expect(r.state).toBe("ready");
    expect(r.reading).toMatch(/closer/);
  });

  it("knows the voice has already been made", () => {
    const r = cloneReadiness([note({ use: "clone", name: "Barry's voice" })]);
    expect(r.state).toBe("made");
    expect(r.reading).toContain("Barry's voice");
  });

  it("knows the PC has been asked", () => {
    expect(cloneReadiness([note({ use: "clone-source" })], true).state).toBe("asked");
  });

  it("treats a record with no file as no note at all", () => {
    // Not "not allowed" — there is nothing there to allow.
    expect(cloneReadiness([note({ use: "clone-source", storageKey: "" })]).state).toBe("none");
  });
});

describe("cloneBrief", () => {
  const persona = { ...newPersona({ name: "Barry" }) };

  it("spells out every key, because the PC cannot guess", () => {
    const r = cloneReadiness([
      note({ use: "clone-source", storageKey: "uid/p1/one.m4a", meta: { seconds: 60 } }),
      note({ id: "b", use: "clone-source", storageKey: "uid/p1/two.m4a", meta: { seconds: 80 } }),
    ]);
    const brief = cloneBrief(persona, r);
    expect(brief).toContain("uid/p1/one.m4a");
    expect(brief).toContain("uid/p1/two.m4a");
    expect(brief).toContain("Barry");
  });

  it("says local and free, and names no paid service", () => {
    const brief = cloneBrief(persona, cloneReadiness([note({ use: "clone-source" })]));
    expect(brief).toMatch(/LOCALLY and free/);
    expect(brief).toMatch(/Never ElevenLabs/);
  });

  it("says where to save it, so the voice comes back to this channel", () => {
    const brief = cloneBrief(persona, cloneReadiness([note({ use: "clone-source" })]));
    expect(brief).toContain('use "clone"');
    expect(brief).toContain("meta.builtFrom");
  });

  it("tells the PC to stop rather than ship a near-miss", () => {
    const brief = cloneBrief(persona, cloneReadiness([note({ use: "clone-source" })]));
    expect(brief).toMatch(/SAY SO and stop/);
  });
});
