import { describe, it, expect } from "vitest";
import { dailyPicks, distinguishPicks, assess, heldBack, dayKey, type Candidate,
  libraryCandidate,
  type LibraryFacts,
} from "./scout";
import { foldCandidates, claimedReturnPct, isVerifiedLink, eaNameOf, isEaFile, parseMessage, type RawMessage } from "./telegram";

const NOW = 1_700_000_000_000;

const cand = (o: Partial<Candidate> = {}): Candidate => ({
  id: "c1", name: "Gold Scalper Pro v3", source: "library", score: 68,
  nakedMultiple: 2, riskScore: 31, strategy: "scalper", quality: "real ticks",
  tested: true, forwardTested: false, forwardRunning: false, addedAt: NOW, ...o,
});

const msg = (o: Partial<RawMessage> = {}): RawMessage => ({
  id: "m1", group: "MT4 EA Vault", authorId: "u1", text: "", at: NOW, ...o,
});

describe("heldBack", () => {
  it("refuses anything already on a live demo", () => {
    expect(heldBack(cand({ forwardRunning: true }))).toMatch(/already/i);
  });

  it("refuses a bot that goes 20x naked, however good its rating", () => {
    expect(heldBack(cand({ score: 95, nakedMultiple: 231 }))).toMatch(/231/);
  });

  it("refuses a telegram candidate with claims but no file", () => {
    const c = cand({
      source: "telegram", tested: false, score: null,
      evidence: { group: "g", verifiedLinks: 3, screenshots: 0, posters: 4, claimedReturnPct: 40, hasFile: false, postedAt: NOW },
    });
    expect(heldBack(c)).toMatch(/no runnable file/i);
  });

  it("lets a plain unmeasured library bot through", () => {
    expect(heldBack(cand({ tested: false, score: null, nakedMultiple: null, riskScore: null }))).toBeNull();
  });
});

describe("assess", () => {
  it("sends a well-rated, never-forward-tested bot to a forward test", () => {
    const p = assess(cand(), NOW)!;
    expect(p.action).toBe("forward-test");
    expect(p.why.join(" ")).toMatch(/never been put on a live demo/i);
  });

  it("sends an unmeasured bot to a backtest instead", () => {
    const p = assess(cand({ tested: false, score: null }), NOW)!;
    expect(p.action).toBe("backtest");
  });

  it("scores a big claim DOWN, not up", () => {
    const ev = { group: "g", verifiedLinks: 1, screenshots: 0, posters: 1, hasFile: true, postedAt: NOW };
    const modest = assess(cand({ source: "telegram", evidence: { ...ev, claimedReturnPct: 30 } }), NOW)!;
    const wild = assess(cand({ source: "telegram", evidence: { ...ev, claimedReturnPct: 412 } }), NOW)!;
    expect(wild.confidence).toBeLessThan(modest.confidence);
    expect(wild.why.join(" ")).toMatch(/has not died yet/i);
  });

  it("counts a verified link far above a screenshot", () => {
    const base = { group: "g", screenshots: 0, posters: 1, claimedReturnPct: null, hasFile: true, postedAt: NOW };
    const linked = assess(cand({ source: "telegram", evidence: { ...base, verifiedLinks: 1 } }), NOW)!;
    const shot = assess(cand({ source: "telegram", evidence: { ...base, verifiedLinks: 0, screenshots: 4 } }), NOW)!;
    expect(linked.confidence).toBeGreaterThan(shot.confidence + 10);
    expect(shot.why.join(" ")).toMatch(/prove nothing/i);
  });

  it("marks down a bot measured only at low modelling quality", () => {
    const good = assess(cand({ quality: "real ticks" }), NOW)!;
    const poor = assess(cand({ quality: "control points 25%" }), NOW)!;
    expect(poor.confidence).toBeLessThan(good.confidence);
  });
});

describe("dailyPicks", () => {
  const library: Candidate[] = [
    cand({ id: "rated", score: 68 }),
    cand({ id: "fresh", score: null, tested: false, name: "Unknown EA" }),
    cand({ id: "bomb", score: 90, nakedMultiple: 231, name: "Hedge Bomb" }),
    cand({ id: "live", score: 70, forwardRunning: true, name: "Already Running" }),
  ];

  it("picks two, and never the bomb or the one already running", () => {
    const r = dailyPicks(library, NOW);
    expect(r.picks).toHaveLength(2);
    const ids = r.picks.map((p) => p.candidate.id);
    expect(ids).not.toContain("bomb");
    expect(ids).not.toContain("live");
  });

  it("says why the held-back ones were held back", () => {
    const r = dailyPicks(library, NOW);
    expect(r.held.map((h) => h.name)).toEqual(expect.arrayContaining(["Hedge Bomb", "Already Running"]));
  });

  it("gives one thing to measure and one thing to run, not two of a kind", () => {
    const r = dailyPicks(library, NOW);
    expect(new Set(r.picks.map((p) => p.action)).size).toBe(2);
  });

  it("is the same on every call for the same day, and can differ across days", () => {
    const a = dailyPicks(library, NOW);
    const b = dailyPicks(library, NOW + 1000);
    expect(a.picks.map((p) => p.candidate.id)).toEqual(b.picks.map((p) => p.candidate.id));
    expect(a.day).toBe(dayKey(NOW));
  });

  it("returns no picks rather than a bad one when everything is held back", () => {
    const r = dailyPicks([cand({ id: "bomb", nakedMultiple: 231 })], NOW);
    expect(r.picks).toHaveLength(0);
    expect(r.held).toHaveLength(1);
  });
});

describe("telegram reading", () => {
  it("knows a published account from a picture of one", () => {
    expect(isVerifiedLink("https://www.myfxbook.com/portfolio/x/123")).toBe(true);
    expect(isVerifiedLink("https://mql5.com/en/signals/99")).toBe(true);
    expect(isVerifiedLink("https://t.me/somechannel/44")).toBe(false);
    expect(isVerifiedLink("not a url")).toBe(false);
  });

  it("does not let a lookalike host pass as verified", () => {
    expect(isVerifiedLink("https://myfxbook.com.scam.ru/x")).toBe(false);
  });

  it("finds the loudest claim in several shapes", () => {
    expect(claimedReturnPct("up 412% in 3 months")).toBe(412);
    expect(claimedReturnPct("turned it 4x last week")).toBe(300);
    expect(claimedReturnPct("made 12 percent, steady")).toBe(12);
    expect(claimedReturnPct("no numbers here")).toBeNull();
  });

  it("names the EA from its attachment before its text", () => {
    expect(isEaFile("ScalperX_final_v9.ex4")).toBe(true);
    expect(eaNameOf(msg({ text: "Best EA v2 ever", files: [{ name: "ScalperX_final_v9.ex4" }] }))).toBe("ScalperX final v9");
  });

  it("ignores a message with neither a file nor a product name", () => {
    expect(parseMessage(msg({ text: "anyone here?" }))).toBeNull();
  });

  it("counts people, not messages, so one spammer is one opinion", () => {
    const folded = foldCandidates([
      msg({ id: "1", authorId: "spam", text: "500%", files: [{ name: "Grid_Pro_v1.ex4" }], photos: 1 }),
      msg({ id: "2", authorId: "spam", text: "Grid Pro v1 up 500%", photos: 1, links: ["https://myfxbook.com/p/1"] }),
      msg({ id: "3", authorId: "spam", text: "Grid Pro v1 again, 500%", photos: 1 }),
    ]);
    expect(folded).toHaveLength(1);
    expect(folded[0].evidence.posters).toBe(1);
    expect(folded[0].evidence.screenshots).toBe(3);
  });

  it("drops a message that names nothing, rather than guessing which EA it meant", () => {
    // "500%" alone cannot be attributed to any bot, and attaching it to the
    // nearest one would invent agreement that was never there.
    const folded = foldCandidates([
      msg({ id: "1", authorId: "a", files: [{ name: "Grid_Pro_v1.ex4" }] }),
      msg({ id: "2", authorId: "b", text: "500%", photos: 2 }),
    ]);
    expect(folded).toHaveLength(1);
    expect(folded[0].evidence.posters).toBe(1);
    expect(folded[0].evidence.screenshots).toBe(0);
  });

  it("merges the same EA across spellings and keeps the file's message id", () => {
    const folded = foldCandidates([
      msg({ id: "1", authorId: "a", text: "ScalperX v9 is good" }),
      msg({ id: "2", authorId: "b", files: [{ name: "Scalper_X_v9.ex4" }] }),
    ]);
    expect(folded).toHaveLength(1);
    expect(folded[0].evidence.posters).toBe(2);
    expect(folded[0].fileMessageId).toBe("2");
    expect(folded[0].evidence.hasFile).toBe(true);
  });
});

describe("dayKey timezone convention", () => {
  it("uses the UTC offset, matching startOfDay in ./live", () => {
    // 2026-12-17T02:00Z is still 2026-12-16 in New York (UTC-5).
    const twoAm = Date.UTC(2026, 11, 17, 2);
    expect(dayKey(twoAm)).toBe("2026-12-17");
    expect(dayKey(twoAm, -300)).toBe("2026-12-16");
    expect(dayKey(twoAm, 60)).toBe("2026-12-17");
  });
});

describe("libraryCandidate — the seam that once silenced the scout", () => {
  const facts = (over: Partial<LibraryFacts> = {}): LibraryFacts => ({
    id: "ea1",
    name: "Fresh drop",
    score: null,
    nakedMultiple: null,
    riskScore: null,
    strategy: null,
    quality: null,
    tested: false,
    forwardTested: false,
    forwardRunning: false,
    addedAt: Date.now(),
    ...over,
  });

  it("does not hold back an EA merely because nothing has been measured", () => {
    // The bug this exists for: rating.blocked says "Not tested yet." for every
    // fresh EA, that line was passed through as `blocked`, and the scout held
    // back a whole library of twenty and recommended nothing at all.
    const c = libraryCandidate(facts());
    expect(c.blocked).toBeUndefined();
    expect(heldBack(c)).toBeNull();
  });

  it("recommends backtesting an untested library EA", () => {
    const out = dailyPicks([libraryCandidate(facts())], Date.now());
    expect(out.held).toHaveLength(0);
    expect(out.picks).toHaveLength(1);
    expect(out.picks[0].action).toBe("backtest");
  });

  it("holds back a file that will not compile, because that one truly cannot run", () => {
    const c = libraryCandidate(facts({ compileError: "'OrderSend' - wrong parameters count" }));
    expect(heldBack(c)).toContain("Will not compile");
  });

  it("still holds back what is genuinely dangerous", () => {
    const c = libraryCandidate(facts({ tested: true, score: 70, nakedMultiple: 231 }));
    expect(heldBack(c)).toContain("231×");
  });
});

describe("distinguishPicks", () => {
  const base = (id: string, over: Partial<Candidate> = {}): Candidate => ({
    id, name: id, source: "library", score: null, tested: false,
    forwardTested: false, forwardRunning: false, addedAt: 1_000,
    nakedMultiple: null, riskScore: null, strategy: null, quality: null,
    ...over,
  });

  it("adds nothing when the two picks already read differently", () => {
    const picks = dailyPicks(
      [base("a", { score: 70, tested: true }), base("b")],
      Date.UTC(2026, 11, 17),
    ).picks;
    expect(picks).toHaveLength(2);
    // Different actions, so different openers: no extra line is needed.
    expect(picks.every((p) => !p.why.some((w) => w.startsWith("Picked over the rest")))).toBe(true);
  });

  it("separates two picks that would otherwise give the same reason", () => {
    const picks = dailyPicks(
      [
        base("a", { strategy: "scalper", addedAt: 9_000 }),
        base("b", { strategy: "grid", addedAt: 1_000 }),
      ],
      Date.UTC(2026, 11, 17),
    ).picks;
    expect(picks).toHaveLength(2);
    const texts = picks.map((p) => p.why.join(" | "));
    expect(texts[0]).not.toEqual(texts[1]);
    expect(texts.every((t) => t.includes("Picked over the rest because it is"))).toBe(true);
  });

  it("leads with what sets the pick apart, and keeps every measured reason", () => {
    const picks = dailyPicks([base("a", { strategy: "scalper" }), base("b", { strategy: "grid" })], 0).picks;
    for (const p of picks) {
      // The distinguishing line is FIRST: buried under a sentence both cards
      // share, a difference is one nobody reads.
      expect(p.why[0]).toMatch(/^Picked over the rest because it is /);
      // and nothing measured was edited or dropped to make room for it.
      expect(p.why).toContain(
        "Nothing measured yet, and nothing about it rules it out. One out-of-sample run settles it.",
      );
    }
  });

  it("leaves a single pick alone", () => {
    expect(distinguishPicks([]).length).toBe(0);
    const one = dailyPicks([base("a")], 0).picks;
    expect(distinguishPicks(one)).toEqual(one);
  });
});
