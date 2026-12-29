import { describe, expect, it } from "vitest";
import { EDM, POP } from "../direction/director.test.helpers";
import { planFootage } from "../create/footage";
import { BUILT_IN_PRESETS } from "../presets/library";
import { applyCritique, check, illustrations, makePlan, repeats } from "./critic";
import { onlyFilmed, sceneAt, toldWithClips, trueToClips, wantedFrom } from "./footage";
import { genreOf } from "./genre";
import { cleanMaterial, outlineMaterial, songFacts, treatmentPrompt, type BriefInput } from "./material";
import { isIllustration, sameness } from "./memory";
import { layStory } from "./scenes";
import { cleanWatch } from "./watch";
import { storyOf } from "./story";
import type { Material, VisualPlan } from "./types";

const DOG = "A woman loses her old dog to cancer. We see their whole life together, from puppy to the last walk.";
const POLICE = "A police officer slowly becomes corrupt and has to face what he did.";
const RISE = "A hip-hop artist goes from sleeping on a couch to selling out a hometown show.";

const ask = (brief: string, song = POP, extra: Partial<BriefInput> = {}): BriefInput => ({ title: "Test", brief, facts: songFacts(song.map), lines: song.lines.length ? song.lines : null, genre: genreOf(brief, song.map), artist: false, ...extra });
const planOf = (brief: string, song = POP, extra: Partial<Parameters<typeof makePlan>[0]> = {}): VisualPlan =>
  makePlan({ map: song.map, lines: song.lines.length ? song.lines : null, material: outlineMaterial(ask(brief, song)), brief, ...extra });

describe("the visual plan", () => {
  it.each([DOG, POLICE, RISE, "", "just vibes in the city at night"])("covers the whole song with no gap: %s", (brief) => {
    for (const song of [POP, EDM]) {
      const p = planOf(brief, song);
      expect(p.scenes[0].startSec).toBe(0);
      p.scenes.forEach((s, i) => i && expect(s.startSec).toBeCloseTo(p.scenes[i - 1].startSec + p.scenes[i - 1].durSec, 2));
      const end = p.scenes[p.scenes.length - 1];
      expect(end.startSec + end.durSec).toBeCloseTo(song.map.durationSec, 1);
      for (const s of p.scenes) expect([s.visual, s.purpose, s.why, s.sync, s.camera].every(Boolean), JSON.stringify(s)).toBe(true);
    }
  });

  it("follows the brief, even where the lyrics never mention it", () => {
    const words = (p: VisualPlan) => p.scenes.map((s) => s.visual).join(" ").toLowerCase();
    expect(words(planOf(DOG))).toContain("dog");
    expect(words(planOf(POLICE))).toMatch(/officer|badge|police/);
    // Same song, three briefs, three different videos.
    const seen = [DOG, POLICE, RISE].map((b) => new Set(planOf(b).scenes.map((s) => s.visual)));
    expect([...seen[0]].filter((v) => seen[1].has(v) || seen[2].has(v))).toEqual([]);
  });

  it("tells the story once, in order, and ends it", () => {
    const p = planOf(DOG);
    const story = p.scenes.filter((s) => s.from.list === "story").map((s) => s.from.index);
    expect(story).toEqual([...story].sort((a, b) => a - b));
    expect(new Set(story).size).toBeGreaterThanOrEqual(4);
    const last = p.scenes[p.scenes.length - 1];
    expect(p.material.story[last.from.index].act).toBe("resolution");
  });

  it("uses all three kinds of footage, and lets the song decide how much of each", () => {
    const pop = planOf(DOG);
    expect(Object.values(pop.balance).every((x) => x > 0)).toBe(true);
    expect(pop.balance.performance + pop.balance.storyline + pop.balance.broll).toBe(100);
    // Nobody sings in this one, so nobody performs.
    expect(planOf(DOG, EDM).balance.performance).toBe(0);
    // The person can lean it; it is still the song's plan, not a quota.
    expect(planOf(DOG, POP, { lean: { broll: 1 } }).balance.broll).toBeGreaterThan(planOf(DOG, POP, { lean: { broll: -1 } }).balance.broll);
  });

  it("keeps the artist off screen when asked to", () => {
    expect(planOf(`${DOG} No performance shots.`).balance.performance).toBe(0);
  });

  it("puts the artist on the hook, and only where there is something to sing", () => {
    const p = planOf(RISE);
    const perf = p.scenes.filter((s) => s.type === "performance");
    expect(perf.some((s) => s.section === "chorus")).toBe(true);
    for (const s of perf) expect(s.lyric).not.toBe("");
  });

  it("never pastes a lyric into what is filmed", () => {
    for (const b of [DOG, POLICE, RISE, ""]) for (const s of planOf(b).scenes) for (const l of POP.lines) expect(s.visual.toLowerCase()).not.toContain(l.text.toLowerCase());
  });

  it("is the same plan twice, and a different one on another take", () => {
    const ids = (p: VisualPlan) => p.scenes.map((s) => `${s.type}:${s.visual}`).join("|");
    expect(ids(planOf(DOG))).toBe(ids(planOf(DOG)));
    expect(ids(planOf(DOG, POP, { variation: 1 }))).not.toBe(ids(planOf(DOG)));
  });

  it("passes its own twelve questions", () => {
    for (const b of [DOG, POLICE, RISE]) {
      const failed = planOf(b).review.checks.filter((c) => !c.pass).map((c) => c.id);
      // The built-in outline never read the words, and says so. Nothing else may fail.
      expect(failed.filter((x) => x !== "meaning"), b).toEqual([]);
    }
  });
});

describe("the critic", () => {
  const plan = planOf(DOG);
  const q = { map: POP.map, lines: POP.lines, material: plan.material, brief: DOG };

  it("sees a repeat, an acted-out line and a missing ending", () => {
    const b = plan.scenes.findIndex((s) => s.type === "broll" && !s.surprise);
    const c = plan.scenes.findIndex((s, i) => i > b && s.type === "broll" && !s.surprise && s.relation !== "calls-back" && s.from.list === "broll");
    const twice = plan.scenes.map((s, i) => (i === c ? { ...s, visual: plan.scenes[b].visual, relation: "cuts-away" as const } : s));
    expect(repeats(twice, DOG)).toEqual([[b, c]]);
    const acted = plan.scenes.map((s, i) => (i === b ? { ...s, lyric: "counting money in my car", visual: "hands counting cash in a parked car" } : s));
    expect(illustrations(acted, DOG, plan.material)).toContain(b);
    const cut = plan.scenes.slice(0, b + 1);
    expect(check(cut, q).find((x) => x.id === "ending")?.pass).toBe(false);
  });

  it("takes a second opinion's picture, and ignores nonsense", () => {
    const r = applyCritique(plan.material, { verdict: "Too safe.", changes: [{ list: "broll", index: 0, visual: "a red leash hanging on a hook, swinging though nobody touched it", why: "absence" }, { list: "broll", index: 99, visual: "something long enough to count" }, { list: "x" }] })!;
    expect(r.material.broll[0].visual).toContain("red leash");
    expect(r.changes).toHaveLength(1);
    expect(applyCritique(plan.material, "no")).toBeNull();
  });
});

describe("memory", () => {
  it("knows two sentences can be one picture", () => {
    expect(sameness("a man counting money at a table", "close-up on hands counting cash at the table")).toBeGreaterThanOrEqual(0.5);
    expect(sameness("a red leash on a hook", "snow falling on an empty car park")).toBe(0);
  });
  it("lets the brief's own things be shown", () => {
    expect(isIllustration("she walks the dog home", "me and my dog", DOG)).toBe(false);
    expect(isIllustration("a man counts cash in his car", "counting money in the whip", DOG)).toBe(true);
  });
});

describe("the story laid on scenes", () => {
  const beat = (act: "setup" | "development" | "turn" | "resolution", event: string) => ({ act, event, purpose: "", emotion: "", characters: [], location: "", camera: "", meaning: "literal" as const });
  const story = [beat("setup", "a"), beat("development", "b"), beat("development", "c"), beat("turn", "d"), beat("resolution", "e")];
  it("drops the middle first and keeps the ends", () => {
    const laid = layStory(story, [0.1, 0.6, 0.9].map((mid) => ({ mid })), 0.65).map((x) => story[x.beat].event);
    expect(laid).toEqual(["a", "d", "e"]);
  });
  it("lets events run on when there is room", () => {
    const laid = layStory(story, Array.from({ length: 9 }, (_, i) => ({ mid: i / 8 })), 0.65);
    expect(laid[0].beat).toBe(0);
    expect(laid[8].beat).toBe(4);
    expect(new Set(laid.map((x) => x.beat)).size).toBe(5);
  });
});

describe("asking and reading the answer", () => {
  const clips = [{ id: "c1", name: "a.mp4", durationSec: 6, about: "a woman in a red coat walks an old dog" }, { id: "c2", name: "b.mp4", durationSec: 5, about: "an empty kitchen at dawn" }];
  it("puts the brief first and never mentions a coverage quota", () => {
    const p = treatmentPrompt(ask(DOG));
    expect(p.indexOf(DOG)).toBeLessThan(p.indexOf("LYRICS"));
    expect(p).not.toMatch(/\b(25|50|75) ?%/);
    expect(treatmentPrompt(ask(DOG, POP, { clips }))).toContain("clip 2 (5 s): an empty kitchen at dawn");
  });
  it("cleans an answer and refuses an empty one", () => {
    const q = ask(DOG, POP, { clips });
    expect(cleanMaterial({}, q, 100)).toBeNull();
    const m = cleanMaterial({ concept: "x", story: [{ act: "setup", event: "she walks the dog", clip: "clip 1", at_sec: 0 }, { act: "turn", event: "the vet calls", at_sec: 60 }], broll: [{ visual: "the kitchen", purpose: "home", clip: "clip 2" }, { visual: "no reason" }, { visual: "rain", purpose: "mood" }] }, q, 100) as Material;
    expect(m.story[0].clip).toBe("c1");
    expect(m.broll).toHaveLength(2);
    const told = onlyFilmed(m);
    expect(told.material.story).toHaveLength(1);
    expect(told.missing).toEqual(["the vet calls", "rain"]);
  });
  it("never lets a scene say what its picture does not show", () => {
    const base = outlineMaterial(ask(DOG));
    const clips = [{ id: "car", about: "a man and a woman in a black car with red lights and smoke" }, { id: "stage", about: "a woman alone on a stage under a spotlight" }];
    const beat = (event: string, clip: string) => ({ ...base.story[0], title: "Named", event, clip });
    const m = trueToClips({ ...base, broll: [], performance: [], story: [beat("She stands alone on the stage under a red spotlight", "car"), beat("They eat burgers at the diner", "car"), beat("Smoke rolls off the black car", "car")] }, clips);
    expect(m.story.map((b) => b.clip)).toEqual(["stage", "car", "car"]);
    expect(m.story[1].event).toBe(clips[0].about);
    expect(m.story[1].title).toBeUndefined();
    expect(m.story[2].title).toBe("Named");
  });
  it("tells the story with every clip they gave when the writer asked for things nobody filmed", () => {
    const base = outlineMaterial(ask(DOG));
    const clips = ["a couple laughs in the back seat of a car", "a couple dances in a club under falling money", "a couple walks out of a cinema", "a black car slides away in smoke"].map((about, i) => ({ id: `c${i}`, about }));
    const beat = (event: string, clip?: string) => ({ ...base.story[0], title: undefined, event, clip });
    const { material, missing } = onlyFilmed({ ...base, broll: [], performance: [], story: [beat("She hugs her knees", undefined), beat("A couple laughs in the car", "c0"), beat("a couple laughs in the car", "c0"), beat("Rain on a rooftop", undefined)] }, clips);
    expect(missing).toHaveLength(2);
    expect(new Set([...material.story, ...material.broll].map((b) => b.clip))).toEqual(new Set(["c0", "c1", "c2", "c3"]));
    expect(material.story.filter((b) => b.clip === "c0")).toHaveLength(1);
    const names = storyOf({ plan: makePlan({ map: POP.map, lines: POP.lines, material, brief: DOG }), map: POP.map }).chapters.map((c) => c.title);
    // Eight parts out of four clips: it comes back to each of them, and never sits on one.
    const root = names.map((n) => n.replace(/, .*$/, ""));
    expect(new Set(root).size, names.join(" | ")).toBeGreaterThanOrEqual(4);
    expect(root.filter((n, i) => i > 0 && n === root[i - 1]).length, names.join(" | ")).toBeLessThanOrEqual(1);
    expect(names.join(" ")).not.toMatch(/\d:\d\d/);
  });
  it("tells the story with their clips when no AI could write one, in the order their words name them", () => {
    const brief = "A couple in love, from the club to a quiet kitchen";
    const clips = ["a couple cooks in a small kitchen", "a couple laughs in a car", "a couple dances in a club", "a singer at a microphone"].map((about, i) => ({ id: `c${i}`, about, performs: i === 3 }));
    const material = toldWithClips(outlineMaterial(ask(brief)), brief, clips);
    expect(material.story.findIndex((b) => b.clip === "c2")).toBeLessThan(material.story.findIndex((b) => b.clip === "c0"));
    const plan = makePlan({ map: POP.map, lines: POP.lines, material, brief });
    expect(plan.scenes.every((s) => clips.some((c) => c.id === s.clip))).toBe(true);
    expect(JSON.stringify(plan.scenes)).not.toMatch(/seafront|cafe/i);
    // Clips of the same two people, described alike: each is still its own picture, seen once before any is seen twice.
    const who = "the man (bald, goatee, white tank top) and the woman (curly brown hair, pink floral dress)";
    const six = ["with arms in the air in a club", "in a black car, smoke pouring off the tyres", "walk out of a cinema at sunset", "in the back seat of a car with money", "in a leather back seat at night", "cook side by side in a small kitchen"].map((t, i) => ({ id: `k${i}`, about: `${who} ${t}`, performs: false }));
    for (const song of [POP, EDM]) {
      const p = makePlan({ map: song.map, lines: null, material: toldWithClips(outlineMaterial(ask(brief, song)), brief, six), brief });
      expect(new Set(p.scenes.map((s) => s.clip)).size).toBe(6);
      expect(p.scenes[p.scenes.length - 1].clip).toBe("k5");
      const names = storyOf({ plan: p, map: song.map }).chapters.map((c) => c.clip);
      expect(names.some((c, i) => i > 0 && c === names[i - 1]), names.join()).toBe(false);
      // The clip that sings keeps to the hooks, and does not lead every other scene as well.
      const sung = toldWithClips(outlineMaterial(ask(brief, song)), brief, six.map((c, i) => ({ ...c, performs: i === 0 })));
      expect(sung.story.map((b) => b.clip)).not.toContain("k0");
      const lead = storyOf({ plan: makePlan({ map: song.map, lines: song.lines.length ? song.lines : null, material: sung, brief }), map: song.map }).chapters.map((c) => c.clip);
      expect(lead.some((c, i) => i > 0 && c === lead[i - 1]), lead.join()).toBe(false);
    }
  });
  it("matches clip notes back to the right clips", () => {
    expect(cleanWatch({ clips: [{ n: 2, about: "a boat on a lake", setting: "outdoors" }, { n: 9, about: "nothing here at all" }, { n: 1, about: "sharks around a woman", setting: "the sea" }] }, ["a", "b"])).toEqual([
      { id: "b", about: "a boat on a lake", setting: "outdoors", performs: false, busy: false, feeling: "" },
      { id: "a", about: "sharks around a woman", setting: "unknown", performs: false, busy: false, feeling: "" },
    ]);
  });
});

describe("told with the person's own clips", () => {
  it("shows the named clip in its scene and saves the ending for the end", () => {
    const base = outlineMaterial(ask(DOG));
    const clips = Array.from({ length: 14 }, (_, i) => ({ id: `c${i}`, name: `c${i}`, durationSec: 8, motion: Array.from({ length: 16 }, () => ((i * 7) % 10) / 10) }));
    const material: Material = { ...base, performance: [], moments: [], story: base.story.slice(0, 6).map((b, i) => ({ ...b, act: (["setup", "development", "development", "development", "turn", "resolution"] as const)[i], clip: `c${i}` })), broll: base.broll.slice(0, 6).map((b, i) => ({ ...b, clip: `c${i + 6}` })) };
    const plan = makePlan({ map: POP.map, lines: POP.lines, material, brief: DOG });
    const cut = planFootage(POP.map, BUILT_IN_PRESETS[0], clips, 0, { wanted: wantedFrom(plan, clips), ends: plan.scenes.map((s) => s.startSec + s.durSec) });
    const at = (i: number) => cut.sources.find((s) => s.slot === i)!.clipId;
    const named = cut.slots.filter((s) => sceneAt(plan, s.startSec)?.clip);
    const hits = named.filter((s) => at(s.index) === sceneAt(plan, s.startSec)!.clip);
    expect(hits.length / named.length).toBeGreaterThan(0.5);
    const firstEnd = cut.slots.find((s) => at(s.index) === "c5")!;
    expect(firstEnd.startSec).toBeGreaterThan(POP.map.durationSec * 0.6);
  });
});
