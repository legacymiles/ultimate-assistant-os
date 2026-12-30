// ---------------------------------------------------------------------------
// The brief a note actually sends to the builder.
//
// This text is the whole build: the thread has no Jarvis connector and no
// queue, so anything the brief does not say is said to nobody. The four things
// held here are the four that, missing, each produced a build that ran and
// changed nothing — the wrong base, a record nobody updated, a finish nobody
// could read, and features the owner had already turned down coming back.
// ---------------------------------------------------------------------------

import { describe, expect, it, vi } from "vitest";
import { addFeatures, draftFor, setFeature, withText, type DraftFeature } from "./draft";

// build.ts reaches the PC helper the moment it is imported for real; these
// four are all it touches at module scope.
vi.mock("@/lib/new-jarvis/bridge", () => ({
  BridgeError: class extends Error {},
  call: vi.fn(),
  knownFolder: () => "C:\\repo",
  probe: vi.fn(),
}));
vi.mock("@/lib/new-jarvis/harness/choice", () => ({ bestHarness: async () => "claude" }));
vi.mock("@/lib/new-jarvis/harness/worktreeBase", () => ({ standOnMain: vi.fn() }));
vi.mock("@/lib/new-jarvis/trust", () => ({ readTrust: () => "trusted" }));
vi.mock("@/lib/new-jarvis/useChatModel", () => ({ readChatModel: () => "" }));

const { buildTitle, noteBrief } = await import("./build");

const APP = { slug: "baby-no-scroll", title: "Baby No Scroll", path: "/apps/baby-no-scroll" };
const TARGET = { noteTitle: "Improve my baby app", app: APP };

const feature = (title: string): DraftFeature => ({
  id: `id-${title}`,
  title,
  why: "because",
  impact: 2,
  effort: "M",
  state: "offered",
  source: "agent",
});

const draft = () => draftFor({ text: "Make Baby No Scroll easier for a toddler to hold." });

describe("noteBrief", () => {
  it("carries the request the owner can see on the card", () => {
    expect(noteBrief(TARGET, draft())).toContain("Make Baby No Scroll easier for a toddler to hold.");
  });

  it("says the worktree is already on shipped main and must not be moved", () => {
    const out = noteBrief(TARGET, draft());
    expect(out).toContain("ALREADY reset to `origin/main`");
    expect(out).toContain("Do not rebase, reset, merge or fetch anything before you start");
  });

  it("protects the other checkout's packages", () => {
    expect(noteBrief(TARGET, draft())).toContain("never run `npm install` in this folder");
  });

  it("asks for the app's record to be read and updated with the change", () => {
    const out = noteBrief(TARGET, draft());
    expect(out).toContain("docs/apps/baby-no-scroll.md");
    expect(out).toContain("npm run apps:records");
  });

  it("holds the build to the owner's standard, not a generic one", () => {
    const out = noteBrief(TARGET, draft());
    expect(out).toContain("Obvious Features Law");
    expect(out).toContain("phone-first");
    expect(out).toContain("plain-English errors");
  });

  it("tells it to say everything in its last message, because nobody reads anywhere else", () => {
    const out = noteBrief(TARGET, draft());
    expect(out).toContain("no Jarvis connector and no queue");
  });

  it("never asks the builder to publish, which its sandbox cannot do", () => {
    const out = noteBrief(TARGET, draft());
    expect(out).toContain("NEVER commit, push");
    expect(out).toContain("READY: <what changed");
    expect(out).toContain("<checks_failed>");
    expect(out).not.toMatch(/gh pr|git push|--squash|same commit|push the branch|PR: </i);
  });

  it("names the app's own page to check", () => {
    expect(noteBrief(TARGET, draft())).toContain("on /apps/baby-no-scroll.");
  });

  it("works with no app named, without writing a broken record path", () => {
    const out = noteBrief({ noteTitle: "An idea" }, draft());
    expect(out).not.toContain("docs/apps/<slug>.md");
    expect(out).not.toContain("undefined");
  });

  it("carries the accepted features and names the declined ones", () => {
    let d = addFeatures(draft(), [feature("Child lock"), feature("Ads")]);
    d = setFeature(d, "id-Child lock", "in");
    d = setFeature(d, "id-Ads", "out");
    const out = noteBrief(TARGET, d);
    expect(out).toContain("1. Child lock — because");
    expect(out).toContain("<do_not_build>");
    expect(out).toContain("- Ads");
  });

  it("never loses the owner's own words, however far the draft was taken", () => {
    const d = withText(draft(), "<goal>A calmer baby app</goal>", "enhanced");
    expect(noteBrief(TARGET, d)).toContain("Make Baby No Scroll easier for a toddler to hold.");
  });
});

describe("buildTitle", () => {
  it("leads with the app, so a list of threads is readable", () => {
    expect(buildTitle(TARGET, draft())).toBe("Baby No Scroll: Make Baby No Scroll easier for a toddler to hold");
  });

  it("falls back to the note's title when the draft starts blank", () => {
    expect(buildTitle({ noteTitle: "Improve my baby app" }, draftFor({ text: "" }))).toBe("Improve my baby app");
  });

  it("stays short enough to show", () => {
    const long = draftFor({ text: "x".repeat(400) });
    expect(buildTitle(TARGET, long).length).toBeLessThanOrEqual(64);
  });

  it("drops a leading bullet or heading mark", () => {
    expect(buildTitle({ noteTitle: "n" }, draftFor({ text: "- bigger buttons" }))).toBe("bigger buttons");
  });
});
