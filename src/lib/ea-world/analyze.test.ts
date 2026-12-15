import { describe, expect, it } from "vitest";
import { analyzeSource } from "./analyze";

/** A small but realistic martingale grid — the thing the page exists to catch. */
const MARTINGALE = `//+------------------------------------------------------------------+
//| Recovery Pro EA  — buy the dip, double down, never lose           |
//+------------------------------------------------------------------+
#property copyright "Recovery Pro"
extern double  Lots          = 0.01;
extern double  Multiplier    = 2.0;
extern int     PipStep       = 300;
extern int     TakeProfit    = 60;

double NextLot(double last)
{
   double lot = last * Multiplier;
   return(NormalizeDouble(lot, 2));
}

void OnTick()
{
   if(OrdersTotal() == 0)
      OrderSend(Symbol(), OP_BUY, Lots, Ask, 3, 0, Ask + TakeProfit * Point);
   else
      OrderSend(Symbol(), OP_BUY, NextLot(Lots), Ask, 3, 0, 0);
}
`;

/** A careful EA: stops, stop levels, magic, spread, errors. */
const CAREFUL = `#property description "Disciplined Trend EA"
input int    MagicNumber   = 2026;
input int    MaxSpread     = 25;
input int    StopLoss      = 400;
input int    TrailPoints   = 120;
input int    MaxOrders     = 3;

int StopLevelPoints() { return((int)MarketInfo(Symbol(), MODE_STOPLEVEL)); }

bool Gate()
{
   if((Ask - Bid) / Point > MaxSpread) return(false);
   if(IsTradeContextBusy()) { Sleep(50); return(false); }
   return(true);
}

void Trail()
{
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != MagicNumber) continue;
      double want = Bid - TrailPoints * Point;
      if(!OrderModify(OrderTicket(), OrderOpenPrice(), want, OrderTakeProfit(), 0, clrNONE))
         Print("modify failed ", GetLastError());
   }
}

void OnTick()
{
   if(!Gate()) return;
   double ma = iMA(Symbol(), PERIOD_H1, 50, 0, MODE_EMA, PRICE_CLOSE, 0);
   double atr = iATR(Symbol(), PERIOD_H1, 14, 0);
   if(Bid > ma)
      OrderSend(Symbol(), OP_BUY, 0.1, Ask, 3, Ask - StopLoss * Point, 0, "", MagicNumber);
   Trail();
}
`;

const PANEL = `// A lot size calculator panel. Draws buttons, never trades.
input double RiskPercent = 1.0;
void OnInit() { ObjectCreate(0, "btn", OBJ_BUTTON, 0, 0, 0); }
double Size() { return(AccountEquity() * RiskPercent / 100.0 / 400.0); }
`;

describe("analyzeSource — what is this?", () => {
  it("files a doubling EA as martingale, whatever else it reads", () => {
    const a = analyzeSource("RecoveryPro.mq4", MARTINGALE);
    expect(a.strategy).toBe("martingale");
    expect(a.confidence).toBeGreaterThan(0.7);
  });

  it("files a careful trend EA as trend, not as martingale", () => {
    const a = analyzeSource("Trend.mq4", CAREFUL);
    expect(a.strategy).toBe("trend");
  });

  it("spots a both-side book even when the hedge call is named OpenHedge()", () => {
    // The real case this was found on: HeartbeatFVG v3 holds buys and sells at
    // once and was being filed as a trend bot, because the detector wanted a
    // function literally called Hedge().
    const src = `int OpenHedge(int type) { return(OrderSend(Symbol(), OP_SELL, 0.1, Bid, 3, 0, 0)); }
      void Go() { OrderSend(Symbol(), OP_BUY, 0.1, Ask, 3, 0, 0); OpenHedge(OP_SELL); }`;
    const a = analyzeSource("Heartbeat.mq4", src);
    expect(a.features.map((f) => f.id)).toContain("hedging");
    expect(a.strategy).toBe("hedge-recovery");
  });

  it("does not call every EA that mentions both order types a hedger", () => {
    const src = `void Go() {
        if(up) OrderSend(Symbol(), OP_BUY, 0.1, Ask, 3, 0, 0);
        else   OrderSend(Symbol(), OP_SELL, 0.1, Bid, 3, 0, 0);
      }`;
    expect(analyzeSource("either.mq4", src).features.map((f) => f.id)).not.toContain("hedging");
  });

  it("files something that never sends an order as a panel", () => {
    const a = analyzeSource("Calc.mq4", PANEL);
    expect(a.strategy).toBe("manual-tool");
    expect(a.notes.join(" ")).toContain("not an autonomous strategy");
  });

  it("reads the declared name out of #property, not just the filename", () => {
    expect(analyzeSource("x.mq4", CAREFUL).declaredName).toBe("Disciplined Trend EA");
    expect(analyzeSource("Weird Name.mq4", PANEL).declaredName).toBe("Weird Name");
  });

  it("never offers a copyright notice as the EA's name", () => {
    // HeartbeatFVG v3 has `#property copyright "Copyright 2026"` and the
    // record was being titled that. The filename the owner chose is better.
    const src = `#property copyright "Copyright 2026"
void OnTick(){ OrderSend(Symbol(),OP_BUY,0.1,Ask,3,0,0); }`;
    expect(analyzeSource("HeartbeatFVG_v3.mq4", src).declaredName).toBe("HeartbeatFVG_v3");

    const notice = `#property description "Copyright 2026 Someone"
void OnTick(){}`;
    expect(analyzeSource("RealName.mq4", notice).declaredName).toBe("RealName");
  });

  it("lists the inputs with their defaults", () => {
    const a = analyzeSource("RecoveryPro.mq4", MARTINGALE);
    expect(a.inputs.find((i) => i.name === "Multiplier")?.value).toBe("2.0");
    expect(a.inputs).toHaveLength(4);
  });
});

describe("analyzeSource — what will kill it?", () => {
  it("scores a stopless doubling grid far above a careful EA", () => {
    const bad = analyzeSource("RecoveryPro.mq4", MARTINGALE).riskScore;
    const good = analyzeSource("Trend.mq4", CAREFUL).riskScore;
    expect(bad).toBeGreaterThan(60);
    expect(good).toBeLessThan(25);
    expect(bad).toBeGreaterThan(good);
  });

  it("names the doubling and the missing stop, each with a reason", () => {
    const tells = analyzeSource("RecoveryPro.mq4", MARTINGALE).tells;
    const ids = tells.map((t) => t.id);
    expect(ids).toContain("martingale-sizing");
    expect(ids).toContain("no-magic");
    for (const t of tells) expect(t.why.length).toBeGreaterThan(20);
  });

  it("quotes real lines for a tell it can point at", () => {
    const src = MARTINGALE.split("\n");
    const tell = analyzeSource("RecoveryPro.mq4", MARTINGALE).tells.find(
      (t) => t.id === "martingale-sizing",
    );
    expect(tell).toBeDefined();
    // The multiplication itself has to be among what it shows you — a tell
    // that only quotes a function name is an accusation, not evidence.
    expect(tell!.evidence.map((e) => e.text).join("\n")).toContain("Multiplier");
    // And every quote must be a line that is genuinely in the file, at the
    // line number given, or the "jump to it" affordance lies.
    for (const e of tell!.evidence) {
      expect(e.line).toBeGreaterThan(0);
      expect(src[e.line - 1].trim()).toContain(e.text.slice(0, 20));
    }
  });

  it("does not score a file that never trades as dangerous", () => {
    // A 21-line lot calculator was coming back "Extreme" because it has no
    // stop, no magic number and no spread check — none of which it needs. A
    // risk score that cries wolf on a panel is one nobody reads on an EA.
    const a = analyzeSource("Calc.mq4", PANEL);
    expect(a.riskScore).toBe(0);
    expect(a.tells).toEqual([]);
  });

  it("still names a hazard it can SEE, even in a file that does not trade", () => {
    // Absence is excused for a non-trading file; evidence is not.
    const src = `double NextLot(double last) { return(last * Multiplier); }`;
    const a = analyzeSource("helper.mq4", src);
    expect(a.tells.map((t) => t.id)).toContain("martingale-sizing");
  });

  it("caps the score at 100 so a truly bad file cannot overflow the meter", () => {
    expect(analyzeSource("awful.mq4", "void OnTick(){ OrderSend(Symbol(),OP_BUY,Lots*Multiplier,Ask,3,0,0); }").riskScore)
      .toBeLessThanOrEqual(100);
  });
});

describe("analyzeSource — what is worth stealing?", () => {
  it("finds the mechanics in a careful EA and ranks the best first", () => {
    const a = analyzeSource("Trend.mq4", CAREFUL);
    const ids = a.features.map((f) => f.id);
    expect(ids).toContain("trailing-stop");
    expect(ids).toContain("stop-level-clamp");
    expect(ids).toContain("spread-filter");
    expect(ids).toContain("magic-number");
    expect(ids).toContain("max-orders-cap");
    // Ranked by steal value, highest first.
    const values = a.features.map((f) => f.stealValue);
    expect([...values].sort((x, y) => y - x)).toEqual(values);
  });

  it("marks a martingale as a hazard even though it is a real mechanic", () => {
    const f = analyzeSource("RecoveryPro.mq4", MARTINGALE).features.find((x) => x.id === "martingale");
    expect(f?.risk).toBe("hazard");
    expect(f?.stealValue).toBeLessThanOrEqual(2);
  });

  it("pulls out a compiling block, not three orphan lines", () => {
    const f = analyzeSource("Trend.mq4", CAREFUL).features.find((x) => x.id === "trailing-stop");
    expect(f?.code).toContain("void Trail()");
    expect(f?.code.trimEnd().endsWith("}")).toBe(true);
  });

  it("does not report a trailing ENTRY when no pending orders exist", () => {
    const ids = analyzeSource("Trend.mq4", CAREFUL).features.map((f) => f.id);
    expect(ids).toContain("trailing-stop");
    expect(ids).not.toContain("trailing-entry");
  });

  it("reports the indicators it actually calls", () => {
    expect(analyzeSource("Trend.mq4", CAREFUL).indicators.sort()).toEqual(["iATR", "iMA"]);
    expect(analyzeSource("RecoveryPro.mq4", MARTINGALE).indicators).toEqual([]);
  });
});

describe("analyzeSource — it must not be fooled by prose", () => {
  it("ignores patterns that only appear in comments", () => {
    const src = `// This EA uses no martingale: Lots * Multiplier is never done here.
      /* and we never touch MODE_STOPLEVEL either */
      void OnTick() { OrderSend(Symbol(), OP_BUY, 0.1, Ask, 3, Ask - 100 * Point, 0); }`;
    const a = analyzeSource("honest.mq4", src);
    expect(a.features.map((f) => f.id)).not.toContain("martingale");
    expect(a.features.map((f) => f.id)).not.toContain("stop-level-clamp");
    expect(a.tells.map((t) => t.id)).not.toContain("martingale-sizing");
  });

  it("ignores patterns that only appear in string literals", () => {
    const src = `void OnTick() { Print("Lots *= Multiplier would be a martingale"); OrderSend(Symbol(),OP_BUY,0.1,Ask,3,0,0); }`;
    expect(analyzeSource("s.mq4", src).features.map((f) => f.id)).not.toContain("martingale");
  });

  it("survives an empty file without throwing", () => {
    const a = analyzeSource("empty.mq4", "");
    expect(a.features).toEqual([]);
    expect(a.strategy).toBe("manual-tool");
    expect(a.notes.length).toBeGreaterThan(0);
  });
});
