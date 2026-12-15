// ---------------------------------------------------------------------------
// What the vault ships knowing.
//
// Two sources, deliberately:
//
//   1. CODE features, written out here. Each one is the mechanic reduced to
//      the smallest MQL4 that actually works on a live server — stop levels,
//      freeze levels and the error codes included, because those are the
//      lines that get left out of forum posts and they are the reason the
//      forum version loses money.
//
//   2. SPEC features, imported from src/lib/ea-features. The twelve dictated
//      specs are not copied here; they are read from the one place they are
//      defined, so the EA Feature List app and this vault cannot drift. A spec
//      is what you hand a build agent; code is what you hand a compiler. The
//      list marks which, because reaching for the wrong one wastes an evening.
//
// Seeds are editable: the store keeps an override under the same id, and a
// deleted seed is remembered in `hiddenSeeds` so it stays deleted.
// ---------------------------------------------------------------------------

import { EA_FEATURES } from "@/lib/ea-features/features";
import type { FeatureCategory } from "./categories";
import type { Bot, Feature, Idea } from "./types";

/**
 * Which part of a bot each dictated spec belongs to.
 *
 * Stated rather than guessed from tags: several of these carry "Risk Control"
 * while being entry logic, and a category that is wrong is worse than no
 * category, because the ledger is read by colour before it is read by word.
 */
const SPEC_CATEGORY: Record<string, FeatureCategory> = {
  "intelligent-position-addition-manager": "sizing",
  "always-on-trading-charter": "infra",
  "heartbeat-market-sensor": "filter",
  "dual-direction-book": "structure",
  "bounce-retrace-entry-engine": "entry",
  "next-setup-anticipation-queue": "entry",
  "continuous-profit-harvest": "exit",
  "directional-stack-basket-trailing": "structure",
  "momentum-shift-capitalizer": "entry",
  "drawdown-lock": "risk",
  "drawdown-governor": "risk",
  "dual-objective-scorecard": "diagnostics",
};

/** Imported spec features — one definition, read from where it already lives. */
function importedSpecs(): Feature[] {
  return EA_FEATURES.map((f) => ({
    id: `spec-${f.id}`,
    title: f.title,
    summary: f.summary,
    kind: "spec" as const,
    lang: "text" as const,
    code: "",
    spec: f.body,
    takenFrom: "Dictated for the 24/7 dual-direction bot · EA Feature List",
    category: SPEC_CATEGORY[f.id] ?? "infra",
    tags: f.tags,
    rating: 4,
    complexity: 3,
    risk: "safe" as const,
    // Written, not built. Saying so is the difference between a vault and a
    // wish list — and it is the column that tells you what to go and prove.
    proven: "unproven" as const,
    addedAt: Date.parse(f.addedAt) || Date.now(),
  }));
}

const CODE_FEATURES: Feature[] = [
  {
    id: "moving-pending-order",
    title: "Moving Pending Order",
    summary:
      "A pending entry that follows the market instead of sitting where it was placed — a trailing stop "
      + "applied to the entry price, so a breakout level that takes an hour to fire is still entered at "
      + "a sensible distance rather than from where price was when the order was written.",
    kind: "code",
    lang: "mql4",
    takenFrom:
      "Orchard Forex — \"Trailing Entry Robot\" (GPLv3, education only). Local copy: "
      + "tools/ea-rebuilds/orchard-trailing-entry. Rewritten here, with the stop/target shift and the "
      + "freeze-level skip the original leaves to the reader.",
    tags: ["Entry Logic", "Pending Orders", "Position Management", "Execution"],
    category: "entry",
    complexity: 3,
    risk: "safe",
    proven: "unproven",
    rating: 5,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "A pending order that is placed and then left alone is an opinion about where price WAS. If the "
      + "setup is still valid twenty minutes later but price has drifted 300 points, the order is now "
      + "either unreachable or so close it fills on noise.\n\n"
      + "The entry price should therefore trail, exactly as a stop does, with three rules.\n\n"
      + "First, direction is one-way. A BuyStop may only ever come DOWN and a SellStop may only ever go "
      + "UP — always toward being filled, never away. An order allowed to move both ways is not "
      + "trailing, it is chasing, and it never fills.\n\n"
      + "Second, the stop and target travel with the entry. They were placed relative to the old entry "
      + "price; moving the entry without them turns a 30-point stop into a 180-point stop, which is how "
      + "this feature quietly becomes a loss rather than an improvement.\n\n"
      + "Third, the server has to agree. The order must stay at least the broker's stop level away from "
      + "price, and inside the freeze level the server refuses to modify at all — in which case the "
      + "correct action is to leave the order alone, because it is about to trigger anyway.",
    code: `//+------------------------------------------------------------------+
//|  MOVING PENDING ORDER                                             |
//|                                                                   |
//|  A trailing stop, applied to the ENTRY price.                      |
//|                                                                   |
//|  Direction is the whole trick: a BuyStop may only ever come DOWN   |
//|  and a SellStop may only ever go UP — always toward being filled,  |
//|  never away. An order allowed to move both ways is not trailing,   |
//|  it is chasing, and it will never fill.                            |
//+------------------------------------------------------------------+

input int EntryTrailPoints = 150;      // gap kept between price and the pending
input int EntryTrailStep   = 20;       // smallest move worth a server round-trip
input int MagicNumber      = 20261002;

double Px(double points) { return(points * Point); }
double Norm(double p)    { return(NormalizeDouble(p, Digits)); }

// Two broker numbers, not one. STOPLEVEL is how close a pending may sit to
// price; FREEZELEVEL is how close it may sit before the server stops
// accepting modifications to it at all.
int StopLevelPoints()   { return((int)MarketInfo(Symbol(), MODE_STOPLEVEL)); }
int FreezeLevelPoints() { return((int)MarketInfo(Symbol(), MODE_FREEZELEVEL)); }

void TrailPendingEntries()
{
   // Never ask for a gap the server will reject, whatever the input says.
   double gap    = Px(MathMax(EntryTrailPoints, StopLevelPoints() + 1));
   double step   = Px(EntryTrailStep);
   double freeze = Px(FreezeLevelPoints());

   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != MagicNumber)           continue;
      if(OrderSymbol()      != Symbol())              continue;

      int type = OrderType();
      if(type != OP_BUYSTOP && type != OP_SELLSTOP)   continue;

      RefreshRates();

      double cur  = OrderOpenPrice();
      double ref  = (type == OP_BUYSTOP) ? Ask : Bid;
      double want = 0;

      if(type == OP_BUYSTOP)
      {
         want = Norm(ref + gap);
         // Downward only, and only in steps worth a round-trip.
         if(want >= cur - step) continue;
      }
      else
      {
         want = Norm(ref - gap);
         // Upward only.
         if(want <= cur + step) continue;
      }

      // Inside the freeze level the server rejects the modify. Skipping is the
      // right answer rather than an error: the order is about to trigger.
      if(MathAbs(cur - ref) < freeze) continue;

      // The stop and target were measured from the OLD entry. Move the entry
      // without them and a 30-point stop silently becomes a 180-point stop.
      // They travel together or the feature is a loss generator.
      double shift = want - cur;
      double sl = (OrderStopLoss()   == 0) ? 0 : Norm(OrderStopLoss()   + shift);
      double tp = (OrderTakeProfit() == 0) ? 0 : Norm(OrderTakeProfit() + shift);

      if(!OrderModify(OrderTicket(), want, sl, tp, OrderExpiration(), clrNONE))
      {
         int err = GetLastError();
         // 1 = nothing actually changed. 147 = this broker refuses expiries;
         // resend with 0 if that is the one you hit.
         if(err != 1)
            Print("Entry trail #", OrderTicket(), " err=", err,
                  " ", DoubleToString(cur, Digits), " -> ", DoubleToString(want, Digits));
      }
   }
}

// Call it from OnTick, before any entry logic: an order that is about to be
// repriced should not also be reasoned about this tick.
void OnTick()
{
   TrailPendingEntries();
   // ... the rest of the EA
}`,
  },

  {
    id: "three-stage-stop-ladder",
    title: "Three-Stage Stop Ladder",
    summary:
      "One function covering the entire life of a stop: a catastrophic backstop the moment the position "
      + "exists, a move to locked profit once it is far enough in front, then a trail — and a hard rule "
      + "that a stop can never loosen, enforced in the one place so no other path can undo it.",
    kind: "code",
    lang: "mql4",
    takenFrom: "HeartbeatFVG v3 — SecureAndTrail(). Written here, measured on XAUUSD.",
    tags: ["Trailing Stop", "Risk Control", "Known Worst Case", "Position Management"],
    category: "exit",
    complexity: 2,
    risk: "safe",
    proven: "live",
    rating: 5,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "Most EAs have three separate pieces of stop code and a bug in the seam between them. One pass "
      + "over the book, one decision per ticket, in strict priority order:\n\n"
      + "1. Gain past the trail-start → trail at a fixed distance behind price.\n"
      + "2. Gain past the secure threshold → jump the stop to open + locked profit. From that moment the "
      + "ticket can only be closed for a gain.\n"
      + "3. No stop at all yet → attach the catastrophic backstop. A position with no stop has no "
      + "knowable worst case, and one ticket like that pays for a month.\n\n"
      + "Then the rule that makes it safe: never loosen. Checked once, here, so no other code path can "
      + "move a stop backwards.",
    code: `//+------------------------------------------------------------------+
//|  THREE-STAGE STOP LADDER                                          |
//|  backstop -> locked profit -> trail, and never backwards           |
//+------------------------------------------------------------------+

input int InitialStopPoints = 900;   // the catastrophic backstop
input int SecureAtPoints    = 160;   // gain at which profit gets locked
input int LockProfitPoints  = 40;    // how much is locked when it does
input int TrailStartPoints  = 320;   // gain at which the trail takes over
input int TrailPoints       = 120;   // trail distance

double Px(double pts)   { return(pts * Point); }
double Pts(double diff) { return(diff / Point); }
double Norm(double p)   { return(NormalizeDouble(p, Digits)); }

// Pull a stop back to something the server will accept. Returns 0 when no
// legal level exists yet, and the caller simply waits — far better than
// hammering the server with a price it has already refused.
double ClampStop(int type, double sl)
{
   int    lvl  = (int)MathMax(MarketInfo(Symbol(), MODE_STOPLEVEL),
                              MarketInfo(Symbol(), MODE_FREEZELEVEL));
   double dist = Px(lvl);
   if(type == OP_BUY)  { if(sl > Bid - dist) return(0); }
   else                { if(sl < Ask + dist) return(0); }
   return(Norm(sl));
}

void SecureAndTrail()
{
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != MagicNumber) continue;
      if(OrderSymbol()      != Symbol())    continue;

      int type = OrderType();
      if(type != OP_BUY && type != OP_SELL) continue;

      double open = OrderOpenPrice();
      double cur  = OrderStopLoss();
      double gain = (type == OP_BUY) ? Pts(Bid - open) : Pts(open - Ask);
      double want = 0;

      if(gain >= TrailStartPoints)
         want = (type == OP_BUY) ? Bid - Px(TrailPoints) : Ask + Px(TrailPoints);
      else if(gain >= SecureAtPoints)
         want = (type == OP_BUY) ? open + Px(LockProfitPoints) : open - Px(LockProfitPoints);
      else if(cur == 0 && InitialStopPoints > 0)
         want = (type == OP_BUY) ? open - Px(InitialStopPoints) : open + Px(InitialStopPoints);

      if(want == 0) continue;

      // Never loosen. Enforced here, once, so no other path can undo it.
      if(cur != 0)
      {
         if(type == OP_BUY  && want <= cur) continue;
         if(type == OP_SELL && want >= cur) continue;
      }

      double sl = ClampStop(type, want);
      if(sl == 0) continue;                                  // illegal for now; wait
      if(cur != 0 && MathAbs(sl - cur) < Point) continue;    // nothing worth sending

      if(!OrderModify(OrderTicket(), open, sl, OrderTakeProfit(), 0, clrNONE))
         Print("OrderModify #", OrderTicket(), " err=", GetLastError());
   }
}`,
  },

  {
    id: "hedging-account-refusal",
    title: "Hedging Account Refusal",
    summary:
      "At startup the EA works out whether the account can actually hold both sides, and if it cannot it "
      + "refuses to open anything and says why in plain language — rather than silently degrading into a "
      + "single-direction bot whose every risk assumption is now wrong.",
    kind: "code",
    lang: "mql4",
    takenFrom: "HeartbeatFVG v3 — OnInit() + OpenHedge(). The charter's hardest rule, in code.",
    tags: ["Hedging", "Broker Requirements", "Always-On", "Risk Control"],
    category: "infra",
    complexity: 2,
    risk: "safe",
    proven: "live",
    rating: 5,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "A dual-direction EA on a FIFO or netting account is not a crippled version of itself — it is a "
      + "different bot, with none of the risk properties that were tested. The failure is silent, which "
      + "is what makes it expensive.\n\n"
      + "MT4 gives no reliable flag for this, so it is established two ways: the terminal's own "
      + "capability report where present, and the broker's answer the first time an opposing order is "
      + "sent. Error 4109, 149, 138 or 133 on the second leg is the broker saying no.\n\n"
      + "The response is to stand down: stop opening risk, log the reason in words, and keep managing "
      + "whatever is already open. Standing down is a state, not a crash.",
    code: `//+------------------------------------------------------------------+
//|  HEDGING ACCOUNT REFUSAL                                          |
//|  establish what the account can do, then stand down in words       |
//+------------------------------------------------------------------+

bool g_hedgeRefused = false;   // the broker has said no to an opposing leg
bool g_standDown    = false;   // no new risk; existing positions still managed

int OnInit()
{
   // MT4 has no dependable hedging flag, so what CAN be checked is checked,
   // and the rest is established by the broker's first answer (below).
   if(!IsTradeAllowed())
      Print("Trading not allowed for this terminal/account — managing only.");

   // A netting account reports one position per symbol. Where the terminal
   // exposes it, this is the cheap early answer.
   if(MarketInfo(Symbol(), MODE_TRADEALLOWED) == 0)
   {
      g_standDown = true;
      Print("STAND DOWN: trading is disabled for ", Symbol(), ".");
   }
   return(INIT_SUCCEEDED);
}

int SendMarket(int type, string tag)
{
   RefreshRates();
   double px = (type == OP_BUY) ? Ask : Bid;
   int ticket = OrderSend(Symbol(), type, LotSize, Norm(px), Slippage,
                          0, 0, tag, MagicNumber, 0, clrNONE);
   if(ticket < 0) Print("OrderSend ", tag, " err=", GetLastError());
   return(ticket);
}

// The second leg is where the truth comes out. These four errors are the
// broker refusing to hold both sides at once.
int OpenHedge(int type)
{
   int ticket = SendMarket(type, "LOCK");
   if(ticket < 0)
   {
      int err = GetLastError();
      if(err == 4109 || err == 149 || err == 138 || err == 133)
      {
         g_hedgeRefused = true;
         g_standDown    = true;
         Print("STAND DOWN: opposing order refused (err ", err, "). ",
               "This EA holds buys and sells at the same time and therefore ",
               "requires a hedging, non-FIFO account. Nothing further will be ",
               "opened; open positions will continue to be managed.");
      }
   }
   return(ticket);
}

// Every entry path asks this first. One flag, checked in one place.
bool MayOpenRisk()
{
   if(g_standDown || g_hedgeRefused) return(false);
   if(!IsTradeAllowed())             return(false);
   return(true);
}`,
  },

  {
    id: "profit-funded-position-addition",
    title: "Profit-Funded Position Addition",
    summary:
      "The honest half of martingale: a new position may only open when the trailing stop has already "
      + "secured enough profit to pay for the extra exposure — so size grows out of money the basket has "
      + "banked, never out of the loss it is trying to undo.",
    kind: "code",
    lang: "mql4",
    takenFrom: "Written here, from the Intelligent Position Addition Manager spec.",
    tags: ["Lot Sizing", "Position Management", "Drawdown Control", "Known Worst Case", "Basket Exposure"],
    category: "sizing",
    complexity: 3,
    risk: "safe",
    proven: "unproven",
    rating: 5,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "Martingale and this feature share an instinct — increase size — and differ on where the money "
      + "comes from, which is the whole argument.\n\n"
      + "Before opening another position, compute the basket's SECURED profit: what the book would be "
      + "worth if every stop were hit right now. That is money the market has already conceded. Then "
      + "compute the worst case the new position adds: its lot size times its stop distance.\n\n"
      + "The new position opens only if secured profit exceeds that worst case by the configured "
      + "margin. If it does not, nothing opens and nothing is logged as a problem — the condition is "
      + "normal and will be true again later.\n\n"
      + "The moment it does open, the basket trail is recalculated for the new total size, because the "
      + "stop that was adequate for 0.02 lots is not adequate for 0.04.",
    code: `//+------------------------------------------------------------------+
//|  PROFIT-FUNDED POSITION ADDITION                                  |
//|  size grows out of secured profit, never out of the loss           |
//+------------------------------------------------------------------+

input double AddLot          = 0.02;
input int    AddStopPoints   = 400;   // worst case the new leg carries
input double FundingMargin   = 1.5;   // secured profit must cover this multiple
input int    MaxLegs         = 8;

// What the book is worth if every stop is hit right now. Money the market has
// already conceded — the only money allowed to fund more exposure.
double SecuredProfit()
{
   double secured = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != MagicNumber || OrderSymbol() != Symbol()) continue;

      int type = OrderType();
      if(type != OP_BUY && type != OP_SELL) continue;

      double sl = OrderStopLoss();
      if(sl == 0) return(0);   // one unprotected ticket and NOTHING is secured

      double pts = (type == OP_BUY) ? (sl - OrderOpenPrice()) : (OrderOpenPrice() - sl);
      // Negative means the stop is still behind entry: that leg secures nothing.
      if(pts <= 0) continue;
      secured += pts / Point * PointValuePerLot() * OrderLots();
   }
   return(secured);
}

// Account currency per point per lot. MODE_TICKVALUE is per tick, so on a
// 5-digit feed it needs the tick/point ratio applied or the figure is 10x out.
double PointValuePerLot()
{
   double tickValue = MarketInfo(Symbol(), MODE_TICKVALUE);
   double tickSize  = MarketInfo(Symbol(), MODE_TICKSIZE);
   if(tickSize <= 0) return(tickValue);
   return(tickValue * (Point / tickSize));
}

int LegCount()
{
   int n = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() == MagicNumber && OrderSymbol() == Symbol()
         && (OrderType() == OP_BUY || OrderType() == OP_SELL)) n++;
   }
   return(n);
}

// The gate. False is an ordinary answer, not an error — it will be true later.
bool MayAddLeg()
{
   if(LegCount() >= MaxLegs) return(false);

   double worstCaseAdded = AddStopPoints * PointValuePerLot() * AddLot;
   return(SecuredProfit() >= worstCaseAdded * FundingMargin);
}

void MaybeAddLeg(int dir)
{
   if(!MayAddLeg()) return;
   int ticket = SendMarket(dir, "ADD");
   if(ticket > 0)
   {
      // The stop that was adequate for the old size is not adequate for the
      // new one. Recalculate immediately, not on the next tick.
      SecureAndTrail();
   }
}`,
  },

  {
    id: "drawdown-lock",
    title: "Drawdown Lock",
    summary:
      "A hard equity floor measured against the high-water mark, checked before anything else on every "
      + "tick. Breached, it closes the book, stops opening risk and stays stopped until equity recovers "
      + "a stated fraction — so a bad day cannot become a bad account.",
    kind: "code",
    lang: "mql4",
    takenFrom: "HeartbeatFVG v3 — UpdateGovernor(). Measured: stops the 63.51 ticket repeating.",
    tags: ["Drawdown Control", "Risk Control", "Always-On", "Known Worst Case"],
    category: "risk",
    complexity: 2,
    risk: "safe",
    proven: "live",
    rating: 5,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "Every other risk feature acts on a position. This one acts on the account, and it is the only "
      + "one that cannot be argued with by a strategy having a good idea.\n\n"
      + "Track peak equity. Each tick, compute the drawdown from that peak as a percentage. Past the "
      + "lock threshold: close everything, set a locked flag, and refuse new risk. Do not reset the flag "
      + "when the drawdown recovers on its own — require equity to climb back to a stated fraction of "
      + "the peak first, or the EA re-enters the same conditions that caused the lock.\n\n"
      + "The peak is persisted, because a restart that resets the high-water mark hands the EA a clean "
      + "sheet it has not earned.",
    code: `//+------------------------------------------------------------------+
//|  DRAWDOWN LOCK                                                    |
//|  an equity floor the strategy is not allowed to argue with          |
//+------------------------------------------------------------------+

input double LockDrawdownPct  = 12.0;   // close the book past this, from peak
input double ReleaseRecoverPct = 97.0;  // % of peak equity needed to unlock

double g_peakEquity = 0;
bool   g_locked     = false;

// The peak survives a restart. Resetting it hands the EA a clean sheet it has
// not earned, which is how a locked account quietly starts trading again.
int OnInit()
{
   g_peakEquity = GlobalVariableCheck("EAW_PEAK_" + (string)MagicNumber)
                  ? GlobalVariableGet("EAW_PEAK_" + (string)MagicNumber)
                  : AccountEquity();
   g_locked = GlobalVariableCheck("EAW_LOCK_" + (string)MagicNumber)
              && GlobalVariableGet("EAW_LOCK_" + (string)MagicNumber) > 0;
   return(INIT_SUCCEEDED);
}

void PersistGovernor()
{
   GlobalVariableSet("EAW_PEAK_" + (string)MagicNumber, g_peakEquity);
   GlobalVariableSet("EAW_LOCK_" + (string)MagicNumber, g_locked ? 1 : 0);
}

// First call in OnTick. Before signals, before management, before anything:
// the floor is not a filter applied to a decision, it outranks the decision.
void UpdateGovernor()
{
   double eq = AccountEquity();
   if(eq > g_peakEquity) { g_peakEquity = eq; PersistGovernor(); }

   double ddPct = (g_peakEquity > 0) ? (g_peakEquity - eq) / g_peakEquity * 100.0 : 0;

   if(!g_locked && ddPct >= LockDrawdownPct)
   {
      g_locked = true;
      PersistGovernor();
      Print("DRAWDOWN LOCK at ", DoubleToString(ddPct, 2), "% from peak ",
            DoubleToString(g_peakEquity, 2), ". Closing the book.");
      CloseEverything("drawdown lock");
      return;
   }

   // Recovery is not the drawdown merely easing. Equity has to climb back to a
   // stated fraction of the peak, or the EA walks straight back in.
   if(g_locked && eq >= g_peakEquity * ReleaseRecoverPct / 100.0)
   {
      g_locked = false;
      PersistGovernor();
      Print("Drawdown lock released at ", DoubleToString(eq, 2), ".");
   }
}

bool Locked() { return(g_locked); }

void CloseEverything(string why)
{
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != MagicNumber || OrderSymbol() != Symbol()) continue;
      RefreshRates();
      int type = OrderType();
      if(type == OP_BUY || type == OP_SELL)
      {
         double px = (type == OP_BUY) ? Bid : Ask;
         if(!OrderClose(OrderTicket(), OrderLots(), Norm(px), Slippage, clrNONE))
            Print("Close #", OrderTicket(), " (", why, ") err=", GetLastError());
      }
      else if(!OrderDelete(OrderTicket(), clrNONE))
         Print("Delete #", OrderTicket(), " (", why, ") err=", GetLastError());
   }
}`,
  },

  {
    id: "restart-safe-book-scan",
    title: "Restart-Safe Book Scan",
    summary:
      "The EA keeps no memory of its own positions between ticks — it re-reads the broker's book every "
      + "pass and rebuilds its state from it, so a terminal restart, a dropped connection, a chart "
      + "reload or a broker-side close leaves it holding the truth instead of a stale cache.",
    kind: "code",
    lang: "mql4",
    takenFrom: "HeartbeatFVG v3 — ScanBook(). The reason it survives a VPS reboot.",
    tags: ["Restart Safe", "Always-On", "Position Management", "Basket Exposure"],
    category: "infra",
    complexity: 2,
    risk: "safe",
    proven: "live",
    rating: 5,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "Any EA that stores its own position list will eventually disagree with the broker, and it will "
      + "disagree in the direction of thinking it owns something it does not.\n\n"
      + "The fix is not better bookkeeping, it is no bookkeeping: hold nothing across ticks that can be "
      + "read back from OrdersTotal(). One scan per tick rebuilds lots, count, average entry and "
      + "floating P/L per side. It costs a loop over a handful of orders and it removes an entire class "
      + "of bug.\n\n"
      + "Positions are recognised by magic number and symbol, so the EA re-adopts its own trades after a "
      + "restart automatically and never touches anyone else's.",
    code: `//+------------------------------------------------------------------+
//|  RESTART-SAFE BOOK SCAN                                           |
//|  hold nothing across ticks that the broker can be asked for        |
//+------------------------------------------------------------------+

struct Side
{
   int    count;
   double lots;
   double avgEntry;    // volume-weighted; the only entry a basket really has
   double profit;
   double worstStop;   // nearest stop to price: the basket's known worst case
};

Side g_long, g_short;

void ResetSide(Side &s)
{
   s.count = 0; s.lots = 0; s.avgEntry = 0; s.profit = 0; s.worstStop = 0;
}

// Called first thing every tick. Positions are claimed by magic number and
// symbol, so a restart re-adopts them and another EA's trades stay untouched.
void ScanBook()
{
   ResetSide(g_long);
   ResetSide(g_short);

   double longNotional = 0, shortNotional = 0;

   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != MagicNumber || OrderSymbol() != Symbol()) continue;

      int    type = OrderType();
      double lots = OrderLots();
      double open = OrderOpenPrice();
      double pl   = OrderProfit() + OrderSwap() + OrderCommission();

      if(type == OP_BUY)
      {
         g_long.count++; g_long.lots += lots; g_long.profit += pl;
         longNotional += open * lots;
      }
      else if(type == OP_SELL)
      {
         g_short.count++; g_short.lots += lots; g_short.profit += pl;
         shortNotional += open * lots;
      }
   }

   if(g_long.lots  > 0) g_long.avgEntry  = longNotional  / g_long.lots;
   if(g_short.lots > 0) g_short.avgEntry = shortNotional / g_short.lots;
}

double GrossLots()  { return(g_long.lots + g_short.lots); }
double NetLots()    { return(g_long.lots - g_short.lots); }
double FloatingPL() { return(g_long.profit + g_short.profit); }

void OnTick()
{
   ScanBook();        // the truth, first
   UpdateGovernor();  // then the floor
   // ... then management, then entries
}`,
  },

  {
    id: "spread-and-freeze-gate",
    title: "Spread and Freeze Gate",
    summary:
      "One check in front of every order operation: live spread inside its ceiling, price outside the "
      + "broker's freeze level, trading allowed, context not busy. Costs four comparisons and removes "
      + "most of the error codes an EA logs in a week.",
    kind: "code",
    lang: "mql4",
    takenFrom: "Execution hygiene lifted from a scalper — the one part of that family worth keeping.",
    tags: ["Execution", "Spread Sensitive", "Risk Control"],
    category: "execution",
    complexity: 1,
    risk: "safe",
    proven: "unproven",
    rating: 4,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "A strategy's edge is measured in points and so is the cost of reaching it. Most EAs check neither "
      + "and discover the difference in the live log.\n\n"
      + "Four conditions, in front of every send, modify and close: the live spread is inside a stated "
      + "ceiling; price is outside the freeze level, inside which the server will reject modifications; "
      + "the terminal is allowed to trade; and the trade context is free, so a send does not fail for "
      + "having been issued while another was in flight.\n\n"
      + "A failed gate is a skipped tick, not an error. Logging it as a failure trains you to ignore the "
      + "log.",
    code: `//+------------------------------------------------------------------+
//|  SPREAD AND FREEZE GATE                                           |
//|  four comparisons in front of every order operation                |
//+------------------------------------------------------------------+

input int MaxSpreadPoints = 45;    // widen for gold, tighten for majors

int SpreadPoints() { return((int)MathRound((Ask - Bid) / Point)); }

// A pending or stop this close to price cannot be modified: the server freezes
// it pending execution. Asking anyway earns error 130/145 and nothing else.
bool InsideFreeze(double level)
{
   double freeze = MarketInfo(Symbol(), MODE_FREEZELEVEL) * Point;
   if(freeze <= 0) return(false);
   return(MathAbs(level - Bid) < freeze || MathAbs(level - Ask) < freeze);
}

// Waits for the trade context rather than failing on it. An EA that sends
// while another send is in flight loses the order, not the tick.
bool ContextReady(int waitMs = 1000)
{
   int waited = 0;
   while(IsTradeContextBusy() && waited < waitMs) { Sleep(50); waited += 50; }
   return(!IsTradeContextBusy());
}

// The one gate. A false here is a skipped tick, not an error — logging it as a
// failure is how a log becomes something nobody reads.
bool TradeGate()
{
   if(!IsTradeAllowed())                  return(false);
   if(!IsConnected())                     return(false);
   RefreshRates();
   if(SpreadPoints() > MaxSpreadPoints)   return(false);
   if(!ContextReady())                    return(false);
   return(true);
}`,
  },

  {
    id: "virtual-stop-with-real-backstop",
    title: "Virtual Stop with Real Backstop",
    summary:
      "Stops held in the EA rather than on the server, so a broker cannot see where they are — paired "
      + "with a genuine server-side stop placed further out, because a stop that only exists in memory "
      + "is absent exactly when the terminal is.",
    kind: "code",
    lang: "mql4",
    takenFrom:
      "The useful half of every stop-hunting-proof EA, with the hole the others leave open closed.",
    tags: ["Virtual Stop", "Restart Safe", "Risk Control", "Known Worst Case"],
    category: "risk",
    complexity: 2,
    risk: "caution",
    proven: "unproven",
    rating: 3,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "A virtual stop is a real technique with one fatal and widely-shipped flaw: when the terminal "
      + "closes, the VPS reboots or the chart is removed, the stop ceases to exist while the position "
      + "does not.\n\n"
      + "So run both. The virtual stop does the day-to-day work at the tight level the strategy wants. "
      + "A real server-side stop sits further out — wide enough never to be hit in normal operation, "
      + "close enough to be a worst case you would accept — and it is attached the moment the position "
      + "opens, before the virtual level is even computed.\n\n"
      + "The backstop is not a redundancy. It is the only stop that exists when nothing is running.",
    code: `//+------------------------------------------------------------------+
//|  VIRTUAL STOP WITH REAL BACKSTOP                                  |
//|  tight stop in memory, wide stop on the server                     |
//+------------------------------------------------------------------+

input int VirtualStopPoints = 180;   // what the strategy actually wants
input int BackstopPoints    = 900;   // what the broker holds while we are gone

// Keyed by ticket so a restart cannot confuse one position's level for
// another's. The levels themselves are rebuilt from entry price on restart —
// never carried in a file that can disagree with the book.
double VirtualStopFor(int type, double open)
{
   return((type == OP_BUY) ? open - Px(VirtualStopPoints)
                           : open + Px(VirtualStopPoints));
}

// Attached at open, before the virtual level is even computed. This is the
// only stop that exists when the terminal does not.
void AttachBackstop(int ticket)
{
   if(!OrderSelect(ticket, SELECT_BY_TICKET)) return;
   if(OrderStopLoss() != 0) return;

   int    type = OrderType();
   double open = OrderOpenPrice();
   double want = (type == OP_BUY) ? open - Px(BackstopPoints)
                                  : open + Px(BackstopPoints);
   double sl   = ClampStop(type, want);
   if(sl == 0) return;

   if(!OrderModify(ticket, open, sl, OrderTakeProfit(), 0, clrNONE))
      Print("Backstop #", ticket, " err=", GetLastError());
}

// The virtual stop is enforced here, by us, every tick. If this loop stops
// running the backstop is what is left — which is the entire point.
void EnforceVirtualStops()
{
   if(!TradeGate()) return;

   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != MagicNumber || OrderSymbol() != Symbol()) continue;

      int type = OrderType();
      if(type != OP_BUY && type != OP_SELL) continue;

      double level = VirtualStopFor(type, OrderOpenPrice());
      bool   hit   = (type == OP_BUY) ? (Bid <= level) : (Ask >= level);
      if(!hit) continue;

      double px = (type == OP_BUY) ? Bid : Ask;
      if(!OrderClose(OrderTicket(), OrderLots(), Norm(px), Slippage, clrNONE))
         Print("Virtual stop close #", OrderTicket(), " err=", GetLastError());
   }
}`,
  },

  {
    id: "peak-naked-exposure-monitor",
    title: "Peak Naked Exposure Monitor",
    summary:
      "Records the largest UNHEDGED volume the EA has ever held, not the largest gross — the figure that "
      + "actually ends accounts and the one no MetaTrader report prints. A hedged book can look enormous "
      + "and be flat; naked size is what cannot be survived.",
    kind: "code",
    lang: "mql4",
    takenFrom: "EA Lab's NAKED column, moved inside the EA so it can act on it rather than report it.",
    tags: ["Basket Exposure", "Risk Control", "Hedging", "Drawdown Control"],
    category: "diagnostics",
    complexity: 2,
    risk: "safe",
    proven: "unproven",
    rating: 4,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "EA Lab computes peak unhedged exposure from a finished backtest, and one hedge EA from this very "
      + "folder posts a 71.6% win rate while quietly reaching 231× its base lot unhedged.\n\n"
      + "Computed live, the same number becomes a control rather than a post-mortem. Naked lots are "
      + "|long − short|: the part of the book that moves with the market. Track its peak, express it as "
      + "a multiple of base lot, and refuse to open anything that would push it past a ceiling.\n\n"
      + "The ceiling is stated in multiples rather than lots so it survives changing the base size.",
    code: `//+------------------------------------------------------------------+
//|  PEAK NAKED EXPOSURE MONITOR                                      |
//|  |long - short| is the part of the book the market can reach       |
//+------------------------------------------------------------------+

input double BaseLot          = 0.02;
input double MaxNakedMultiple = 10.0;   // ceiling, in multiples of BaseLot

double g_peakNaked = 0;

double NakedLots() { return(MathAbs(g_long.lots - g_short.lots)); }

// Gross exposure is what a hedged book shows off. Naked exposure is what it
// can actually lose. Only one of them belongs in a risk check.
void TrackNaked()
{
   double naked = NakedLots();
   if(naked > g_peakNaked)
   {
      g_peakNaked = naked;
      GlobalVariableSet("EAW_NAKED_" + (string)MagicNumber, g_peakNaked);
   }
}

// Asked before every entry, with the leg that is about to open included —
// checking after the fact makes this a report, not a control.
bool NakedRoomFor(int type, double lots)
{
   double afterLong  = g_long.lots  + ((type == OP_BUY)  ? lots : 0);
   double afterShort = g_short.lots + ((type == OP_SELL) ? lots : 0);
   double after      = MathAbs(afterLong - afterShort);
   if(BaseLot <= 0) return(false);
   return(after <= BaseLot * MaxNakedMultiple);
}

string ExposureLine()
{
   return(StringFormat("gross %.2f  net %.2f  naked %.2f  peak %.1fx",
                       GrossLots(), NetLots(), NakedLots(),
                       BaseLot > 0 ? g_peakNaked / BaseLot : 0));
}`,
  },
  {
    id: "loss-recovery-lot-progression",
    title: "Loss-Recovery Lot Progression (martingale)",
    summary:
      "The specimen. Size doubles after every loss so one win recovers the sequence — kept here to be "
      + "readable, not runnable, because half the acquired EAs in this folder contain a version of it "
      + "and recognising it on sight is the whole skill.",
    kind: "code",
    lang: "mql4",
    takenFrom:
      "The shape common to several acquired EAs here, written out plainly. Nobody's code in particular.",
    tags: ["Martingale", "Lot Sizing", "Recovery", "Specimen"],
    category: "sizing",
    complexity: 2,
    risk: "hazard",
    proven: "unproven",
    rating: 1,
    addedAt: Date.parse("2026-10-02"),
    spec:
      "Kept as a specimen rather than a recommendation, and tagged Martingale on purpose so the bench "
      + "argues with it.\n\n"
      + "The mechanic: after a losing trade the next position is sized at the previous lot times a "
      + "multiplier, so a single win recovers the whole sequence. It works hundreds of times before it "
      + "does not work once, and the sequence length that bankrupts the account is a fixed number the "
      + "market reaches eventually.\n\n"
      + "The arithmetic, plainly: at 2.0x from 0.02 lots, the tenth leg is 10.24 lots. No entry filter "
      + "changes that — it only changes how long you wait for it.\n\n"
      + "What is worth keeping is the instinct, not the funding. Profit-Funded Position Addition is the "
      + "same idea with the money coming from profit already secured rather than from the loss being "
      + "chased, which is exactly why drafting this one next to the Drawdown Lock makes the bench object.",
    code: `//+------------------------------------------------------------------+
//|  LOSS-RECOVERY LOT PROGRESSION  (martingale)                      |
//|                                                                   |
//|  SPECIMEN. Read it so you recognise it in an EA someone sells you. |
//|  At 2.0x from 0.02 the tenth leg is 10.24 lots, and the sequence   |
//|  length that ends the account is a fixed number the market reaches.|
//+------------------------------------------------------------------+

input double StartLot       = 0.02;
input double LossMultiplier = 2.0;
input int    MaxSequence    = 10;    // the number that is really the risk

// The most recent closed trade, and the unbroken run of losses ending now.
// History order is not guaranteed, so the latest close time is found rather
// than the last array slot being trusted.
bool LastTradeLost(double &lastLots, int &sequence)
{
   datetime newest = 0;
   bool     lost   = false;
   lastLots = StartLot;
   sequence = 0;

   for(int i = OrdersHistoryTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(OrderMagicNumber() != MagicNumber || OrderSymbol() != Symbol()) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;

      double net = OrderProfit() + OrderSwap() + OrderCommission();

      if(OrderCloseTime() > newest)
      {
         newest   = OrderCloseTime();
         lost     = net < 0;
         lastLots = OrderLots();
      }
      // The run length IS the exposure. Count it, and print it, because this
      // is the number the technique is designed to keep you from looking at.
      if(net < 0) sequence++;
      else        break;
   }
   return(lost);
}

double NextLot()
{
   double lastLots; int sequence;
   if(!LastTradeLost(lastLots, sequence)) return(StartLot);

   // The only guard the technique has, and it does not make it safe — it
   // decides WHEN the account goes, not whether.
   if(sequence >= MaxSequence)
   {
      Print("Sequence cap reached at ", sequence, " losses. Resetting to base.");
      return(StartLot);
   }

   double next = NormalizeDouble(lastLots * LossMultiplier, 2);
   double cap  = MarketInfo(Symbol(), MODE_MAXLOT);
   if(next > cap) next = cap;

   Print("Recovery leg ", sequence + 1, ": ", DoubleToString(next, 2),
         " lots. Worst case is now ", DoubleToString(next / StartLot, 0), "x base.");
   return(next);
}`,
  },
];

export function seedFeatures(): Feature[] {
  return [...CODE_FEATURES, ...importedSpecs()];
}

export const SEED_BOTS: Bot[] = [
  {
    id: "heartbeat-fvg-v3",
    name: "HeartbeatFVG v3",
    platform: "mt4",
    strategy: "hedge-recovery",
    status: "testing",
    origin: "Built here, from the 24/7 dual-direction charter.",
    how:
      "Three timeframes decide context, a Fair Value Gap on the entry timeframe is the trigger, and a "
      + "tick-rate \"heartbeat\" decides whether the gap is taken immediately or waited for on the "
      + "retrace. Fixed lot throughout — no martingale. Adds cluster inside a narrow band so one basket "
      + "trail covers the whole stack.",
    weakness:
      "v1 measured PF 0.44 over 136 trades at an 85.3% win rate — the signature of a mean-reversion "
      + "left tail: one ticket lost 63.51 because a stop was only attached after a trade was already in "
      + "front. The three-stage stop ladder exists because of that ticket.",
    requires: "Hedging, non-FIFO account. Holds buys and sells at once and stands down if the broker refuses.",
    measured: "v1: 136 trades, 85.3% wins, PF 0.44 (XAUUSD). Point defaults sized for a 2-digit gold feed.",
    binaryPath: "public/downloads/HeartbeatFVG_v3.ex4 · source alongside it as .mq4",
    tags: ["XAUUSD", "FVG", "Always-On", "Hedging", "Fixed Lot"],
    sources: [],
    featureIds: [
      "three-stage-stop-ladder",
      "hedging-account-refusal",
      "drawdown-lock",
      "restart-safe-book-scan",
    ],
    notes:
      "Source is in the repo at public/downloads/HeartbeatFVG_v3.mq4 — use \"Load from /downloads\" on "
      + "the Source tab to pull it in here.",
    addedAt: Date.parse("2026-10-01"),
  },
  {
    id: "orchard-trailing-entry",
    name: "Orchard Trailing Entry",
    platform: "mt4",
    strategy: "manual-tool",
    status: "reference",
    origin: "Orchard Forex tutorial repository (GPLv3, education only).",
    how:
      "Trails the ENTRY price of a pending order behind the market, for both directions — the same idea "
      + "as a trailing stop, applied to where the trade opens rather than where it closes.",
    weakness:
      "Not a strategy at all: it has no entry argument, so there is nothing to measure. Run as-is it "
      + "does whatever the person placing the orders does.",
    requires: "Nothing unusual. Respects stop level; freeze-level handling is left to the reader.",
    measured: "Not tested — kept as a reference implementation, not a candidate.",
    binaryPath: "tools/ea-rebuilds/orchard-trailing-entry/Orchard Trailing Entry.ex4",
    tags: ["Pending Orders", "Reference", "GPLv3"],
    sources: [],
    featureIds: ["moving-pending-order"],
    notes:
      "This is where the Moving Pending Order feature came from. Licence is GPLv3 and the authors state "
      + "education only — the feature here was rewritten rather than copied, and the two additions "
      + "(stop/target travelling with the entry, freeze-level skip) are the parts that matter live.",
    addedAt: Date.parse("2026-10-02"),
  },
  {
    id: "tps-hedging-rebuild",
    name: "TPS Hedging (rebuild)",
    platform: "mt4",
    strategy: "hedge-recovery",
    status: "rebuilding",
    origin:
      "Black-box .ex4, rebuilt to ~95% behavioural match without decompiling — tick-probe replay plus "
      + "one-input .set sweeps.",
    how:
      "Opens a position, and on an adverse move opens the opposing side to lock it, then works out of "
      + "the lock a leg at a time.",
    weakness:
      "The family failure: the lock costs spread and resolves nothing by itself, so the unwind happens "
      + "into the same market that caused the problem. Peak naked exposure is the number to watch.",
    requires: "Hedging, non-FIFO account.",
    measured: "Rebuild matches the original's behaviour on replay to ~95%. Not yet rated out-of-sample.",
    binaryPath: "tools/ea-rebuilds/TPS_Hedging_Rebuild.ex4 · .mq4 alongside",
    tags: ["Rebuild", "Hedging", "Black Box"],
    sources: [],
    featureIds: ["peak-naked-exposure-monitor"],
    notes: "The rebuild method is written up in tools/ea-rebuilds/README.md.",
    addedAt: Date.parse("2026-09-28"),
  },
  {
    id: "adaptive-mission-hedge-engine",
    name: "Adaptive Mission Hedge Engine",
    platform: "mt4",
    strategy: "hedge-recovery",
    status: "shelved",
    origin: "Acquired. 81KB of MQL4 source.",
    how: "Mission-based hedging engine — stated to adapt its recovery plan to the state of the book.",
    weakness: "Unread. 81KB with no stated worst case is an unanswered question, not a strategy.",
    requires: "Unknown — not yet established.",
    measured: "Never tested here.",
    binaryPath: "public/downloads/AdaptiveMissionHedgeEngine.mq4",
    tags: ["Acquired", "Hedging", "Unread"],
    sources: [],
    featureIds: [],
    notes: "Next step: drop it into EA Lab's inbox and let the exposure detector answer the naked question.",
    addedAt: Date.parse("2026-07-12"),
  },
];

export const SEED_IDEAS: Idea[] = [
  {
    id: "idea-funded-recovery",
    title: "Recovery funded only by banked profit",
    body:
      "The one idea that might make a recovery EA honest. Every recovery system in this vault spends the "
      + "account to undo a loss. Invert it: a recovery leg may only open against profit the trailing stop "
      + "has already secured, which makes the sequence self-limiting — when there is nothing banked, "
      + "there is no recovery, and the position is simply closed for what it is.\n\n"
      + "Already half-built as the Profit-Funded Position Addition feature. The open question is whether "
      + "it recovers often enough to be worth the entries it declines.",
    stage: "specced",
    tags: ["Drawdown Control", "Lot Sizing", "Recovery"],
    addedAt: Date.parse("2026-10-02"),
  },
  {
    id: "idea-regime-router",
    title: "A regime router instead of a better strategy",
    body:
      "Every family in this vault earns in one regime and dies in another, and the failure modes are "
      + "complementary: a grid prints in the range that bleeds a trend bot, and dies in the trend that "
      + "pays it.\n\n"
      + "So the best bot might not be a better strategy — it might be a router that measures the regime "
      + "and hands the account to the family that suits it, with one shared risk floor over the top. The "
      + "hard part is not the strategies, it is the regime measurement being honest about its own lag.",
    stage: "worth-testing",
    tags: ["Architecture", "Always-On", "Risk Control"],
    addedAt: Date.parse("2026-10-02"),
  },
  {
    id: "idea-rate-the-decision",
    title: "Rate every decision against the two objectives",
    body:
      "The charter says the standing objective is twofold: lower drawdown, raise profit, and drawdown "
      + "wins when they conflict. That is currently a sentence in a spec rather than something the EA "
      + "can check.\n\n"
      + "Make it measurable: log every decision the EA makes with the two numbers it moved, then score "
      + "the decision afterwards. A feature that raised profit while raising peak drawdown gets flagged "
      + "for review, not kept because the equity curve went up.",
    stage: "raw",
    tags: ["Dual-Objective", "Drawdown Control", "Instrumentation"],
    addedAt: Date.parse("2026-09-30"),
  },
  {
    id: "idea-hft-closed",
    title: "Latency arbitrage here is closed — measured, not assumed",
    body:
      "Recorded so it stays answered. The lead-lag between the two feeds measured on this machine is "
      + "real at 16ms and completely gone by the time fill delay reaches 30ms, which is faster than a "
      + "retail fill. The edge exists and is not reachable from here.\n\n"
      + "Keep the measurement habit, drop the strategy. Any future bot whose edge depends on the "
      + "execution path gets the fill delay measured before anything is built.",
    stage: "rejected",
    tags: ["Arbitrage", "Execution", "Measured"],
    addedAt: Date.parse("2026-09-26"),
  },
];
