import { describe, expect, it } from "vitest";
import { collectWebsites } from "./collect";
import { moneySourcesFrom } from "./money";
import { tradingSources } from "./trading";
import type { Board } from "@/lib/money-agents/types";

const board = (agents: unknown[]) => ({ version: 1, agents, items: [], payouts: [] }) as unknown as Board;

describe("Money Agent Studio and Trading Studio as website sources", () => {
  it("reads the campaign page, its content and the clip sources", () => {
    const out = moneySourcesFrom(
      board([
        {
          id: "a1",
          name: "Clipper",
          updatedAt: "2026-12-16",
          sources: ["https://youtube.com/@somepodcast"],
          campaign: { url: "https://whop.com/campaign", contentUrls: ["https://drive.google.com/x"] },
        },
      ]),
    );
    expect(out.map((s) => s.what)).toEqual(["Campaign", "Campaign content", "Clips from"]);
    const rows = collectWebsites({ money: out });
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.saved)).toBe(true);
  });

  it("does not throw on an empty board or an agent with no campaign", () => {
    expect(moneySourcesFrom(null)).toEqual([]);
    expect(moneySourcesFrom(board([{ id: "a", name: "x", sources: [], campaign: null }]))).toEqual([]);
  });

  it("puts each trading tool in the library, and never a localhost address", () => {
    const rows = collectWebsites({ trading: tradingSources() });
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.url.startsWith("https://github.com/"))).toBe(true);
    expect(rows[0].sources[0].label).toBe("Trading Studio");
  });
});
