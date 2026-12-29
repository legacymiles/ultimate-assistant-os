import { describe, expect, it } from "vitest";
import { EDM, POP } from "../direction/director.test.helpers";
import { recut } from "../direction/director";
import type { PacingId } from "../direction/vfxBlocks";
import { planFootage } from "../create/footage";
import { holdScenes } from "../create/yourVideos";
import { builtInById } from "../presets/library";
import { makePlan } from "./critic";
import { genreOf } from "./genre";
import { cleanMaterial, outlineMaterial, songFacts, treatmentPrompt, type BriefInput } from "./material";
import type { Material } from "./types";
import { changeEnd, changedIn, changedLine, chaptersOf, cutPlanOf, endClip, keepUnasked, laidFrom, swapClip, type StoryState, moodPictures, nameThePace, pacingOf, pictureUses, quickChange, shortTitle, storyOf } from "./story";

const BRIEF = "A shy girl sings so quietly that nobody hears her, then she finds out she loves to sing and dance.";
const ask = (brief: string, song = POP): BriefInput => ({ title: "Test", brief, facts: songFacts(song.map), lines: song.lines.length ? song.lines : null, genre: genreOf(brief), artist: false });
const planOf = (brief: string, song = POP) => makePlan({ map: song.map, lines: song.lines.length ? song.lines : null, material: outlineMaterial(ask(brief, song)), brief });

describe("the story card", () => {
  it.each([[POP, BRIEF], [EDM, BRIEF], [POP, ""], [EDM, "a man and his car"]] as const)("tells the whole song in a handful of chapters", (song, brief) => {
    const plan = planOf(brief, song);
    const s = storyOf({ plan, map: song.map });
    expect(s.chapters.length).toBeGreaterThanOrEqual(3);
    expect(s.chapters.length).toBeLessThanOrEqual(9);
    expect(s.chapters[0].startSec).toBe(0);
    s.chapters.forEach((c, i) => i && expect(c.startSec).toBeCloseTo(s.chapters[i - 1].startSec + s.chapters[i - 1].durSec, 2));
    for (const c of s.chapters) expect(c.title && c.text && c.title.split(" ").length <= 7, JSON.stringify(c)).toBeTruthy();
    expect(s.title.length).toBeGreaterThan(2);
    expect(s.idea).not.toMatch(/THE ARTIST/);
    expect(s.pace.name).toBeTruthy();
  });

  it("says back what was asked, and admits when nobody wrote the story yet", () => {
    const s = storyOf({ plan: planOf(BRIEF), map: POP.map });
    expect(s.heard).toContain("shy girl");
    expect(s.notes.some((n) => !n.ok && /first outline/.test(n.text))).toBe(true);
  });

  it("says what the person's videos don't show, and never promises more than was filmed", () => {
    const s = storyOf({ plan: planOf(BRIEF), map: POP.map, clips: [{ id: "a", name: "a", performs: true }], missing: ["she spins across the hall"] });
    expect(s.notes.find((n) => !n.ok)!.text).toContain("She spins across the hall.");
    expect(s.notes[0].text).toMatch(/as you filmed them/);
  });

  it("puts the hardest pacing on the drop and follows the song elsewhere", () => {
    const drop = EDM.map.events.filter((e) => e.kind === "drop").sort((a, b) => b.strength - a.strength)[0].atSec;
    const c = chaptersOf(planOf(BRIEF, EDM), EDM.map).find((x) => drop >= x.startSec - 0.6 && drop < x.startSec + x.durSec - 1)!;
    expect(c.pacing).toBe("explosive");
  });

  it("names a scene nobody named", () => {
    expect(shortTitle("In a small kitchen, she sings to the kettle while it boils over")).toBe("She sings to the kettle");
    expect(shortTitle("THE ARTIST walks out of the")).toBe("The artist walks out");
    expect(shortTitle("Lena scrubs a single stubborn rust spot on the front fender with steel wool")).toBe("Lena scrubs a single stubborn rust spot");
    expect(shortTitle("THE ARTIST exits the car and walks toward a dark corridor")).toBe("The artist exits the car");
  });

  it("describes the curve it draws", () => {
    const ch = (...ids: PacingId[]) => nameThePace(ids.map((p) => ({ pacing: p, durSec: 10 }))).name;
    expect(ch("slow-burn", "flow-state", "pulse", "impact-cuts", "explosive")).toBe("Quiet, then it lifts off");
    expect(ch("pulse", "pulse", "flow-state")).toBe("Steady, on the beat");
  });
});

describe("changing the story by message", () => {
  const chapters = chaptersOf(planOf(BRIEF), POP.map);

  it("does a change of pace at once, only where it was asked", () => {
    const q = quickChange("hit harder at the end", chapters, {}, POP.map)!;
    const after = chaptersOf(planOf(BRIEF), POP.map, q.picks);
    const changed = changedIn(chapters, after);
    expect(changed).toContain(after[after.length - 1].id);
    expect(changed.length).toBeLessThan(after.length / 2);
    expect(changedLine(chapters, after)).toMatch(/^Changed \d of \d scenes\. The other/);
  });

  it("knows the ten pacings by name, and a scene by its title", () => {
    const c = chapters[1];
    const q = quickChange(`make "${c.title}" weightless`, chapters, {}, POP.map)!;
    expect(q.picks![c.id].pacing).toBe("weightless");
    expect(Object.keys(q.picks!)).toEqual([c.id]);
  });

  it("leaves everything about WHAT happens to the director", () => {
    for (const t of ["make the castle ice", "hit harder at the end and give her a dog", "she should dance sooner"]) expect(quickChange(t, chapters, {}, POP.map), t).toBeNull();
    expect(quickChange("tell me another story", chapters, {}, POP.map)).toEqual({ another: true });
    expect(quickChange("more b-roll", chapters, {}, POP.map)!.lean).toEqual({ broll: 0.5 });
  });

  it("keeps a pick when its chapter moves a little", () => {
    const c = chapters[2];
    const moved = { [`${(c.startSec + 0.4).toFixed(1)}-${(c.startSec + c.durSec - 0.3).toFixed(1)}`]: { pacing: "chaos" as const, intensity: 1 } };
    expect(chaptersOf(planOf(BRIEF), POP.map, moved)[2]).toMatchObject({ pacing: "chaos", picked: true });
  });

  it("sends the model the story as it stands and asks for only that change", () => {
    const m = cleanMaterial({ title: "Small Voice.", concept: "A girl sings.", story: Array.from({ length: 5 }, (_, i) => ({ title: `Beat ${i}`, event: `event number ${i}`, clip: "clip 1" })), broll: [] }, { ...ask(BRIEF), clips: [{ id: "c9", name: "x", durationSec: 5, about: "a girl" }] }, 100)!;
    expect(m.title).toBe("Small Voice");
    expect(m.story[2]).toMatchObject({ title: "Beat 2", clip: "c9" });
    const p = treatmentPrompt({ ...ask(BRIEF), clips: [{ id: "c9", name: "x", durationSec: 5, about: "a girl" }], change: { before: m, ask: "make it winter" } });
    expect(p).toContain("make it winter");
    expect(p).toContain('"clip":"clip 1"');
    expect(p).toContain("word for word");
  });
});

describe("the pacing on the card is the pacing of the cut", () => {
  const preset = builtInById("detonation-theory")!;
  const clips = ["a", "b", "c", "d", "e", "f"].map((id, i) => ({ id, name: id, durationSec: 12, step: 0.5, motion: Array.from({ length: 24 }, () => (i % 3) / 3) }));
  const foot = planFootage(EDM.map, preset, clips);
  const input = { map: EDM.map, preset, title: "t", aspectRatio: "16:9" as const };
  const ch = chaptersOf(planOf(BRIEF, EDM), EDM.map);
  const cut = (chapters: typeof ch) => { const directions = pacingOf(chapters); return holdScenes(recut({ ...input, blocks: { directions, lips: [] } }, foot.slots).edl, foot.slots, EDM.map, directions); };
  const inside = (edl: ReturnType<typeof cut>, c: (typeof ch)[number]) => edl.events.filter((e) => e.atSec >= c.startSec - 0.01 && e.atSec < c.startSec + c.durSec - 0.01);

  it("cuts a fast chapter faster than the same chapter made slow", () => {
    const c = ch[Math.floor(ch.length / 2)];
    const as = (pacingId: "slow-burn" | "rapid-fire") => inside(cut(ch.map((x) => (x.id === c.id ? { ...x, pacing: pacingId, picked: true } : x))), c).length;
    expect(as("rapid-fire")).toBeGreaterThan(as("slow-burn") * 2);
  });

  it("lets the VFX editing style keep the effects where the song chose the pace", () => {
    const edl = cut(ch);
    expect(edl.events.every((e) => !e.fx.some((f) => ["invert-flash", "strobe", "glitch"].includes(f.id)))).toBe(true);
    // Still the whole song, with no gap.
    edl.events.forEach((e, i) => i && expect(e.atSec).toBeCloseTo(edl.events[i - 1].atSec + edl.events[i - 1].durSec, 1));
    // And a shot never runs out of one planned take into the next.
    for (const e of edl.events) { const s = foot.slots.find((x) => x.index === e.slot)!; expect(e.inSec).toBeLessThanOrEqual(s.durSec + 0.01); }
  });
});

describe("a change is only what was asked for", () => {
  const beat = (event: string, clip = "a") => ({ act: "setup" as const, event, purpose: "", emotion: "", characters: [], location: "", camera: "", meaning: "literal" as const, clip });
  const m = { title: "The City Runs Out", concept: "Two people drive until the city ends.", palette: ["#111111"], story: [beat("The couple drives the black car through red light"), beat("They walk out of a cinema into morning sun")], broll: [], performance: [] } as unknown as Material;
  it("puts back what was only reworded, and keeps what was asked", () => {
    const after = { ...m, title: "City Runs Out", concept: "Two people drive all night until the city ends.", story: [beat("A couple drives their black car through red light"), beat("They stand on a rooftop in the rain")] } as Material;
    const k = keepUnasked(m, after, "The last scene should be on a rooftop in the rain");
    expect([k.title, k.concept, k.story[0].event, k.story[1].event]).toEqual([m.title, m.concept, m.story[0].event, "They stand on a rooftop in the rain"]);
  });
  it("lets a change reach a line that is otherwise the same", () => {
    const after = { ...m, story: [beat("The couple drives the white car through red light"), m.story[1]] } as Material;
    expect(keepUnasked(m, after, "make the car white").story[0].event).toContain("white");
  });
});

describe("pictures for a story nobody has filmed", () => {
  it("fits the words and never repeats", () => {
    const p = moodPictures([{ title: "A castle", text: "made of singing" }, { title: "Her room", text: "one lamp" }, { title: "Another castle", text: "again" }]);
    expect(p[0]).toContain("cloud-palace");
    expect(new Set(p).size).toBe(3);
  });
});

describe("a scene's name", () => {
  it("is what happens, never who is described", () => {
    expect(shortTitle("the man (bald, goatee, white tank top) and the woman (curly hair, pink dress) in sunglasses walk out of a cinema into low sun")).toMatch(/^They walk out/);
    expect(shortTitle("the man (bald) and the woman (curly) in a black car lit red inside, smoke pouring off the tyres")).not.toMatch(/^They in|\(/);
    expect(shortTitle("the man (bald) and the woman (curly) with their arms in the air in a club")).toMatch(/^Their arms in the air/);
    expect(shortTitle("the man (bald) and the woman (curly) cook side by side in a small kitchen; the pan flares")).toMatch(/^They cook side by side/);
  });
});

describe("ending on something they filmed", () => {
  const clips = [["a", "A couple cooks side by side in a kitchen"], ["b", "A red car drifts at night"], ["c", "A man points at the moon"]].map(([id, about]) => ({ id, about, name: `${id}.mp4`, durationSec: 10, width: 1280, height: 720 }));
  const plan = planOf(BRIEF);
  const card = storyOf({ plan, map: POP.map });
  const n = card.chapters.length;
  const laid = [["a", 1], ["c", n - 1]].reduce((p, [id, at]) => swapClip(p, storyOf({ plan: p, map: POP.map }).chapters[at as number], clips.find((c) => c.id === id)!) ?? p, plan);
  const before = storyOf({ plan: laid, map: POP.map, clips }).chapters;
  it("moves that clip to the end and says so", () => {
    const got = endClip(laid, before, clips, "The last scene should be them cooking together in the kitchen")!;
    const after = storyOf({ plan: got.plan, map: POP.map, clips }).chapters;
    expect(after[after.length - 1].clips).toContain("a");
    expect(changedIn(before, after).length).toBeGreaterThan(0);
    expect(got.line).toMatch(/now ends with them cooking together in the kitchen/);
    // Traded, not copied: the kitchen is gone from where it was, and each name went with its picture.
    const was = before.find((c) => c.clip === "a")!;
    expect(after.find((c) => c.id === was.id)!.clips).not.toContain("a");
    expect(after[after.length - 1].title).toBe(was.title);
  });
  it("does not keep an old ending in the summary", () => {
    const old = { ...laid, material: { ...laid.material, concept: "Two people meet, then end on a rooftop under a huge moon. It feels kept." } };
    const got = endClip(old, before, clips, "The last scene should be them cooking in the kitchen")!;
    expect(got.plan.material.concept).toBe("Two people meet, then end with them cooking in the kitchen. It feels kept.");
  });
  it("says so when the film already ends that way, and leaves it alone", () => {
    const once = endClip(laid, before, clips, "The last scene should be them cooking together in the kitchen")!.plan;
    const again = endClip(once, storyOf({ plan: once, map: POP.map, clips }).chapters, clips, "The last scene should be them cooking together in the kitchen")!;
    expect(again.plan).toBe(once);
    expect(again.line).toMatch(/already ends with them cooking/);
  });
  it("does not guess when nothing they filmed is that", () => {
    expect(endClip(laid, before, clips, "the last scene should be on a rooftop in the rain")).toBeNull();
    expect(endClip(laid, before, clips, "make the kitchen brighter")).toBeNull();
  });
});

describe("a feeling for the whole film", () => {
  const c = storyOf({ plan: planOf(BRIEF), map: POP.map }).chapters;
  const mood = (t: string) => quickChange(t, c, {}, POP.map)?.mood;
  it("answers magical, darker and playful with editing styles that exist", () => {
    for (const t of ["Make it more magical", "darker, make it gritty", "more playful", "make it more romantic", "make it look expensive"]) {
      expect(mood(t), t).toBeTruthy();
      for (const id of mood(t)!.styles) expect(builtInById(id)?.vfxStyle, id).toBeTruthy();
    }
  });
  it("leaves a change to the story to the director", () => {
    expect(mood("put them in a magic castle where she finds an old crown and wears it home")).toBeUndefined();
    expect(mood("the last scene should be on a rooftop")).toBeUndefined();
  });
});

describe("an accepted story", () => {
  const plan = planOf(BRIEF);
  const state = (p = plan, picks = {}): StoryState => ({ stage: "told", plan: p, card: storyOf({ plan: p, map: POP.map, picks }), picks, missing: [], variation: 0, words: BRIEF, songSec: POP.map.durationSec });
  it("tells each picture once, in words a person would use", () => {
    for (const song of [POP, EDM]) {
      const all = storyOf({ plan: planOf(BRIEF, song), map: song.map }).chapters.map((c) => c.text).join(" ");
      expect(all).not.toMatch(/moment carrying on|changed by what/);
    }
  });
  it("hands the cut its scenes and one pace for every part", () => {
    const s = state();
    const c = cutPlanOf(s);
    expect(c.plan).toBe(plan);
    expect(c.blocks!.directions.map((d) => d.startSec)).toEqual(s.card.chapters.map((x) => x.startSec));
    expect(cutPlanOf(null)).toEqual({});
  });
  it("stays laid out when only the pacing moves, and not when the story does", () => {
    const s = state();
    const id = s.card.chapters[0].id;
    expect(laidFrom(state(plan, { [id]: { pacing: "chaos", intensity: 1 } }))).toBe(laidFrom(s));
    const swapped = swapClip(plan, s.card.chapters[0], { id: "mine", about: "She waves from a bus" });
    expect(swapped && laidFrom(state(swapped))).not.toBe(laidFrom(s));
  });
  it("changes only the last scene when that is what was asked", () => {
    const s = state();
    const after = { ...plan.material, story: plan.material.story.map((b, i) => ({ ...b, event: i === plan.material.story.length - 1 ? "She sings on a rooftop in the rain" : `${b.event}, rewritten` })) };
    const next = state(changeEnd(plan, after, POP.map, "The last scene should be on a rooftop in the rain instead")!);
    expect(changedIn(s.card.chapters, next.card.chapters)).toEqual([s.card.chapters[s.card.chapters.length - 1].id]);
    expect(next.card.chapters[next.card.chapters.length - 1].text).toContain("rooftop in the rain");
    expect(changeEnd(plan, after, POP.map, "make the whole thing a rooftop")).toBeNull();
  });
  it("swaps a clip in one scene, says what it shows, and moves nobody else", () => {
    const s = state();
    const at = s.card.chapters.findIndex((c) => swapClip(plan, c, { id: "x" }));
    const next = state(swapClip(plan, s.card.chapters[at], { id: "mine", about: "She waves from a moving bus" })!);
    expect(next.card.chapters[at].clips).toContain("mine");
    expect(next.card.chapters[at].text).toContain("She waves from a moving bus");
    expect(changedIn(s.card.chapters, next.card.chapters)).toEqual([s.card.chapters[at].id]);
  });
});

describe("the pictures they gave", () => {
  const refs = [{ name: "me", role: "artist" as const }, { name: "beach", role: "place" as const }, { name: "castle", role: "place" as const }];
  it("says what each one really does, and never promises a new face on filmed people", () => {
    const own = pictureUses(refs, true);
    expect(own[0].use).toContain("not put into the film");
    // Only the newest place is what the background turns into.
    expect(own.map((p) => /it changes into this one/.test(p.use))).toEqual([false, false, true]);
    expect(pictureUses(refs, false).every((p) => !/your videos/i.test(p.use))).toBe(true);
    expect(pictureUses([], true)).toEqual([]);
  });
});
