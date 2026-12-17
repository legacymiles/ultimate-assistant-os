import { describe, expect, it } from "vitest";

import { assetsByRole, describeLook, describeVoice, pickSamples, profileScore, voiceCard } from "./profile";
import { assetToRow, rowToAsset, rowToSample, sampleToRow } from "./rows";
import { DEFAULT_LEARN } from "./types";
import type { Persona, PersonaAsset, WritingSample } from "./types";

function persona(over: Partial<Persona> = {}): Persona {
  return {
    id: "p1",
    name: "Barry",
    nickname: "Trolling agent",
    username: "barrytalks",
    avatar: null,
    aboutMe: "",
    aboutMeVersion: 1,
    aboutMeHistory: [],
    lessonLog: [],
    learn: DEFAULT_LEARN,
    overview: "",
    niche: "",
    contentTypes: [],
    audience: "",
    tone: "",
    goals: "",
    avoid: "",
    hue: 200,
    accounts: [],
    posts: [],
    brain: null,
    ideaDays: [],
    chat: [],
    drafts: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  };
}

function sample(over: Partial<WritingSample> = {}): WritingSample {
  return {
    id: "s1",
    text: "they said it couldn't be done so i did it twice",
    label: "on",
    source: "pasted",
    addedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  };
}

function asset(over: Partial<PersonaAsset> = {}): PersonaAsset {
  return {
    id: "a1",
    kind: "image",
    role: "style",
    use: "reference",
    storageKey: "k",
    name: "look.jpg",
    mime: "image/jpeg",
    bytes: 100,
    meta: {},
    addedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  };
}

describe("pickSamples — what a prompt actually gets", () => {
  it("takes the newest first, because that is what the voice is now", () => {
    const got = pickSamples([
      sample({ id: "old", addedAt: "2026-01-01T00:00:00.000Z" }),
      sample({ id: "new", addedAt: "2026-12-10T00:00:00.000Z" }),
    ]);
    expect(got[0].id).toBe("new");
  });

  it("puts one proven performer behind the newest, not three recent ones", () => {
    const got = pickSamples([
      sample({ id: "new", addedAt: "2026-12-10T00:00:00.000Z" }),
      sample({ id: "second", addedAt: "2026-12-09T00:00:00.000Z" }),
      sample({ id: "winner", addedAt: "2026-02-01T00:00:00.000Z", score: 99 }),
    ]);
    expect(got.map((s) => s.id)).toEqual(["new", "winner", "second"]);
  });

  it("never repeats one sample that is both newest and best", () => {
    const got = pickSamples([sample({ id: "both", score: 99 }), sample({ id: "other", addedAt: "2020-01-01T00:00:00.000Z" })]);
    expect(got.filter((s) => s.id === "both")).toHaveLength(1);
  });

  it("leaves off-brand samples out unless asked", () => {
    const list = [sample({ id: "bad", label: "off" }), sample({ id: "good" })];
    expect(pickSamples(list).map((s) => s.id)).toEqual(["good"]);
    expect(pickSamples(list, { includeOff: true }).map((s) => s.id)).toContain("bad");
  });

  it("ignores a sample that is only whitespace", () => {
    expect(pickSamples([sample({ id: "blank", text: "   " })])).toEqual([]);
  });

  it("returns nothing when asked for nothing", () => {
    expect(pickSamples([sample()], { limit: 0 })).toEqual([]);
  });
});

describe("voiceCard — the block in front of every generation", () => {
  it("leads with who it is and ends with what it must never do", () => {
    const card = voiceCard({
      persona: persona({ overview: "Reacts to bad takes.", avoid: "politics, anyone under 18" }),
    });
    expect(card.split("\n")[0]).toBe("PERSONA: Barry (@barrytalks) — Trolling agent");
    expect(card.trimEnd().endsWith("NEVER: politics, anyone under 18")).toBe(true);
  });

  it("omits a field rather than writing it as empty", () => {
    const card = voiceCard({ persona: persona() });
    expect(card).not.toContain("AUDIENCE");
    expect(card).not.toContain("undefined");
    expect(card).not.toContain("(not set)");
  });

  it("quotes real samples and labels the off-brand ones as wrong", () => {
    const card = voiceCard({
      persona: persona(),
      samples: [sample({ id: "a", text: "first bar" }), sample({ id: "b", label: "off", text: "Greetings, valued followers!" })],
    });
    expect(card).toContain('1. "first bar"');
    expect(card).toContain("NEVER SOUNDS LIKE");
    expect(card).toContain("Greetings, valued followers!");
  });

  it("never paraphrases the character document — it is not in the card at all", () => {
    const aboutMe = "A LONG CHARACTER DOCUMENT that the caller injects verbatim";
    expect(voiceCard({ persona: persona({ aboutMe }) })).not.toContain("LONG CHARACTER DOCUMENT");
  });

  it("stays under the ceiling however long the fields are", () => {
    const long = "x".repeat(5000);
    const card = voiceCard({
      persona: persona({ overview: long, audience: long, tone: long, avoid: long, niche: long }),
      samples: [sample({ text: long }), sample({ id: "s2", text: long })],
    });
    expect(card.length).toBeLessThanOrEqual(2600);
  });

  it("cuts a sample at a word, never mid-word", () => {
    const card = voiceCard({ persona: persona(), samples: [sample({ text: "word ".repeat(200) })] });
    expect(card).not.toMatch(/wo…/);
  });

  it("says what is on file for look and voice", () => {
    const card = voiceCard({
      persona: persona(),
      assets: [asset(), asset({ id: "a2", kind: "video", role: "footage" }), asset({ id: "a3", kind: "voice", use: "clone-source" })],
    });
    expect(card).toContain("LOOKS LIKE: 1 picture and 1 clip (footage, style)");
    expect(card).toContain("VOICE ON FILE: 1 voice note");
  });
});

describe("describeLook / describeVoice", () => {
  it("say nothing when there is nothing, rather than 'none'", () => {
    expect(describeLook([])).toBe("");
    expect(describeVoice([])).toBe("");
  });

  it("count a cloned voice apart from the notes it was made from", () => {
    expect(describeVoice([asset({ kind: "voice", use: "clone-source" }), asset({ id: "c", kind: "voice", use: "clone" })])).toBe(
      "1 voice note, 1 cloned voice",
    );
  });

  it("leaves 'ask' out of the roles, because it means nobody chose one", () => {
    expect(describeLook([asset({ role: "ask" })])).toBe("1 picture");
  });
});

describe("profileScore", () => {
  it("is zero-ish on a brand-new persona and every gap says why it matters", () => {
    const score = profileScore(persona({ name: "" }));
    expect(score.done).toBe(0);
    expect(score.percent).toBe(0);
    expect(score.missing.every((g) => g.why.length > 10)).toBe(true);
    expect(score.missing.some((g) => /required/i.test(g.why))).toBe(false);
  });

  it("counts a pasted sample and a look-book picture, not just the text fields", () => {
    const p = persona({ overview: "o", audience: "a", tone: "t", avoid: "v", avatar: "/x.png" });
    const withoutProof = profileScore(p);
    const withProof = profileScore(p, [sample()], [asset()]);
    expect(withProof.done).toBe(withoutProof.done + 2);
    expect(withProof.percent).toBe(100);
  });

  it("accepts the character document in place of a tone line", () => {
    expect(profileScore(persona({ aboutMe: "talks in short bars" })).missing.some((g) => g.block === "voice" && g.label.includes("talks"))).toBe(
      false,
    );
  });

  it("does not count an off-brand sample as proof of the voice", () => {
    const score = profileScore(persona(), [sample({ label: "off" })]);
    expect(score.missing.some((g) => g.label === "Paste one thing it has written")).toBe(true);
  });
});

describe("assetsByRole", () => {
  it("groups only the visual assets, newest first inside each role", () => {
    const got = assetsByRole([
      asset({ id: "old", role: "character", addedAt: "2026-01-01T00:00:00.000Z" }),
      asset({ id: "new", role: "character", addedAt: "2026-12-01T00:00:00.000Z" }),
      asset({ id: "voice", kind: "voice", role: "character" }),
    ]);
    expect(got).toHaveLength(1);
    expect(got[0].items.map((a) => a.id)).toEqual(["new", "old"]);
  });
});

describe("sample and asset rows round trip", () => {
  it("returns a sample unchanged", () => {
    const s = sample({ postId: "post9", score: 0.42 });
    expect(rowToSample(sampleToRow("u1", "p1", s))).toEqual(s);
  });

  it("returns an asset unchanged, transcript and meta included", () => {
    const a = asset({ kind: "voice", use: "clone-source", transcript: "hey it's barry", meta: { seconds: 12 } });
    expect(rowToAsset(assetToRow("u1", "p1", a))).toEqual(a);
  });

  it("falls back to the column default instead of failing the whole batch", () => {
    const row = sampleToRow("u1", "p1", sample({ label: "sideways" as WritingSample["label"] }));
    expect(row.label).toBe("on");
    const arow = assetToRow("u1", "p1", asset({ role: "mascot" as PersonaAsset["role"], kind: "hologram" as PersonaAsset["kind"] }));
    expect(arow.role).toBe("ask");
    expect(arow.kind).toBe("image");
  });

  it("never writes a negative or fractional byte count", () => {
    expect(assetToRow("u1", "p1", asset({ bytes: -5 })).bytes).toBe(0);
    expect(assetToRow("u1", "p1", asset({ bytes: 10.7 })).bytes).toBe(10);
  });

  it("turns an empty post id into null, so the column stays honest", () => {
    expect(sampleToRow("u1", "p1", sample({ postId: "" })).post_id).toBe(null);
  });
});
