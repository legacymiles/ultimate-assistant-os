import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { adopt, intake, intakeText, type IntakeItem } from "./intake";
import type { SourceAnalysis } from "./analyze";

/**
 * The real MT4 tester report EA Lab is tested against. Using the same fixture
 * on purpose: if the two apps ever disagree about what a report says, one of
 * these suites breaks.
 */
const REPORT_HTML = readFileSync(
  join(process.cwd(), "src/lib/ea-lab/__fixtures__/mt4-report.htm"),
);

const SOURCE = `#property description "Grid Recovery EA"
extern double Lots       = 0.01;
extern double Multiplier = 1.8;
extern int    PipStep    = 250;
int MagicNumber = 77;

void Trail()
{
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != MagicNumber) continue;
      double want = Bid - 120 * Point;
      OrderModify(OrderTicket(), OrderOpenPrice(), want, 0, 0, clrNONE);
   }
}

void OnTick()
{
   OrderSend(Symbol(), OP_BUY, Lots * Multiplier, Ask, 3, Ask - 400 * Point, 0, "", MagicNumber);
   Trail();
}
`;

/** Build a File the way a browser would hand one to the drop handler. */
function file(name: string, body: string | Uint8Array, type = "text/plain"): File {
  return new File([body as BlobPart], name, { type });
}

describe("intake — routing a dropped file", () => {
  it("reads .mq4 as source and analyses it", async () => {
    const item = await intake(file("GridRecovery.mq4", SOURCE));
    expect(item.kind).toBe("source");
    const s = item as SourceAnalysis;
    expect(s.declaredName).toBe("Grid Recovery EA");
    expect(s.strategy).toBe("martingale");
    expect(s.features.length).toBeGreaterThan(2);
  });

  it("parses a real MetaTrader .htm report into measured numbers", async () => {
    const item = await intake(file("report.htm", REPORT_HTML, "text/html"));
    expect(item.kind).toBe("report");
    if (item.kind !== "report") return;
    expect(item.report.trades.length).toBeGreaterThan(0);
    expect(Number.isFinite(item.report.metrics.maxDrawdownPct)).toBe(true);
    expect(item.report.metrics.trades).toBeGreaterThan(0);
    // The figure no MetaTrader report prints, reconstructed from the book.
    expect(item.exposure.maxNakedLots).toBeGreaterThanOrEqual(0);
  });

  it("says plainly that an .ex4 cannot be read, rather than guessing", async () => {
    const item = await intake(file("Secret.ex4", new Uint8Array([0, 1, 2, 3])));
    expect(item.kind).toBe("binary");
  });

  it("refuses a file too large to read in the browser", async () => {
    const big = new Uint8Array(9 * 1024 * 1024);
    const item = await intake(file("huge.mq4", big));
    expect(item.kind).toBe("unsupported");
    if (item.kind === "unsupported") expect(item.why).toContain("larger than");
  });

  it("explains an unknown extension instead of failing silently", async () => {
    const item = await intake(file("notes.docx", "x"));
    expect(item.kind).toBe("unsupported");
  });
});

describe("intakeText — pasting the code instead of dropping a file", () => {
  it("reaches the same analyzer as a dropped file", () => {
    const item = intakeText(SOURCE);
    expect(item.kind).toBe("source");
    const s = item as SourceAnalysis;
    expect(s.strategy).toBe("martingale");
    expect(s.features.length).toBeGreaterThan(2);
  });

  it("calls pasted code MQL4 by default", () => {
    expect((intakeText(SOURCE) as SourceAnalysis).lang).toBe("mql4");
  });

  it("recognises MQL5 by what only MQL5 has", () => {
    const mql5 = `#include <Trade/Trade.mqh>
      CTrade trade;
      void OnTick() { trade.Buy(0.1); }`;
    expect((intakeText(mql5) as SourceAnalysis).lang).toBe("mql5");
  });

  it("routes a pasted tester report to the report parser", () => {
    const item = intakeText(REPORT_HTML.toString("utf8"));
    expect(item.kind).toBe("report");
    if (item.kind === "report") expect(item.report.metrics.trades).toBeGreaterThan(0);
  });

  it("asks for the whole file rather than analysing a fragment", () => {
    const item = intakeText("double x = 1;");
    expect(item.kind).toBe("unsupported");
    if (item.kind === "unsupported") expect(item.why).toContain("whole file");
  });

  it("uses a name hint for the record, minus any extension", () => {
    const s = intakeText(SOURCE, "MyGrid.mq4") as SourceAnalysis;
    expect(s.fileName).toBe("MyGrid.mq4");
  });

  it("adopts a pasted EA exactly as a dropped one does", () => {
    const { bot, features } = adopt([intakeText(SOURCE)]);
    expect(bot.name).toBe("Grid Recovery EA");
    expect(features.length).toBeGreaterThan(0);
  });
});

describe("adopt — turning findings into records", () => {
  it("names the bot from the source's own #property, not the filename", async () => {
    const items = [await intake(file("whatever.mq4", SOURCE))];
    expect(adopt(items).bot.name).toBe("Grid Recovery EA");
  });

  it("lets an explicit name win over the detected one", async () => {
    const items = [await intake(file("whatever.mq4", SOURCE))];
    expect(adopt(items, { name: "My Grid" }).bot.name).toBe("My Grid");
  });

  it("files the bot by family and carries the tells into its weakness", async () => {
    const { bot } = adopt([await intake(file("g.mq4", SOURCE))]);
    expect(bot.strategy).toBe("martingale");
    expect(bot.weakness.length).toBeGreaterThan(10);
    expect(bot.sourceRisk).toBeGreaterThan(0);
    expect(bot.tells?.length).toBeGreaterThan(0);
  });

  it("keeps only the features that were ticked", async () => {
    const items = [await intake(file("g.mq4", SOURCE))];
    const all = adopt(items).features.length;
    const some = adopt(items, { keepFeatureIds: ["trailing-stop"] }).features;
    expect(all).toBeGreaterThan(1);
    expect(some).toHaveLength(1);
    expect(some[0].title).toBe("Trailing stop");
  });

  it("gives every adopted feature a unique id and the evidence in its spec", async () => {
    const { features } = adopt([await intake(file("g.mq4", SOURCE))]);
    expect(new Set(features.map((f) => f.id)).size).toBe(features.length);
    for (const f of features) {
      expect(f.spec).toContain("line ");
      expect(f.takenFrom).toContain("Grid Recovery EA");
      expect(f.code.length).toBeGreaterThan(0);
    }
  });

  it("links every adopted feature to the bot it came out of", async () => {
    const { bot, features } = adopt([await intake(file("g.mq4", SOURCE))]);
    for (const f of features) expect(bot.featureIds).toContain(f.id);
  });

  it("marks features as tested only when a report was dropped too", async () => {
    const srcOnly = adopt([await intake(file("g.mq4", SOURCE))]);
    expect(srcOnly.features.every((f) => f.proven === "unproven")).toBe(true);

    const both = adopt([
      await intake(file("g.mq4", SOURCE)),
      await intake(file("r.htm", REPORT_HTML, "text/html")),
    ]);
    expect(both.features.every((f) => f.proven === "tested")).toBe(true);
    expect(both.bot.metrics?.trades).toBeGreaterThan(0);
    expect(both.bot.status).toBe("testing");
  });

  it("does not overwrite what the owner already wrote on an existing bot", async () => {
    const existing = adopt([await intake(file("g.mq4", SOURCE))]).bot;
    const edited = { ...existing, how: "My own words", weakness: "My own weakness" };
    const again = adopt([await intake(file("g.mq4", SOURCE))], { existing: edited });
    expect(again.bot.how).toBe("My own words");
    expect(again.bot.weakness).toBe("My own weakness");
    expect(again.bot.id).toBe(existing.id);
  });

  it("survives an intake that found nothing usable", () => {
    const items: IntakeItem[] = [{ kind: "unsupported", fileName: "x.docx", why: "no" }];
    const { bot, features } = adopt(items);
    expect(features).toEqual([]);
    expect(bot.name).toBe("Untitled EA");
  });
});
