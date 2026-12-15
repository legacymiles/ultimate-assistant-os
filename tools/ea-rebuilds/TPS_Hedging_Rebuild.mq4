//+------------------------------------------------------------------+
//| TPS_Hedging_Rebuild.mq4                                          |
//| Clean-room rebuild of "TPS Hedging Power EA 3.0" from its        |
//| behaviour (no decompilation): tester logs, a recorded tick       |
//| stream, one-input sweeps and captures of its chart panel.        |
//| See README.md alongside for the evidence behind each rule.       |
//+------------------------------------------------------------------+
#property strict
#property version     "2.00"
#property description "Two independent baskets (buy + sell) that average down on a progressive grid and exit on a trailing profit lock."

// Input names and defaults match the original so its .set files load unchanged.
input int    magic             = 11235;
input int    grid_size         = 20;    // points; level k sits grid_size*seq(gs_progression,k) behind the newest order
input int    gs_progression    = 3;     // 0 flat, 1 linear, 2 doubling, 3 fibonacci
input double take_profit       = 20;    // points on the newest order's lot = the basket's profit goal
input double profit_lock       = 0.3;   // close when basket profit falls to this fraction of its peak
input double min_lots          = 0.01;  // base lot
input double equity_warning    = 0.2;   // badge turns red past this drawdown (no trading effect)
input double account_risk      = 1;     // kill switch: drawdown >= this fraction of balance closes everything and stops
input int    progression       = 3;     // lot sequence: 0 flat, 1 linear, 2 doubling, 3 fibonacci
input int    max_positions     = 6;     // orders per side
input bool   unbalance_control = false; // size a new basket off the other side's open lots
input int    max_spread        = 100;   // points; no new orders above this
input bool   show_forecast     = true;  // draw the margin-call line

// Everything is measured in account money, commission and swap included, as the
// original's panel shows: its "Current profit" sits exactly $2/lot of commission
// below raw price, its "Profit goal" is take_profit x the newest order's lots
// ($0.40/$0.60/$1.00/$1.60 at 3/4/5/6 Fibonacci orders) and "Profit locked" is
// profit_lock x "Maximum profit reached". The grid trigger is the newest order's
// own money loss, which is why gaps land at step - spread - commission.

string GV;                 // GlobalVariable prefix, same scheme as the original: SYMBOL_MAGIC_
double maxEquity;
double maxDrawdown;        // most negative equity - maxEquity seen
bool   halted = false;     // set by the account_risk kill switch

const string BADGE = "TPS_badge";
const string MCLINE = "margin call";

//--- sequences ------------------------------------------------------
int Seq(int mode, int k)            // k >= 1
{
   switch(mode)
   {
      case 0:  return 1;
      case 1:  return k;
      case 2:  return 1 << (k - 1);
      default:
      {
         int a = 1, b = 1;
         for(int i = 2; i < k; i++) { int c = a + b; a = b; b = c; }
         return b;
      }
   }
}

double SeqSum(int mode, int n)
{
   double s = 0;
   for(int k = 1; k <= n; k++) s += Seq(mode, k);
   return s;
}

string SeqName(int mode)
{
   switch(mode) { case 0: return "Flat"; case 1: return "Linear"; case 2: return "Doubling"; }
   return "Fibonacci";
}

double NormLots(double lots)
{
   double step = MarketInfo(Symbol(), MODE_LOTSTEP);
   double mn   = MarketInfo(Symbol(), MODE_MINLOT);
   double mx   = MarketInfo(Symbol(), MODE_MAXLOT);
   lots = MathRound(lots / step) * step;
   return NormalizeDouble(MathMax(mn, MathMin(mx, lots)), 2);
}

// account money per point per 1.00 lot
double PointValue()
{
   double tv = MarketInfo(Symbol(), MODE_TICKVALUE), ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   return ts > 0 ? tv * Point / ts : tv;
}

//--- basket snapshot ------------------------------------------------
struct Basket
{
   int    count;
   double lots;
   double profit;      // money, commission + swap included
   double lastLots;    // newest ticket (several share one open second)
   double lastProfit;
   double avgPrice;
};

Basket Snapshot(int type)
{
   Basket b; b.count = 0; b.lots = 0; b.profit = 0; b.lastLots = 0; b.lastProfit = 0; b.avgPrice = 0;
   int newest = -1; double wp = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != magic || OrderSymbol() != Symbol() || OrderType() != type) continue;
      double p = OrderProfit() + OrderCommission() + OrderSwap();
      b.count++; b.lots += OrderLots(); b.profit += p; wp += OrderOpenPrice() * OrderLots();
      if(OrderTicket() > newest) { newest = OrderTicket(); b.lastLots = OrderLots(); b.lastProfit = p; }
   }
   if(b.lots > 0) b.avgPrice = wp / b.lots;
   return b;
}

double Goal(const Basket &b) { return take_profit * b.lastLots * PointValue(); }

//--- per-side peak kept in GlobalVariables, as the original does, so a restart keeps the lock
double Peak(int type)          { string n = GV + (type == OP_BUY ? "buy_max" : "sell_max"); return GlobalVariableCheck(n) ? GlobalVariableGet(n) : 0; }
void   SetPeak(int type, double v) { GlobalVariableSet(GV + (type == OP_BUY ? "buy_max" : "sell_max"), v); }

bool CloseSide(int type)
{
   // oldest ticket first, as the original does
   int tickets[]; int n = 0;
   for(int i = 0; i < OrdersTotal(); i++)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != magic || OrderSymbol() != Symbol() || OrderType() != type) continue;
      ArrayResize(tickets, n + 1); tickets[n++] = OrderTicket();
   }
   ArraySort(tickets);
   bool ok = true;
   for(int i = 0; i < n; i++)
   {
      if(!OrderSelect(tickets[i], SELECT_BY_TICKET)) continue;
      double px = (type == OP_BUY) ? Bid : Ask;
      if(!OrderClose(tickets[i], OrderLots(), px, 3)) { ok = false; Print("close failed ", GetLastError()); }
   }
   return ok;
}

//--- one side, one action per tick ---------------------------------
void ManageSide(int type)
{
   Basket me    = Snapshot(type);
   Basket other = Snapshot(type == OP_BUY ? OP_SELL : OP_BUY);
   double pv    = PointValue();

   if(me.count == 0) SetPeak(type, 0);
   else
   {
      double peak = MathMax(Peak(type), me.profit);
      SetPeak(type, peak);
      // both comparisons strict: 748/772 baskets tick-exact vs 738 with <=
      if(peak > Goal(me) && me.profit < profit_lock * peak)
      {
         if(CloseSide(type)) SetPeak(type, 0);
         return;
      }
   }

   if(me.count >= max_positions) return;
   if((Ask - Bid) / Point > max_spread) return;

   // next level when the newest order alone is down grid_size*seq points (money, costs included)
   if(me.count > 0 && me.lastProfit > -grid_size * Seq(gs_progression, me.count) * me.lastLots * pv) return;

   double base = min_lots;
   if(me.count == 0 && unbalance_control && other.lots > 0)
      base = MathMax(min_lots, other.lots * Seq(progression, MathMax(1, max_positions - 2)) / SeqSum(progression, max_positions));
   else if(me.count > 0)
      base = me.lots / SeqSum(progression, me.count);

   double lots = NormLots(base * Seq(progression, me.count + 1));
   double px   = (type == OP_BUY) ? Ask : Bid;
   if(OrderSend(Symbol(), type, lots, px, 3, 0, 0, "TPS Hedging Rebuild " + IntegerToString(magic), magic, 0, clrNONE) < 0)
      Print("OrderSend error ", GetLastError());
}

//--- visual layer: same layout and colours as the original ---------
void Badge(color bg, color fg)
{
   if(ObjectFind(0, BADGE) < 0)
   {
      ObjectCreate(0, BADGE, OBJ_BUTTON, 0, 0, 0);
      ObjectSetInteger(0, BADGE, OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, BADGE, OBJPROP_XDISTANCE, 5);
      ObjectSetInteger(0, BADGE, OBJPROP_YDISTANCE, 18);
      ObjectSetInteger(0, BADGE, OBJPROP_XSIZE, 200);
      ObjectSetInteger(0, BADGE, OBJPROP_YSIZE, 28);
      ObjectSetString (0, BADGE, OBJPROP_FONT, "Arial");
      ObjectSetInteger(0, BADGE, OBJPROP_FONTSIZE, 10);
      ObjectSetString (0, BADGE, OBJPROP_TEXT, "TPS HEDGING REBUILD");
      ObjectSetInteger(0, BADGE, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, BADGE, OBJPROP_HIDDEN, true);
   }
   ObjectSetInteger(0, BADGE, OBJPROP_BGCOLOR, bg);
   ObjectSetInteger(0, BADGE, OBJPROP_COLOR, fg);
   ObjectSetInteger(0, BADGE, OBJPROP_BORDER_COLOR, bg);
   ObjectSetInteger(0, BADGE, OBJPROP_STATE, false);
}

// price where the losing side's loss eats the equity left over after margin
// (fits the original's "margin call" line to within $2 on three frames)
double MarginCallPrice(const Basket &b, const Basket &s)
{
   double net = b.lots - s.lots;
   if(MathAbs(net) < 1e-9) return 0;
   double perLot = MarketInfo(Symbol(), MODE_MARGINREQUIRED);
   double cushion = AccountEquity() - MathAbs(net) * perLot;
   double pv = PointValue() / Point;                 // money per 1.00 price per lot
   if(net < 0) return s.lots > 0 ? Bid + cushion / (s.lots * pv) : 0;   // short-heavy: price rising hurts
   return b.lots > 0 ? Bid - cushion / (b.lots * pv) : 0;               // long-heavy: price falling hurts
}

void McLine(double price)
{
   if(!show_forecast || price <= 0) { ObjectDelete(0, MCLINE); return; }
   if(ObjectFind(0, MCLINE) < 0)
   {
      ObjectCreate(0, MCLINE, OBJ_HLINE, 0, 0, price);
      ObjectSetInteger(0, MCLINE, OBJPROP_COLOR, clrRed);
      ObjectSetInteger(0, MCLINE, OBJPROP_STYLE, STYLE_DASH);
      ObjectSetInteger(0, MCLINE, OBJPROP_SELECTABLE, false);
   }
   ObjectSetDouble(0, MCLINE, OBJPROP_PRICE, price);
}

string SideBlock(string title, const Basket &x, int type)
{
   return StringFormat("%s\nNumber of orders: %d\nTotal lots: %.2f\nCurrent profit: %.2f\nProfit goal: $%.2f\nMaximum profit reached: $%.2f\nProfit locked: $%.2f\n",
                       title, x.count, x.lots, x.profit, x.count > 0 ? Goal(x) : 0, Peak(type), profit_lock * Peak(type));
}

void Panel()
{
   Basket b = Snapshot(OP_BUY), s = Snapshot(OP_SELL);
   double eq = AccountEquity();
   if(eq > maxEquity) maxEquity = eq;
   double dd = maxEquity - eq;
   if(-dd < maxDrawdown) maxDrawdown = -dd;
   double ddBal = AccountBalance() > 0 ? (AccountBalance() - eq) / AccountBalance() : 0;

   string code; color bg, fg;
   if(halted)                                         { code = "Code RED: Account risk reached - trading stopped"; bg = clrRed;   fg = clrWhite; }
   else if(ddBal >= equity_warning)                   { code = "Code RED: Equity warning";                         bg = clrRed;   fg = clrWhite; }
   else if(b.count >= max_positions || s.count >= max_positions)
                                                      { code = "Code YELLOW: Max positions reached";               bg = clrGold;  fg = clrGray;  }
   else                                               { code = "Code GREEN: Trading";                              bg = clrGreen; fg = clrWhite; }
   Badge(bg, fg);

   double mc = MarginCallPrice(b, s);
   McLine(mc);

   string txt = "\n\n\n";   // room for the badge, as in the original
   txt += "TPS Hedging Rebuild 2.0\nrebuilt from TPS Hedging Power 3.0 behaviour\n";
   txt += "Server Time: " + TimeToString(TimeCurrent(), TIME_DATE | TIME_SECONDS) + "\n\n";
   txt += SideBlock("BUY ORDERS", b, OP_BUY) + "\n";
   txt += SideBlock("SELL ORDERS", s, OP_SELL) + "\n";
   txt += (mc > 0 ? StringFormat("Line: \"margin call\": %.3f\n", mc) : "") + code + "\n\n";
   txt += StringFormat("Max. Equity: %.2f $\nCurrent drawdown: %.2f $ (%.2f %%)\nMax. drawdown: %.2f $\n\n",
                       maxEquity, dd, maxEquity > 0 ? dd / maxEquity * 100 : 0, maxDrawdown);
   txt += "SETTINGS:\n";
   txt += StringFormat("Grid size: %d\nGS progression: %s\nTake profit: %g\nProfit locked: %.2f%%\nMinimum lots: %.2f\n",
                       grid_size, SeqName(gs_progression), take_profit, profit_lock * 100, min_lots);
   txt += StringFormat("Equity warning: %.2f%%\nAccount risk: %.2f%%\nProgression: %s\nMax Positions: %d\n",
                       equity_warning * 100, account_risk * 100, SeqName(progression), max_positions);
   txt += StringFormat("Unbalance control: %s\nMax Spread: %d pts; actual spread: %d pts\nShow Forecast: %s\nID for GlobalVariables: %s",
                       unbalance_control ? "Enabled" : "Disabled", max_spread, (int)MathRound((Ask - Bid) / Point),
                       show_forecast ? "Enabled" : "Disabled", GV);
   Comment(txt);
}

//--- lifecycle ------------------------------------------------------
int OnInit()
{
   GV = Symbol() + "_" + IntegerToString(magic) + "_";
   maxEquity = AccountEquity();
   maxDrawdown = 0;
   Panel();
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   Comment("");
   ObjectDelete(0, BADGE);
   ObjectDelete(0, MCLINE);
}

void OnTick()
{
   double dd = AccountBalance() > 0 ? (AccountBalance() - AccountEquity()) / AccountBalance() : 0;
   if(!halted && dd >= account_risk)
   {
      Print("account_risk hit: drawdown ", DoubleToString(dd * 100, 1), "% - closing everything and stopping");
      CloseSide(OP_BUY);
      CloseSide(OP_SELL);
      halted = true;
   }

   if(!halted)
   {
      ManageSide(OP_BUY);
      ManageSide(OP_SELL);
   }
   Panel();
}
