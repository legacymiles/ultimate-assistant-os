//+------------------------------------------------------------------+
//| EaLabReporter.mq4 - EA Lab's eyes inside a live MT4 terminal.     |
//|                                                                   |
//| MetaTrader has no API and no command line that will tell an       |
//| outside program what an account is doing. This is the workaround: |
//| a tiny EA that sits on its own chart and writes the account state |
//| into the terminal's own Files folder every 30 seconds. The EA Lab |
//| runner copies that file out and puts it on the sheet.             |
//|                                                                   |
//| It places no orders and reads no inputs. It is deliberately the   |
//| most boring program in this repository: anything clever here runs |
//| beside real money.                                                |
//+------------------------------------------------------------------+
#property copyright "EA Lab"
#property strict

#define REPORT_FILE "ea-lab-report.json"
#define EVERY_SECONDS 30

//--- JSON needs its quotes and backslashes escaped or the runner cannot parse
//--- the file at all; order comments come from other people's EAs and do
//--- contain both.
string JsonEscape(string s)
{
   string out = "";
   int n = StringLen(s);
   for(int i = 0; i < n; i++)
   {
      ushort c = StringGetCharacter(s, i);
      if(c == '"')       out += "\\\"";
      else if(c == '\\') out += "\\\\";
      else if(c == '\n') out += "\\n";
      else if(c == '\r') out += "\\r";
      else if(c == '\t') out += "\\t";
      else if(c < 32)    out += " ";
      else               out += ShortToString(c);
   }
   return out;
}

int OnInit()
{
   EventSetTimer(EVERY_SECONDS);
   WriteReport();
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason) { EventKillTimer(); }

void OnTimer() { WriteReport(); }

void WriteReport()
{
   int    positions = 0;
   double lots      = 0.0;
   double openPl    = 0.0;
   string names     = "";

   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      positions++;
      lots   += OrderLots();
      openPl += OrderProfit() + OrderSwap() + OrderCommission();

      //--- An EA cannot enumerate the other EAs on other charts, but almost
      //--- every one of them stamps its name into the order comment, so the
      //--- distinct comments are the best honest answer to "what is running".
      string tag = OrderComment();
      if(StringLen(tag) > 0 && StringFind(names, "\"" + tag + "\"") < 0)
      {
         if(StringLen(names) > 0) names += ",";
         names += "\"" + JsonEscape(tag) + "\"";
      }
   }

   //--- FILE_COMMON is deliberately NOT used: the file stays inside this
   //--- terminal's own sandbox, and the runner copies it out by path.
   int h = FileOpen(REPORT_FILE, FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) return;

   string json = "{";
   json += "\"login\":"        + IntegerToString(AccountNumber())                  + ",";
   json += "\"server\":\""     + JsonEscape(AccountServer())                       + "\",";
   json += "\"currency\":\""   + JsonEscape(AccountCurrency())                     + "\",";
   json += "\"balance\":"      + DoubleToString(AccountBalance(), 2)               + ",";
   json += "\"equity\":"       + DoubleToString(AccountEquity(), 2)                + ",";
   json += "\"margin\":"       + DoubleToString(AccountMargin(), 2)                + ",";
   json += "\"freeMargin\":"   + DoubleToString(AccountFreeMargin(), 2)            + ",";
   json += "\"openPositions\":"+ IntegerToString(positions)                        + ",";
   json += "\"openLots\":"     + DoubleToString(lots, 2)                           + ",";
   json += "\"openProfit\":"   + DoubleToString(openPl, 2)                         + ",";
   json += "\"leverage\":"     + IntegerToString(AccountLeverage())                + ",";
   json += "\"tradeAllowed\":" + (IsTradeAllowed() ? "true" : "false")             + ",";
   json += "\"running\":["     + names                                             + "],";
   json += "\"platform\":\"mt4\",";
   json += "\"at\":"           + IntegerToString((long)TimeCurrent()) + "000";
   json += "}";

   FileWriteString(h, json);
   FileClose(h);
}
