import { DEFAULT_MODEL, aiFetch } from "@/lib/ai/provider";
import { dedupeNews, normalizeOpportunities, parseRss, ruleScore, salvagePlays, type NewsItem, type Opportunity } from "@/lib/money-agents/radar";
import { aiReady } from "@/lib/money-agents/server/ai";
import { parseJsonLoose } from "@/lib/social-import/understand";
import { searchNews } from "@/lib/search/client";

export const runtime = "nodejs";
// 300 matches the other long routes. A Vercel-era knob: on Cloudflare the Worker's CPU limit governs.
export const maxDuration = 300;

// GET ?fresh=1 → { plays, news, by, at, warning? }
//
// The Opportunity Radar's feed: the last week's market news from Google News
// (DuckDuckGo if that fails), read by the AI with a 40-year desk trader's rules
// (scholar skill): why it could pay, what could go wrong, how a regular person
// gets in, and when the dated catalyst is. No AI key → a keyword scorer, still
// useful, clearly labelled. Cached 20 minutes per server instance so a phone
// and a laptop opening the tab at once don't double the AI bill.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

const QUERIES = [
  "biggest IPO filing",
  "IPO date set valuation",
  "CPI inflation report stocks gold",
  "Federal Reserve rate decision markets",
  "gold price record",
  "XRP ETF SEC",
  "crypto bill government adoption",
  "record profit margin earnings beat",
  "dividend increase raises payout",
  "stock soars approval contract",
];

const TTL = 20 * 60 * 1000;

/**
 * Ten plays with reasoning is a long answer, so this asks for more room than
 * the shared helper gives — and a reply cut off mid-list still keeps every
 * play written before the cut (salvagePlays) instead of losing them all.
 */
async function askPlays(system: string, user: string): Promise<unknown> {
  const res = await aiFetch({
    method: "POST",
    body: JSON.stringify({
      model: process.env.AI_MODEL || DEFAULT_MODEL,
      temperature: 0.3,
      max_tokens: 12000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(200_000),
  });
  if (!res.ok) throw new Error(`AI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  const reply = body?.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw new Error("The AI returned an empty reply.");
  try {
    return parseJsonLoose(reply);
  } catch {
    const saved = salvagePlays(reply);
    if (saved.plays.length) return saved;
    throw new Error("The AI's reply wasn't readable.");
  }
}
let cache: { at: number; body: Record<string, unknown> } | null = null;

async function googleNews(q: string): Promise<NewsItem[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:7d`)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10_000) });
    return res.ok ? parseRss(await res.text(), 12) : [];
  } catch {
    return [];
  }
}

/**
 * The backup when the Google News RSS feed fails, now through the centralized
 * search service (lib/search) rather than a DuckDuckGo scrape of its own.
 *
 * Two things improved by moving: it asks for the NEWS kind, so most rows come
 * back with a real publication date where the scrape could only send "" — and
 * `publishedAt` is what the analyst below reasons about when it separates a
 * scheduled catalyst from stale news. And the week-long window is a parameter
 * now (`freshness`) instead of DuckDuckGo's `df=w`, so it means the same thing
 * whichever provider serves it.
 */
async function newsBackup(q: string): Promise<NewsItem[]> {
  try {
    const response = await searchNews(q, {
      limit: 6,
      freshness: "week",
      app: "money-agents/radar",
    });
    return response.results.map((result) => ({
      title: result.title,
      url: result.url,
      source: result.source,
      publishedAt: result.publishedAt ?? "",
    }));
  } catch {
    return [];
  }
}

const SYSTEM = [
  "You are the Opportunity Radar's analyst: a 40-year Wall Street desk trader and behavioural-finance expert who explains plays to a smart regular person in plain words.",
  "From the news list, pick the 10 stories with the biggest realistic money opportunity in the next days to 2 years: once-in-a-lifetime IPOs, scheduled macro releases (CPI, jobs, Fed) that move gold/stocks, adoption or regulation news (e.g. crypto ETFs, government use), companies with standout margins, dividends or growth.",
  "Your rules: (1) Separate scheduled catalysts (known date — where the predictable big moves cluster) from surprise news. (2) Ask whether it is already priced in — a story after a big run is usually late. (3) For IPOs, say day-one pops mostly go to insiders and the ~180-day lock-up expiry often gives a cheaper entry. (4) Say exactly how a US regular person gets exposure (the ticker, an ETF, a broker that offers it) — or plainly that they can't yet (private company, foreign-only listing). (5) Name the main way it loses money. (6) Never invent a number, date or ticker; leave a field empty when the story doesn't support it. (7) Score 0–100 = size of the possible move × likelihood × how soon; hype without substance scores low.",
  "The owner invests from the US: prefer plays a US investor can act on; skip local-only stories from other countries unless they are globally significant (like Africa's biggest IPO).",
  "This is education and reasoning, not financial advice. Respond ONLY with minified JSON.",
].join(" ");

export async function GET(req: Request) {
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";
  if (!fresh && cache && Date.now() - cache.at < TTL) return Response.json({ ...cache.body, cached: true });

  let lists = await Promise.all(QUERIES.map(googleNews));
  if (!lists.flat().length) lists = await Promise.all(QUERIES.slice(0, 6).map((q) => newsBackup(q)));
  const news = dedupeNews(lists.flat()).slice(0, 70);

  if (!news.length) {
    return Response.json({
      plays: [],
      news: [],
      by: "none",
      at: new Date().toISOString(),
      warning: "The news sources didn't answer just now. Try Refresh in a minute.",
    });
  }

  const byRules = (): Opportunity[] => news.map((n) => ruleScore(n)).sort((a, b) => b.score - a.score).slice(0, 20);

  if (!aiReady()) {
    const body = {
      plays: byRules(),
      news: news.slice(0, 40),
      by: "rules",
      at: new Date().toISOString(),
      warning: "No AI key is set, so plays are ranked by keywords only. Add one in Jarvis › Profile › Connections for the full reasoning.",
    };
    cache = { at: Date.now(), body };
    return Response.json(body);
  }

  try {
    const today = new Date().toISOString().slice(0, 10);
    const raw = await askPlays(
      SYSTEM,
      [
        `Today is ${today}.`,
        "News (newest first):",
        ...news.map((n, i) => `${i + 1}. ${n.title} — ${n.source}${n.publishedAt ? ` (${n.publishedAt.slice(0, 10)})` : ""}\n   ${n.url}`),
        "",
        'Return {"plays":[{"url":"exact url from the list","title":"short plain-words headline","kind":"ipo|macro|gold|crypto|stock|dividend|policy","score":0,"horizon":"today|weeks|months|years","why":"2 short sentences: why it could pay","risk":"1 short sentence: how it loses money","howToGetIn":"1 short sentence: ticker/ETF/broker, or why you can\'t yet","watch":["Yahoo symbols e.g. GC=F, ^GSPC, XRP-USD, MU"],"catalystDate":"YYYY-MM-DD or empty"}]}',
      ].join("\n"),
    );
    let plays = normalizeOpportunities(raw, news);
    if (plays.length < 4) plays = [...plays, ...byRules().filter((r) => !plays.some((p) => p.url === r.url))].slice(0, 16);
    const body = { plays, news: news.slice(0, 40), by: "ai", at: new Date().toISOString() };
    cache = { at: Date.now(), body };
    return Response.json(body);
  } catch (err) {
    console.error("[money-agents/radar/feed] AI failed:", err);
    return Response.json({
      plays: byRules(),
      news: news.slice(0, 40),
      by: "rules",
      at: new Date().toISOString(),
      warning: "The AI step didn't answer, so plays are ranked by keywords for now. Refresh in a minute for the full reasoning.",
    });
  }
}
