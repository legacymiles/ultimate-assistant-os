import { describe, expect, it } from "vitest";
import { canMake, castSays, castState, isCast, MAX_CAST, nameFromFile, overRenderLimit, readCast, roleName, routeWorkflow, seedFromSentence, seedIsEmpty, swapIntent, type CastSlot } from "./intent";

const PERSONAS = [
  { id: "p1", name: "Brandy", username: "brandyonline", avatar: "data:image/png;base64,AAA" },
  { id: "p2", name: "Kiara", username: "kiara.moves", avatar: null },
  { id: "p3", name: "Deen", username: "deen.after.dark", avatar: null },
];

describe("routeWorkflow — called by name", () => {
  it("takes the full name over a one-word nickname", () => {
    const r = routeWorkflow("open the custom video swap app");
    expect(r.id).toBe("custom-video-swap");
    expect(r.how).toBe("named");
    expect(r.confidence).toBe(1);
  });

  it("knows gflow", () => {
    expect(routeWorkflow("draw me a poster with gflow").id).toBe("gflow");
  });

  it("knows nano banana as gflow", () => {
    expect(routeWorkflow("use nano banana for this one").id).toBe("gflow");
  });

  it("a one-word nickname is weaker evidence than a full name", () => {
    expect(routeWorkflow("use the swap").confidence).toBeLessThan(1);
    expect(routeWorkflow("use custom video swap").confidence).toBe(1);
  });

  it("does not match a name hidden inside another word", () => {
    // "gflowers" must not read as "gflow"
    expect(routeWorkflow("a photo of gflowers in a vase").id).not.toBe("gflow");
  });

  it("the longest matching name wins", () => {
    expect(routeWorkflow("music video studio please").id).toBe("seedance-studio");
  });
});

describe("routeWorkflow — worked out from the sentence", () => {
  it("reads the owner's own sentence as a swap", () => {
    const r = routeWorkflow("use Brandy my persona and use this video and make a video of her as the lady in this video dancing");
    expect(r.id).toBe("custom-video-swap");
    expect(r.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it("a background change on a clip is this workflow too", () => {
    expect(routeWorkflow("change the background of this clip to a rooftop").id).toBe("custom-video-swap");
  });

  it("does not grab an unrelated sentence", () => {
    const r = routeWorkflow("what did I spend on groceries last month");
    expect(r.id).toBe("");
    expect(r.how).toBe("none");
  });

  it("scores a sentence with no video lower than one with a video", () => {
    expect(swapIntent("replace her with Brandy").score).toBeLessThan(
      swapIntent("replace her with Brandy in this video").score,
    );
  });
});

describe("readCast", () => {
  it('reads "<new> as the <old>"', () => {
    const { pairs } = readCast("make a video of Brandy as the lady in this video dancing");
    expect(pairs[0]).toEqual({ was: "the lady dancing", becomes: "Brandy" });
  });

  it('reads "replace <old> with <new>"', () => {
    const { pairs } = readCast("replace the man at the bar with Deen");
    expect(pairs[0].was).toBe("the man at the bar");
    expect(pairs[0].becomes).toBe("Deen");
  });

  it("reads two pairs out of one sentence", () => {
    const { pairs } = readCast("swap the woman in red with Kiara and replace the man at the bar with Deen");
    expect(pairs).toHaveLength(2);
    expect(pairs.map((p) => p.becomes)).toEqual(["Kiara", "Deen"]);
  });

  it("never returns more pairs than the sheet can hold", () => {
    const { pairs } = readCast(
      "replace a with Brandy and replace b with Kiara and replace c with Deen and replace d with Marisol and replace e with Nova",
    );
    expect(pairs.length).toBeLessThanOrEqual(MAX_CAST);
  });

  it("spots the personas the owner already has", () => {
    const { personas } = readCast("use Brandy and Kiara", PERSONAS.map((p) => p.name));
    expect(personas).toEqual(["Brandy", "Kiara"]);
  });

  it("picks the world out of the same sentence", () => {
    const { world } = readCast("swap her for Brandy and change the background to a rooftop at golden hour");
    expect(world).toMatch(/rooftop at golden hour/i);
  });
});

describe("roleName — no slot is ever nameless", () => {
  it("uses what the sentence described", () => {
    expect(roleName("the lady dancing", 0)).toBe("Lady dancing");
  });

  it("makes one up when the sentence said nothing", () => {
    expect(roleName("", 0)).toBe("Lead dancer");
    expect(roleName("", 1)).toBe("Second dancer");
  });

  it("always returns something, however far down the list", () => {
    expect(roleName("", 9)).toBeTruthy();
  });
});

describe("seedFromSentence — the owner's sentence, in full", () => {
  const seeded = seedFromSentence({
    text: "use Brandy my persona and use this video and make a video of her as the lady in this video dancing",
    personas: PERSONAS,
  });

  it("opens Custom Video Swap", () => {
    expect(seeded.routed.id).toBe("custom-video-swap");
  });

  it("puts Brandy in a slot already, with her persona attached", () => {
    const brandy = seeded.cast.find((c) => c.asName === "Brandy");
    expect(brandy).toBeDefined();
    expect(brandy?.personaId).toBe("p1");
    expect(brandy?.image).toBe("data:image/png;base64,AAA");
  });

  it("names the person being replaced from the owner's own words", () => {
    expect(seeded.cast[0].name).toBe("Lady dancing");
    expect(seeded.cast[0].nameWasMadeUp).toBe(false);
  });

  it("keeps the owner's sentence verbatim", () => {
    expect(seeded.draft.request).toContain("use Brandy my persona");
  });

  it("never opens with an empty sheet", () => {
    const empty = seedFromSentence({ text: "do the swap thing" });
    expect(empty.cast.length).toBeGreaterThanOrEqual(1);
    expect(empty.cast[0].name).toBeTruthy();
  });

  it("a persona named with no pair still gets a slot", () => {
    const s = seedFromSentence({ text: "use Kiara in this video", personas: PERSONAS });
    expect(s.cast.some((c) => c.asName === "Kiara")).toBe(true);
  });

  it("never seeds more than four", () => {
    const s = seedFromSentence({
      text: "replace a with Brandy and replace b with Kiara and replace c with Deen and replace d with Marisol and replace e with Nova",
      personas: PERSONAS,
    });
    expect(s.cast.length).toBeLessThanOrEqual(MAX_CAST);
  });

  it("carries the world and keeps the aspect the owner asked for", () => {
    const s = seedFromSentence({ text: "swap her for Brandy, background a rooftop at golden hour, 9:16", personas: PERSONAS });
    expect(s.draft.scene.prompt).toMatch(/rooftop/i);
    expect(s.draft.aspect).toBe("9:16");
  });

  it("'keep the original background' is obeyed", () => {
    const s = seedFromSentence({ text: "swap her for Brandy but keep the original background", personas: PERSONAS });
    expect(s.draft.scene.mode).toBe("keep");
  });
});

describe("what the popup may do next", () => {
  const seeded = seedFromSentence({ text: "make a video of Brandy as the lady dancing", personas: PERSONAS });

  it("a pair with a face and a name is cast", () => {
    expect(isCast(seeded.cast[0])).toBe(true);
  });

  it("Make it is live once one pair is complete", () => {
    expect(canMake(seeded.cast, seeded.draft)).toBe(true);
  });

  it("Make it is live for a world change with nobody recast", () => {
    const s = seedFromSentence({ text: "change the background of this clip to a rooftop at golden hour" });
    expect(s.cast.some(isCast)).toBe(false);
    expect(canMake(s.cast, s.draft)).toBe(true);
  });

  it("Make it stays dark with nothing to do", () => {
    const s = seedFromSentence({ text: "open the custom video swap app" });
    expect(canMake(s.cast, s.draft)).toBe(false);
  });

  it("flags a sheet that asks for more faces than one frame edit can mask", () => {
    const s = seedFromSentence({
      text: "replace a with Brandy and replace b with Kiara and replace c with Deen and replace d with Marisol",
      personas: [...PERSONAS, { id: "p4", name: "Marisol", username: "marisol.sol", avatar: null }],
    });
    expect(s.cast.length).toBe(4);
    expect(overRenderLimit(s.cast)).toBe(true);
  });
});

describe("what a chair is still waiting for", () => {
  const slot = (p: Partial<CastSlot>): CastSlot => ({
    id: "p1",
    x: 0.3,
    y: 0.5,
    crop: "",
    image: "",
    note: "",
    name: "Lead dancer",
    asName: "",
    personaId: "",
    nameWasMadeUp: true,
    ...p,
  });

  it("says it wants a NAME when the face is already there", () => {
    // The bug this replaces: a chair with a photo in it still read "waiting
    // for a face", so the one step left was the one step unsaid.
    const s = slot({ image: "data:image/png;base64,xx" });
    expect(castState(s)).toBe("needs-name");
    expect(castSays(s)).toBe("name them and they're cast");
  });

  it("says it wants a face when only the name is there", () => {
    expect(castSays(slot({ asName: "Brandy" }))).toBe("waiting for a face");
  });

  it("is cast only with both halves, and says when it came from a persona", () => {
    expect(castSays(slot({ asName: "Brandy", image: "data:x" }))).toBe("cast");
    expect(castSays(slot({ asName: "Brandy", personaId: "pp1" }))).toBe("cast · your persona");
    expect(castState(slot({}))).toBe("empty");
  });

  it("agrees with isCast, which decides whether Make it turns on", () => {
    for (const s of [slot({}), slot({ image: "x" }), slot({ asName: "B" }), slot({ asName: "B", image: "x" })]) {
      expect(castState(s) === "cast").toBe(isCast(s));
    }
  });

  it("names a dropped photo from its file name", () => {
    expect(nameFromFile("brandy-smile.png")).toBe("Brandy Smile");
    expect(nameFromFile("kiara.jpg")).toBe("Kiara");
    expect(nameFromFile("my_new_character_face.png")).toBe("My New Character");
  });

  it("refuses a camera's own name, so the chair asks instead of lying", () => {
    for (const n of ["IMG_4821.jpg", "DSC00012.JPG", "PXL_20261229_131500.jpg", "screenshot 2026.png", "20261229.png", ".png"]) {
      expect(nameFromFile(n)).toBe("");
    }
  });
});

describe("an opening that carries no job", () => {
  it("is empty when the app was merely opened, so saved work is not wiped", () => {
    // The bug: the app page's seed is a blank draft, and loading it over the
    // hook's saved state lost everything the owner had marked on reload.
    expect(seedIsEmpty(seedFromSentence({ text: "", personas: [] }))).toBe(true);
  });

  it("is NOT empty when a sentence put someone in a chair", () => {
    const seed = seedFromSentence({ text: "make a video of Brandy as the lady dancing", personas: [] });
    expect(seedIsEmpty(seed)).toBe(false);
  });
});
