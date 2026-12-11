import { describe, expect, it } from "vitest";
import { capabilityLessons, cleanStudy, exampleLesson, studyMeta, studyTask } from "./study";

const meta = { id: "st_1", source: "https://www.tiktok.com/@a/video/1", watchedVideo: true, model: "google/gemini", createdAt: "2026-12-10T00:00:00Z" };
const answer = {
  title: "Office prank",
  types: ["reaction", "funny-3d", "bogus"],
  summary: "A man scares a coworker with a fake spider.",
  hook: "The beat of silence before the scream.",
  scenes: [{ start: 0, end: 2.4, what: "Wide of the office", camera: "static wide", characters: "two coworkers", audio: "keyboard" }, { what: "" }],
  recreation: { approach: "one-continuous", why: "Under 5 s", needs: ["character animation", "lip-sync"], missing: ["lip-sync"], steps: ["h3: render the scare"] },
  lessons: [
    { kind: "technique", title: "Hold silence before the payoff", body: "Write a 1-second still beat before the reaction in the H3 prompt.", engines: ["h3"] },
    { kind: "failure", title: "x", body: "too short title" },
  ],
};

describe("cleanStudy", () => {
  it("keeps what is real and drops what is not", () => {
    const s = cleanStudy(answer, meta)!;
    expect(s.types).toEqual(["reaction", "funny-3d"]);
    expect(s.scenes).toHaveLength(1);
    expect(s.lessons).toHaveLength(1);
    expect(s.lessons[0].types).toEqual(["reaction", "funny-3d"]);
    expect(s.recreation.approach).toBe("one-continuous");
  });
  it("refuses an empty answer", () => {
    expect(cleanStudy({ title: "nothing" }, meta)).toBeNull();
    expect(cleanStudy("text", meta)).toBeNull();
  });
  it("turns only the MISSING capabilities into capability lessons", () => {
    const s = cleanStudy(answer, meta)!;
    const caps = capabilityLessons(s);
    expect(caps.map((c) => c.title)).toEqual(["Missing capability: lip-sync"]);
  });
  it("files the reference itself as an example", () => {
    const s = cleanStudy(answer, meta)!;
    expect(exampleLesson(s).body).toContain("silence before the scream");
    expect(studyMeta(s)).toMatchObject({ scenes: 1, lessons: 1, watchedVideo: true });
  });
  it("asks for the engines the owner really has", () => {
    const task = studyTask({ source: "x", wantTypes: ["reaction"] });
    expect(task).toMatch(/viggle/);
    expect(task).toMatch(/missing/);
  });
});
