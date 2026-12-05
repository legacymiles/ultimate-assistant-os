import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "./presets/library";
import { mixId } from "./create/mix";
import {
  cutHoldSec,
  cutName,
  cutPlain,
  cutPreset,
  cutRate,
  isLookId,
  lookName,
  lookPlain,
  lookPrompt,
  mergedSetup,
  setupFor,
  setupOverrides,
  setupSummary,
  withRail,
  type FilmSetup,
} from "./filmSetup";

const PRESETS = BUILT_IN_PRESETS;
const A = PRESETS[0];
const B = PRESETS[1];

describe("inheritance", () => {
  it("takes the reel's answer when the block has none", () => {
    expect(mergedSetup({ look: "anime", cut: A.id }, {})).toEqual({ look: "anime", cut: A.id });
  });

  it("lets a block override one rail without losing the other", () => {
    const got = mergedSetup({ look: "anime", cut: A.id }, { look: "claymation" });
    expect(got.look).toBe("claymation");
    expect(got.cut).toBe(A.id);
  });

  it("stays empty when neither says anything", () => {
    expect(mergedSetup({}, {})).toEqual({ look: undefined, cut: undefined });
  });

  it("reads a reel and a block through setupFor", () => {
    const reel = { look: "photoreal" as const, cut: A.id };
    const block = { look: undefined, cut: B.id };
    expect(setupFor(reel, block)).toEqual({ look: "photoreal", cut: B.id });
  });
});

describe("the override badge", () => {
  it("counts nothing when the block inherits everything", () => {
    expect(setupOverrides({})).toBe(0);
  });

  it("counts each rail the block answers for itself", () => {
    expect(setupOverrides({ look: "anime" })).toBe(1);
    expect(setupOverrides({ look: "anime", cut: A.id })).toBe(2);
  });
});

describe("clearing a rail", () => {
  it("removes the key rather than blanking it, so a round-trip still inherits", () => {
    const setup: FilmSetup = { look: "anime", cut: A.id };
    const cleared = withRail(setup, "look", null);
    expect("look" in cleared).toBe(false);
    expect(JSON.parse(JSON.stringify(cleared))).toEqual({ cut: A.id });
    expect(setupOverrides(cleared)).toBe(1);
  });

  it("sets a rail without touching the other", () => {
    const got = withRail({ cut: A.id }, "look", "pixel-art");
    expect(got).toEqual({ cut: A.id, look: "pixel-art" });
  });
});

describe("looks", () => {
  it("recognises every real look id and nothing else", () => {
    expect(isLookId("anime")).toBe(true);
    expect(isLookId("larger-than-life")).toBe(false);
    expect(isLookId("")).toBe(false);
  });

  it("names a look and describes it without generator vocabulary", () => {
    expect(lookName("claymation")).toBe("Claymation");
    expect(lookPlain("claymation")).toMatch(/plasticine/i);
  });

  it("hands the model a prompt sentence, and nothing when unset", () => {
    expect(lookPrompt("anime")).toMatch(/cel shading/i);
    expect(lookPrompt(undefined)).toBeNull();
    expect(lookName(undefined)).toBeNull();
  });
});

describe("cuts", () => {
  it("resolves a plain preset id", () => {
    expect(cutPreset(A.id, PRESETS)?.id).toBe(A.id);
    expect(cutName(A.id, PRESETS)).toBe(A.name);
  });

  it("resolves a mix id to a blended preset named after both", () => {
    const id = mixId(A.id, B.id, 0.5);
    const name = cutName(id, PRESETS);
    expect(name).toContain(A.name);
    expect(name).toContain(B.name);
  });

  it("returns nothing for an unset or unknown cut rather than inventing one", () => {
    expect(cutPreset(undefined, PRESETS)).toBeNull();
    expect(cutPreset("no-such-preset", PRESETS)).toBeNull();
    expect(cutName("no-such-preset", PRESETS)).toBeNull();
    expect(cutRate(undefined, PRESETS, 120)).toBe(0);
  });

  it("describes the pace in seconds measured against the song's tempo", () => {
    const slow = cutPlain(A.id, PRESETS, 70);
    const fast = cutPlain(A.id, PRESETS, 160);
    expect(slow).toBeTruthy();
    expect(fast).toBeTruthy();
    // Same style, different song: the sentence has to change, or it is copy.
    expect(slow).not.toBe(fast);
  });

  it("cuts more per minute at a faster tempo", () => {
    expect(cutRate(A.id, PRESETS, 160)).toBeGreaterThan(cutRate(A.id, PRESETS, 70));
  });

  it("turns a rate into the length one shot wants to hold", () => {
    const hold = cutHoldSec(A.id, PRESETS, 120);
    expect(hold).not.toBeNull();
    expect(hold!).toBeGreaterThan(0);
    expect(hold!).toBeCloseTo(60 / cutRate(A.id, PRESETS, 120), 1);
  });

  it("hands back no length at all when there is no cut, rather than a made-up one", () => {
    expect(cutHoldSec(undefined, PRESETS, 120)).toBeNull();
  });

  it("gives every built-in preset a usable hold length", () => {
    for (const p of PRESETS) {
      const hold = cutHoldSec(p.id, PRESETS, 120);
      expect(hold, p.id).not.toBeNull();
      expect(hold!, p.id).toBeGreaterThan(0.4);
      expect(hold!, p.id).toBeLessThan(60);
    }
  });
});

describe("the summary both panels show", () => {
  it("names both rails when they are set", () => {
    const s = setupSummary({ look: "anime", cut: A.id }, PRESETS, 120);
    expect(s.look).toBe("Anime");
    expect(s.cut).toBe(A.name);
  });

  it("says the director's choice for an unset rail — never two names for one state", () => {
    const s = setupSummary({}, PRESETS, 120);
    expect(s.look).toBe("Director's choice");
    expect(s.cut).toBe("Director's choice");
  });
});
