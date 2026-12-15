import { describe, expect, it } from "vitest";
import {
  classifyOpen,
  matchOpenRouter,
  orEntriesOf,
  parseAaLeaderboard,
  parseAaSpeed,
  selectPerfRows,
  type AaRow,
} from "./perf";

// Row shapes recorded from the live leaderboard's server-rendered table
// (15 Dec 2026): name and effort share the first cell as sibling elements,
// an effort appears only for non-default evaluations, and "--" stands in
// for values AA doesn't publish.
const ROW = (vendor: string, slug: string, name: string, effort: string, rest: string[]) =>
  `<tr><td><img alt="${vendor}" src="/img/logos/x.svg"><div><span>${name}</span>${effort ? `<span>${effort}</span>` : ""}</div></td>` +
  rest.map((c) => `<td>${c}</td>`).join("") +
  `<td><a href="/models/${slug}">Model</a></td></tr>`;

const withSlugs = `<table>${[
  ROW("Anthropic", "claude-fable-5-2", "Claude Fable 5.2", "Max, Default Fallback", ["65", "$26.54", "42.4", "265.91", "1M"]),
  ROW("Meta", "muse-ember-1-1", "Muse Ember 1.1", "Max", ["41", "$0.0773", "10.0", "23.78", "1M"]),
  ROW("MiniMax", "minimax-m4", "MiniMax-M4", "Max", ["47", "$1.74", "31.6", "133.65", "1M"]),
  ROW("Google", "gemma-4-31b", "Gemma 4 31B", "Reasoning", ["4", "--", "--", "19.18", "256k"]),
  ROW("Qwen", "qwen3-8-2-4t-a95b", "Qwen3.8 2.4T A95B", "", ["--", "--", "--", "117.32", "262k"]),
  `<tr><td>Model</td><td>Intelligence</td></tr>`,
].join("")}</table>`;

describe("parseAaLeaderboard", () => {
  const rows = parseAaLeaderboard(withSlugs);

  it("reads name, vendor, slug, effort, index and economics", () => {
    const fable = rows.find((r) => r.slug === "claude-fable-5-2");
    expect(fable).toMatchObject({
      name: "Claude Fable 5.2",
      vendor: "Anthropic",
      intel: 65,
      effort: "Max, Default Fallback",
      aaCost: 26.54,
      aaTime: 42.4,
      ttfa: 265.91,
      ctx: "1M",
    });
  });

  it("turns -- cells into nulls, not zeroes", () => {
    const gemma = rows.find((r) => r.slug === "gemma-4-31b");
    expect(gemma?.intel).toBe(4);
    expect(gemma?.aaCost).toBeNull();
    expect(gemma?.aaTime).toBeNull();
    expect(gemma?.ttfa).toBe(19.18);
  });

  it("skips the header row", () => {
    expect(rows.some((r) => r.name === "Model")).toBe(false);
    expect(rows).toHaveLength(5);
  });

  it("reads an unscored row positionally — TTFA is not the index", () => {
    const qwen = rows.find((r) => r.slug === "qwen3-8-2-4t-a95b");
    expect(qwen?.intel).toBeNull();
    expect(qwen?.ttfa).toBe(117.32);
    expect(qwen?.ctx).toBe("262k");
  });
});

describe("parseAaSpeed", () => {
  it("reads the headline tok/s off a model page", () => {
    expect(parseAaSpeed("<div>Output speed <span>108 tok/s</span></div>")).toBe(108);
    expect(parseAaSpeed("<div>Output speed 347 tok/s</div>")).toBe(347);
  });

  it("returns null when the page carries no headline speed", () => {
    expect(parseAaSpeed("<div>no numbers here</div>")).toBeNull();
  });
});

describe("selectPerfRows", () => {
  const row = (slug: string, intel: number | null, aaTime: number | null): AaRow => ({
    name: slug, vendor: "", slug, intel, effort: "default", aaCost: null, aaTime, ttfa: null, ctx: "",
  });

  it("keeps the seed slugs even when they fall outside both top lists", () => {
    const rows: AaRow[] = [
      ...Array.from({ length: 40 }, (_, i) => row(`top-${i}`, 100 - i, 50)),
      row("fast-free", 5, 1),
      row("seed-keeper", 1, 99),
    ];
    const picked = selectPerfRows(rows, new Set(["seed-keeper"]));
    expect(picked.some((r) => r.slug === "fast-free")).toBe(true);
    expect(picked.some((r) => r.slug === "seed-keeper")).toBe(true);
    expect(picked.length).toBeLessThanOrEqual(54);
  });
});

describe("openRouter matching", () => {
  const entries = orEntriesOf({
    data: [
      { id: "anthropic/claude-fable-5.2", pricing: { prompt: "0.000008", completion: "0.00004" } },
      { id: "meta/muse-ember-1.1:free", pricing: { prompt: "0", completion: "0" } },
      { id: "meta/muse-ember-1.1", pricing: { prompt: "0.0000001", completion: "0.0000005" } },
      { id: "deepseek/deepseek-v4.1-flash-1017:batch", pricing: { prompt: "0.00000001", completion: "0.0000001" } },
    ],
  });

  it("converts per-token strings to per-1M dollars", () => {
    expect(entries[0]).toMatchObject({ pin: 8, pout: 40, free: false });
    expect(entries[1]).toMatchObject({ pin: 0, pout: 0, free: true });
  });

  it("matches by known id first, then unique squashed name, preferring :free", () => {
    expect(matchOpenRouter({ name: "Claude Fable 5.2", slug: "claude-fable-5-2" }, "anthropic/claude-fable-5.2", entries)?.pin).toBe(8);
    expect(matchOpenRouter({ name: "Muse Ember 1.1", slug: "muse-ember-1-1" }, undefined, entries)?.free).toBe(true);
    expect(matchOpenRouter({ name: "Unknown Model 9", slug: "unknown-model-9" }, undefined, entries)).toBeUndefined();
  });

  it("never matches a :batch variant as the headline price", () => {
    expect(matchOpenRouter({ name: "DeepSeek V4.1 Flash 1017", slug: "deepseek-v4-1-flash-1017" }, undefined, entries)).toBeUndefined();
  });
});

describe("classifyOpen", () => {
  it("defaults to paid and opens only known open-weight families", () => {
    expect(classifyOpen("Claude Fable 5.2", "Anthropic")).toBe(false);
    expect(classifyOpen("DeepSeek V4.1 Flash", "DeepSeek")).toBe(true);
    expect(classifyOpen("Muse Spark Open", "Meta")).toBe(true);
    expect(classifyOpen("Mistral Large 4", "Mistral AI")).toBe(false);
  });

  it("lets a hand-read seed verdict override the family rule", () => {
    expect(classifyOpen("Mistral Small 4", "Mistral AI", true)).toBe(true);
    expect(classifyOpen("DeepSeek X", "DeepSeek", false)).toBe(false);
  });
});
