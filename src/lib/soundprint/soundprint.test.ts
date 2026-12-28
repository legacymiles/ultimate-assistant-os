import { describe, expect, it } from "vitest";
import {
  applyPatch,
  coerceSpec,
  compactStyle,
  emptyProfile,
  emptySections,
  fullPrompt,
  isDirty,
  missingSections,
  namesFromFiles,
  overviewParagraphs,
  restoreVersion,
  saveVersion,
  scrubNames,
  scrubQuotedLyrics,
  searchSummaries,
  sectionIdOf,
  shapeOverview,
  summaryOf,
} from "./spec";
import { findSection, mergeHeard, namedSections, SNAP_SEC } from "./moments";
import { conflictsBetween, offlineStyle, soundprintBlock, type SoundprintForSong } from "./generation";
import { readHearing } from "./hearing";
import { claimsChange, replyText } from "./turn";
import { describeSource, listenPrompt, readBrainJson, turnMessages } from "./brain";
import type { MeasuredSummary, Moment, SoundprintRecord, SoundprintSpec, SoundSource } from "./types";

const guard = { names: ["Velvet Static"] };

function spec(over: Partial<SoundprintSpec> = {}): SoundprintSpec {
  return {
    name: "Playful Vocal Exchange",
    overview: "One.\n\nTwo.",
    tags: ["r&b"],
    techniques: [],
    prompt: { ...emptySections(), identity: "Bouncy R&B.", chorus: "1. Lead sings the phrase.\n2. Second voice answers." },
    profile: { ...emptyProfile(), genres: ["R&B"], bpm: 96, vocalists: [{ role: "lead", voice: "male tenor" }, { role: "answer", voice: "female alto" }] },
    hues: [200, 300],
    ...over,
  };
}

function record(over: Partial<SoundprintRecord> = {}): SoundprintRecord {
  return { id: "sp1", ownerId: "u", status: "draft", createdAt: "t0", updatedAt: "t0", sources: [], parents: [], spec: spec(), chat: [], versions: [], ...over };
}

describe("the spec guards", () => {
  it("takes artist names out without leaving a hole", () => {
    expect(scrubNames("A bouncy hook in the style of Velvet Static, with a duet.", ["Velvet Static"])).toBe("A bouncy hook, with a duet.");
    expect(scrubNames("Velvet Static's chorus trick", ["Velvet Static"])).toBe("the reference chorus trick");
    // Too short to scrub safely.
    expect(scrubNames("Al dente", ["Al"])).toBe("Al dente");
  });

  it("removes quoted lyric lines but keeps a quoted signature word", () => {
    expect(scrubQuotedLyrics('The lead ends on "tonight".')).toBe('The lead ends on "tonight".');
    expect(scrubQuotedLyrics('The hook goes "I can never let you go now".')).toContain("write a new one");
  });

  it("shapes the overview into two or three paragraphs", () => {
    const wall = Array.from({ length: 9 }, (_, i) => `Sentence number ${i} talks about the groove and the hook in some detail here.`).join(" ");
    const shaped = shapeOverview(wall);
    expect(shaped.split("\n\n")).toHaveLength(3);
    expect(shapeOverview("a\n\nb\n\nc\n\nd\n\ne").split("\n\n")).toHaveLength(3);
  });

  it("reads section keys however the brain spelled them", () => {
    expect(sectionIdOf("E")).toBe("chorus");
    expect(sectionIdOf("e. chorus and hook construction")).toBe("chorus");
    expect(sectionIdOf("negative")).toBe("negative");
    expect(sectionIdOf("nope")).toBeNull();
  });

  it("coerces a brain's JSON, guards it, and leaves missing sections empty rather than invented", () => {
    const s = coerceSpec(
      {
        name: "Velvet Static Bounce",
        overview: "Like Velvet Static, a playful hook.\n\nSecond para.",
        prompt: { A: "Bouncy", E: ["Lead opens", "Second voice answers"], K: "Do not quote \"we were young and we were free\"." },
        profile: { bpm: 96, energy: 14, genres: ["R&B"] },
        techniques: [{ label: "Call and response", kind: "vocal-arrangement", detail: "x", evidence: "heard" }, { nolabel: true }],
      },
      guard,
    );
    expect(s.name).not.toMatch(/velvet/i);
    expect(s.overview).not.toMatch(/velvet/i);
    expect(s.prompt.chorus).toBe("- Lead opens\n- Second voice answers");
    expect(s.prompt.negative).toContain("write a new one");
    expect(s.profile.energy).toBe(10);
    expect(s.techniques).toHaveLength(1);
    expect(missingSections(s)).toContain("rhythm");
    expect(overviewParagraphs(s)).toBe(2);
  });
});

describe("a chat patch", () => {
  it("changes only what it names, and reports which sections moved", () => {
    const before = spec();
    const { spec: after, changed } = applyPatch(before, { prompt: { chorus: "Bigger: add a third stacked answer." }, profile: { energy: 8 } }, guard);
    expect(after.prompt.chorus).toBe("Bigger: add a third stacked answer.");
    expect(after.prompt.identity).toBe(before.prompt.identity);
    expect(after.profile.bpm).toBe(96);
    expect(changed.sort()).toEqual(["chorus", "profile"]);
  });

  it("is a no-op for null", () => {
    expect(applyPatch(spec(), null, guard).changed).toEqual([]);
  });
});

describe("versions", () => {
  it("saves the working copy as the next version and never rewrites an old one", () => {
    let r = saveVersion(record(), "Created", "t1");
    expect(r.versions.map((v) => v.version)).toEqual([1]);
    expect(isDirty(r)).toBe(false);
    // Saving with no change is not a new version.
    expect(saveVersion(r, "again", "t2").versions).toHaveLength(1);
    r = { ...r, spec: applyPatch(r.spec!, { overview: "New.\n\nWords." }, guard).spec };
    expect(isDirty(r)).toBe(true);
    expect(summaryOf(r).dirty).toBe(true);
    r = saveVersion(r, "Darker", "t3");
    expect(r.versions.map((v) => v.version)).toEqual([1, 2]);
    expect(r.versions[0].spec.overview).toBe("One.\n\nTwo.");
    const back = restoreVersion(r, 1, "t4");
    expect(back.spec?.overview).toBe("One.\n\nTwo.");
    expect(back.versions).toHaveLength(2);
  });

  it("refuses to save nothing", () => {
    expect(() => saveVersion(record({ spec: null }), "x", "t")).toThrow();
  });
});

describe("the full prompt", () => {
  it("writes every filled section with its letter, and nothing for empty ones", () => {
    const text = fullPrompt(spec());
    expect(text).toContain("A. MUSICAL IDENTITY\nBouncy R&B.");
    expect(text).toContain("E. CHORUS AND HOOK CONSTRUCTION");
    expect(text).not.toContain("K. NEGATIVE");
  });

  it("has a compact style line for the rule-based producer", () => {
    const line = compactStyle(spec());
    expect(line).toContain("96 BPM");
    expect(line.length).toBeLessThanOrEqual(420);
  });
});

describe("moments", () => {
  const measured: Moment[] = [
    { id: "a", atSec: 30, label: "Chorus", kind: "section", evidence: "measured", confidence: 0.7 },
    { id: "b", atSec: 90, label: "Chorus 2", kind: "section", evidence: "measured", confidence: 0.7 },
  ];

  it("snaps a heard time onto a close measured one, and drops times it could not have heard", () => {
    const { moments, dropped } = mergeHeard(
      measured,
      [
        { what: "second voice answers", kind: "vocal-arrangement", atSec: 31.4, confidence: 0.6 },
        { what: "reverse cymbal", kind: "production", atSec: 60, confidence: 0.5 },
        { what: "imagined", kind: "moment", atSec: 400, confidence: 0.9 },
        { what: "outside the clip", kind: "moment", atSec: 150, confidence: 0.9 },
        { what: "unplaced", kind: "moment", confidence: 0.9 },
      ],
      { from: 0, to: 120 },
      200,
    );
    const heard = moments.filter((m) => m.evidence === "heard");
    expect(heard).toHaveLength(2);
    expect(heard[0].atSec).toBe(30);
    expect(heard[0].confidence).toBeCloseTo(0.75);
    expect(heard[1].atSec).toBe(60);
    expect(dropped).toBe(2);
    expect(SNAP_SEC).toBeGreaterThan(1);
  });

  it("numbers repeated sections the way people say them", () => {
    expect(namedSections([{ label: "verse" }, { label: "chorus" }, { label: "verse" }, { label: "chorus" }, { label: "outro" }])).toEqual(["Verse 1", "Chorus 1", "Verse 2", "Chorus 2", "Outro"]);
  });

  it("finds 'the second chorus' and 'the last chorus'", () => {
    const summary = {
      sections: [
        { id: "1", label: "Verse 1", startSec: 0, endSec: 20 },
        { id: "2", label: "Pre-chorus", startSec: 20, endSec: 30 },
        { id: "3", label: "Chorus 1", startSec: 30, endSec: 50 },
        { id: "4", label: "Chorus 2", startSec: 80, endSec: 100 },
        { id: "5", label: "Chorus 3", startSec: 120, endSec: 140 },
      ],
    } as unknown as MeasuredSummary;
    expect(findSection(summary, "around the second chorus")?.id).toBe("4");
    expect(findSection(summary, "the last chorus")?.id).toBe("5");
    expect(findSection(summary, "the pre-chorus")?.id).toBe("2");
    expect(findSection(summary, "the bridge")).toBeNull();
  });
});

describe("Create Music", () => {
  const a: SoundprintForSong = { id: "a", name: "Playful Vocal Exchange", version: 3, spec: spec() };
  const b: SoundprintForSong = {
    id: "b",
    name: "Dark Club Pressure",
    version: 1,
    spec: spec({ name: "Dark Club Pressure", profile: { ...emptyProfile(), genres: ["Techno"], bpm: 130, energy: 9, vocalists: [{ role: "lead", voice: "low" }] } }),
  };

  it("sends the FULL prompt, not the overview, and says the new request wins point by point", () => {
    const block = soundprintBlock([a], "a song about missing someone");
    expect(block).toContain("E. CHORUS AND HOOK CONSTRUCTION");
    expect(block).toContain("Second voice answers");
    expect(block).toContain("request wins on that point");
    expect(block).toContain("version 3");
  });

  it("names and resolves conflicts between two Soundprints instead of stapling them", () => {
    const c = conflictsBetween([a, b], "make it upbeat");
    expect(c.map((x) => x.field)).toEqual(["Tempo", "Vocalists", "Genre", "Energy"]);
    expect(c[0].resolution).toContain("96 BPM");
    expect(conflictsBetween([a, b], "make it 120 bpm")[0].resolution).toContain("names its own tempo");
    expect(soundprintBlock([a, b], "x")).toContain("WHERE THE SOUNDPRINTS DISAGREE");
  });

  it("does not call a half-time feel a tempo conflict", () => {
    const half: SoundprintForSong = { ...b, spec: spec({ profile: { ...emptyProfile(), bpm: 192, genres: ["R&B"] } }) };
    expect(conflictsBetween([a, half], "").find((x) => x.field === "Tempo")).toBeUndefined();
  });

  it("puts the Soundprint's style in front for the offline producer", () => {
    expect(offlineStyle([a], "about missing someone")).toMatch(/^R&B.*about missing someone$/);
  });
});

describe("the listener's notes", () => {
  it("moves times onto the song's clock and drops ones past the clip", () => {
    const notes = readHearing(
      {
        summary: "Velvet Static style R&B.",
        observations: [
          { what: "answer vocal", kind: "vocal-arrangement", atSec: 5, endSec: 9, confidence: 0.8 },
          { what: "past the end", kind: "moment", atSec: 99, confidence: 0.8 },
          { what: "bad kind", kind: "nonsense", confidence: 2 },
        ],
        vocals: { performers: "two", performersConfidence: 0.9 },
      },
      { model: "m", clipFrom: 60, clipTo: 90, names: ["Velvet Static"] },
    );
    expect(notes.summary).not.toMatch(/velvet/i);
    expect(notes.observations[0]).toMatchObject({ atSec: 65, endSec: 69 });
    expect(notes.observations[1].atSec).toBeUndefined();
    expect(notes.observations[2]).toMatchObject({ kind: "production", confidence: 1 });
  });

  it("tells the listener its clock when it hears only part of the song", () => {
    expect(listenPrompt({ durationSec: 200, clipFrom: 60, clipTo: 90, sections: [], question: "how does the second voice come in?" })).toContain("clip's clock");
    expect(listenPrompt({ durationSec: 200, clipFrom: 0, clipTo: 200, sections: [] })).toContain("whole song");
  });
});

describe("the producer's context", () => {
  const source: SoundSource = {
    id: "s1",
    name: "the first song",
    fileName: "x.mp3",
    mime: "audio/mpeg",
    bytes: 1,
    durationSec: 180,
    peaks: [],
    measured: null,
    hearing: null,
    relistens: [],
    moments: [],
    notes: ["No AI key is set."],
    addedAt: "t",
  };

  it("says plainly when nothing heard the song, so the producer cannot pretend it did", () => {
    expect(describeSource(source, 0)).toContain("HEARD: nothing");
  });

  it("carries the history as real turns and ends with the new words and the reply shape", () => {
    const msgs = turnMessages({
      mode: "chat",
      sources: [source],
      parents: [],
      spec: spec(),
      history: [{ id: "1", role: "user", text: "I like the chorus", at: "t" }, { id: "2", role: "jarvis", text: "Keep it?", at: "t" }],
      say: "make it bigger",
      forbidden: ["Velvet Static"],
    });
    expect(msgs[0].content).toContain("NEVER WRITE THESE NAMES");
    expect(msgs.at(-1)?.content).toMatch(/^make it bigger/);
    expect(msgs.at(-1)?.content).toContain('"patch"');
    expect(msgs.filter((m) => m.role === "user").map((m) => m.content)).toContain("I like the chorus");
  });

  it("reads JSON wrapped in a fence or words", () => {
    expect(readBrainJson('Sure!\n```json\n{"reply":"hi"}\n```')).toEqual({ reply: "hi" });
    expect(readBrainJson('ok {"reply":"x"} done')).toEqual({ reply: "x" });
    expect(readBrainJson("no json")).toBeNull();
  });
});

describe("the library", () => {
  it("guards names read from 'Artist - Title' file names", () => {
    expect(namesFromFiles(["Velvet Static & Mira Lane - Night Drive (feat. Coda).mp3"])).toEqual(["Velvet Static", "Mira Lane", "Coda"]);
  });

  it("searches every word across name, tags and techniques", () => {
    const s = summaryOf(record());
    expect(searchSummaries([s], "playful r&b")).toHaveLength(1);
    expect(searchSummaries([s], "techno")).toHaveLength(0);
  });
});

describe("a reply that claims a change", () => {
  it("is caught when it says the Soundprint was changed", () => {
    expect(claimsChange("I've made it the centrepiece in the Soundprint below.")).toBe(true);
    expect(claimsChange("I have written it in as one lone dry line.")).toBe(true);
    expect(claimsChange("I rewrote the chorus section.")).toBe(true);
  });
  it("is left alone when it only talks about the song", () => {
    expect(claimsChange("The kick drops out at 0:57 and the energy falls to 4.")).toBe(false);
    expect(claimsChange("Do you want the breakdown to carry a vocal?")).toBe(false);
  });
});

describe("reading a reply", () => {
  it("never turns a wrapped reply into [object Object]", () => {
    expect(replyText({ text: "Done — the breakdown leads now." })).toBe("Done — the breakdown leads now.");
    expect(replyText(["One.", "Two."])).toBe("One.\n\nTwo.");
    expect(replyText("plain")).toBe("plain");
    expect(replyText(null)).toBe("");
  });
});

describe("heard moments from a second listen", () => {
  it("never reuse an id already in the timeline", () => {
    const first = mergeHeard([], [{ atSec: 10, what: "a vocal enters", kind: "moment", confidence: 0.8 }], { from: 0, to: 60 }, 60).moments;
    const second = mergeHeard(first, [{ atSec: 20, what: "a riser", kind: "moment", confidence: 0.7 }], { from: 15, to: 25 }, 60).moments;
    const ids = second.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
