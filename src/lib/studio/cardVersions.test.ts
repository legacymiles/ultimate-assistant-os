import { describe, expect, it } from "vitest";
import { CardVersionError, changeSize, EMPTY_CARD_VERSIONS, LESSONS_HEADING, lintCard, liveVersion, propose, rollback, setStatus, withLessons, type CardVersionsDoc } from "./cardVersions";

const T = "2026-12-10T00:00:00.000Z";
const good = (extra = "") => `# Card\n\n## Round 1\nask\n\n## Round 2\nplan\n\n## Round 3\nrender with studio_generate\n\n## Global constraints\nrules\n\n${"craft ".repeat(720)}${extra}`;
const fresh = (): CardVersionsDoc => structuredClone(EMPTY_CARD_VERSIONS);

describe("lintCard", () => {
  it("holds a version to the shipped card's bar", () => {
    expect(lintCard(good()).ok).toBe(true);
    const thin = lintCard("## Round 1\nonly");
    expect(thin.ok).toBe(false);
    expect(thin.checks.find((c) => c.name === "All three rounds written")?.note).toBe("1 of 3");
    expect(lintCard(good(), "pc").ok).toBe(false); // a PC card must hand off with studio_queue
  });
});

describe("versions", () => {
  it("proposes as experimental and never duplicates an identical body", () => {
    const doc = fresh();
    const a = propose(doc, "short-drama", { body: good(), note: "n", source: "reverse-engineer", basedOn: 0 }, T);
    const b = propose(doc, "short-drama", { body: good(), note: "again", source: "agent", basedOn: 0 }, T);
    expect(a.version.status).toBe("experimental");
    expect(b.created).toBe(false);
    expect(doc.cards["short-drama"].versions).toHaveLength(1);
    expect(liveVersion(doc, "short-drama")).toBeNull();
  });
  it("goes live only validated, passing its checks, and by the owner", () => {
    const doc = fresh();
    const { version } = propose(doc, "c", { body: good(), note: "n", source: "reverse-engineer", basedOn: 0 }, T);
    expect(() => setStatus(doc, "c", version.version, "production", "owner", T)).toThrow(CardVersionError);
    setStatus(doc, "c", version.version, "validated", "agent", T);
    expect(() => setStatus(doc, "c", version.version, "production", "agent", T)).toThrow(/Only the owner/);
    setStatus(doc, "c", version.version, "production", "owner", T);
    expect(liveVersion(doc, "c")?.version).toBe(1);
  });
  it("refuses to validate a version that fails its checks", () => {
    const doc = fresh();
    const { version } = propose(doc, "c", { body: "## Round 1 thin", note: "n", source: "agent", basedOn: 0 }, T);
    expect(() => setStatus(doc, "c", version.version, "validated", "owner", T)).toThrow(/fails its checks/);
  });
  it("rolls back to an earlier production version or the repo file", () => {
    const doc = fresh();
    for (const extra of ["a", "b"]) {
      const { version } = propose(doc, "c", { body: good(extra), note: extra, source: "owner", basedOn: 0 }, T);
      setStatus(doc, "c", version.version, "validated", "owner", T);
      setStatus(doc, "c", version.version, "production", "owner", T);
    }
    expect(liveVersion(doc, "c")?.version).toBe(2);
    rollback(doc, "c", 1, T);
    expect(liveVersion(doc, "c")?.version).toBe(1);
    rollback(doc, "c", 0, T);
    expect(liveVersion(doc, "c")).toBeNull();
    const { version } = propose(doc, "c", { body: good("z"), note: "z", source: "agent", basedOn: 0 }, T);
    expect(() => rollback(doc, "c", version.version, T)).toThrow(/never in production/);
  });
  it("demoting the live version puts the repo file back", () => {
    const doc = fresh();
    const { version } = propose(doc, "c", { body: good(), note: "n", source: "owner", basedOn: 0 }, T);
    setStatus(doc, "c", 1, "validated", "owner", T);
    setStatus(doc, "c", 1, "production", "owner", T);
    setStatus(doc, "c", version.version, "experimental", "owner", T);
    expect(liveVersion(doc, "c")).toBeNull();
  });
});

describe("withLessons", () => {
  const lessons = [
    { title: "Hold the beat", body: "Pause.", confidence: "tested", kind: "technique" },
    { title: "Faces merge", body: "Space them.", confidence: "hypothesis", kind: "failure" },
  ];
  it("replaces the learned section instead of stacking it", () => {
    const once = withLessons(good(), lessons, "v1");
    const twice = withLessons(once, lessons.slice(0, 1), "v2");
    expect(twice.split(LESSONS_HEADING)).toHaveLength(2);
    expect(twice).toContain("Hold the beat");
    expect(twice).not.toContain("Faces merge");
    expect(once.indexOf("### Do")).toBeLessThan(once.indexOf("### Avoid"));
    expect(lintCard(once).ok).toBe(true);
  });
  it("measures the change", () => {
    expect(changeSize("a\nb", "a\nc\nd")).toEqual({ added: 2, removed: 1 });
  });
});
