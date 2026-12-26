import { describe, expect, it } from "vitest";
// The auditor is a plain-Node script so it can run unattended on a schedule
// with nothing installed, but its parsing is what everything else trusts, so
// the pure half is imported here and held to real record text. Same pattern as
// src/lib/capture/hookParity.test.ts.
import { parsePromises, parseReviewed, parseTests, rank, section } from "../../../scripts/app-gaps.mjs";

/** Shaped exactly like a real docs/apps/<slug>.md, wrapped lines included. */
const RECORD = `# Motion Lab

Record reviewed: 2026-12-23

## What it does

A song becomes a film.

## Requested, not built yet

- **Match the owner's ASMR reference video** — they saw a friend's video; no link yet.
  Ask for it and compare side by side.
- **Post it to a persona** — hand a finished render to Personas Studio's queue.

- A real audio library, so a song survives a refresh

## Must keep working

- The film fills the screen.

## From the code

### Tests

- \`src/lib/motion-lab/motion-lab.test.ts\`
- \`src/lib/motion-lab/worlds/worlds.test.ts\`
<!-- code:end -->
`;

describe("app-gaps record parsing", () => {
  it("reads the review date", () => {
    expect(parseReviewed(RECORD)).toBe("2026-12-23");
    expect(parseReviewed("# No date here")).toBeNull();
  });

  it("counts one promise per bullet, not one per wrapped line", () => {
    // The wrapped "Ask for it and compare side by side." line is part of the
    // first promise. Counting every `- ` line turned one promise into four,
    // which is what made an earlier count useless.
    expect(parsePromises(RECORD)).toEqual([
      "Match the owner's ASMR reference video",
      "Post it to a persona",
      "A real audio library, so a song survives a refresh",
    ]);
  });

  it("stops at the next heading, so Must keep working is never counted as a promise", () => {
    expect(parsePromises(RECORD).some((p) => p.includes("fills the screen"))).toBe(false);
  });

  it("finds no promises when the section is absent", () => {
    expect(parsePromises("# App\n\n## What it does\n\nThings.\n")).toEqual([]);
  });

  it("reads the generated Tests block and stops at its end marker", () => {
    expect(parseTests(RECORD)).toEqual([
      "src/lib/motion-lab/motion-lab.test.ts",
      "src/lib/motion-lab/worlds/worlds.test.ts",
    ]);
  });

  it("reports an empty Tests block as untested", () => {
    expect(parseTests("### Tests\n\n<!-- code:end -->\n")).toEqual([]);
  });

  it("takes a section by heading, case-insensitively", () => {
    expect(section(RECORD, "what it does").trim()).toBe("A song becomes a film.");
    expect(section(RECORD, "nothing here")).toBe("");
  });
});

describe("app-gaps ranking", () => {
  const rows = [
    { slug: "tested-and-current", unbuilt: 0, behind: 0, notests: false, norecord: false },
    { slug: "two-promises", unbuilt: 2, behind: 0, notests: false, norecord: false },
    { slug: "no-record-at-all", unbuilt: 0, behind: 0, notests: true, norecord: true },
    { slug: "untested", unbuilt: 0, behind: 0, notests: true, norecord: false },
  ];

  it("puts an app with no record at all first", () => {
    expect(rank(rows)[0].slug).toBe("no-record-at-all");
  });

  it("weighs a promise in writing above a missing test file", () => {
    const by = Object.fromEntries(rank(rows).map((r) => [r.slug, r.score]));
    expect(by["two-promises"]).toBeGreaterThan(by["untested"]);
  });

  it("scores a current, tested app at zero", () => {
    expect(rank(rows).find((r) => r.slug === "tested-and-current")?.score).toBe(0);
  });

  it("caps how far a stale record can push an app up the list", () => {
    // A record 200 edits behind is a documentation job, not 200 missing
    // features — it must never outrank a real unbuilt promise list.
    const [stale] = rank([{ slug: "stale", unbuilt: 0, behind: 200, notests: false, norecord: false }]);
    expect(stale.score).toBe(12);
  });

  it("does not mutate the rows it was given", () => {
    const input = [{ slug: "a", unbuilt: 1, behind: 0, notests: false, norecord: false }];
    rank(input);
    expect(input[0]).not.toHaveProperty("score");
  });
});
