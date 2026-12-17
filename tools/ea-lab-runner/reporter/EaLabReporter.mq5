//+------------------------------------------------------------------+
//| EaLabReporter.mq5 - EA Lab's eyes inside a live MT5 terminal.     |
//|                                                                   |
//| The MT4 twin of this file explains why it exists. MT5 differs in  |
//| three ways that matter: positions and orders are separate things, |
//| account figures come from AccountInfo* rather than Account*, and  |
//| a position carries its EA's magic number, so "what is running"    |
//| can be answered better than by reading comments.                  |
//+------------------------------------------------------------------+
#property copyright "EA Lab"

#define REPORT_FILE "ea-lab-report.json"
#define EVERY_SECONDS 30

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

   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      positions++;
      lots   += PositionGetDouble(POSITION_VOLUME);
      openPl += PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);

      string tag = PositionGetString(POSITION_COMMENT);
      if(StringLen(tag) == 0)
      {
         long magic = PositionGetInteger(POSITION_MAGIC);
         if(magic != 0) tag = "magic " + IntegerToString(magic);
      }
      if(StringLen(tag) > 0 && StringFind(names, "\"" + tag + "\"") < 0)
      {
         if(StringLen(names) > 0) names += ",";
         names += "\"" + JsonEscape(tag) + "\"";
      }
   }

   int h = FileOpen(REPORT_FILE, FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) return;

   string json = "{";
   json += "\"login\":"        + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))          + ",";
   json += "\"server\":\""     + JsonEscape(AccountInfoString(ACCOUNT_SERVER))               + "\",";
   json += "\"currency\":\""   + JsonEscape(AccountInfoString(ACCOUNT_CURRENCY))             + "\",";
   json += "\"balance\":"      + DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE), 2)       + ",";
   json += "\"equity\":"       + DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY), 2)        + ",";
   json += "\"margin\":"       + DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN), 2)        + ",";
   json += "\"freeMargin\":"   + DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN_FREE), 2)   + ",";
   json += "\"openPositions\":"+ IntegerToString(positions)                                  + ",";
   json += "\"openLots\":"     + DoubleToString(lots, 2)                                     + ",";
   json += "\"openProfit\":"   + DoubleToString(openPl, 2)                                   + ",";
   json += "\"leverage\":"     + IntegerToString(AccountInfoInteger(ACCOUNT_LEVERAGE))       + ",";
   json += "\"tradeAllowed\":" + (AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) ? "true" : "false") + ",";
   json += "\"running\":["     + names                                                       + "],";
   json += "\"platform\":\"mt5\",";
   json += "\"at\":"           + IntegerToString((long)TimeCurrent()) + "000";
   json += "}";

   FileWriteString(h, json);
   FileClose(h);
}
