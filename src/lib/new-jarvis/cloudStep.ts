// ---------------------------------------------------------------------------
// One website-agent step, the pure parts.
//
// A website agent has no computer, so its only hands are two text commands it
// can write instead of an answer:
//
//   <search>query</search>   → we search the web and give it the results
//   <read>https://…</read>   → we fetch the page and give it the text
//
// Plain text tags rather than tool calls, because the free models OpenRouter
// routes to do not all support tool calling, and every one of them can write a
// tag. At most MAX_REQUESTS of each per round, and only http(s) URLs to public
// hosts — the server does the fetching, so it must never be pointed inward.
// ---------------------------------------------------------------------------

export const MAX_REQUESTS = 3;
/** Rounds of search/read before the agent must report. */
export const MAX_ROUNDS = 2;
/** How much of one page goes back to the model. */
export const PAGE_CHARS = 5_000;

export interface Requests {
  search: string[];
  read: string[];
}

/** The search and read requests in a reply, de-duplicated and capped. Empty when it reported instead. */
export function requestsIn(reply: string): Requests {
  if (/<report>/i.test(reply)) return { search: [], read: [] };
  const grab = (tag: string) =>
    [...reply.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "gi"))]
      .map((m) => m[1].replace(/\s+/g, " ").trim())
      .filter(Boolean);
  const search = [...new Set(grab("search").map((q) => q.slice(0, 200)))].slice(0, MAX_REQUESTS);
  const read = [...new Set(grab("read").filter(safeUrl))].slice(0, MAX_REQUESTS);
  return { search, read };
}

/**
 * Only public web addresses. The server fetches these, so anything that could
 * reach the server's own network — localhost, private ranges, metadata
 * endpoints, bare hostnames — is refused.
 */
export function safeUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (u.username || u.password) return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h.includes(".") || h.endsWith(".local") || h.endsWith(".internal") || h === "localhost" || h.endsWith(".localhost")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) {
      return false;
    }
  }
  if (h.includes(":")) return false; // IPv6 literals: refuse rather than reason about them
  return true;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

function decode(s: string): string {
  return s
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/ /g, " ");
}

/** Readable text from a page: scripts, styles and navigation dropped, whitespace collapsed. */
export function pageText(html: string, max = PAGE_CHARS): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const text = decode(body)
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l) => l.length > 1)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  const head = title ? `${decode(title).trim()}\n\n` : "";
  return (head + text).slice(0, max);
}

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

/**
 * Results out of DuckDuckGo's plain-HTML page (no key, no cost). Its links go
 * through a redirect (`/l/?uddg=<real url>`); the real address is unwrapped.
 */
export function ddgResults(html: string, max = 6): SearchHit[] {
  const hits: SearchHit[] = [];
  const blocks = html.split(/class="result(?:\s|__body|")/i).slice(1);
  for (const b of blocks) {
    const a = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(b);
    if (!a) continue;
    let url = decode(a[1]);
    const wrapped = /[?&]uddg=([^&]+)/.exec(url);
    if (wrapped) url = decodeURIComponent(wrapped[1]);
    if (url.startsWith("//")) url = `https:${url}`;
    if (!safeUrl(url) || /duckduckgo\.com\/y\.js/.test(url)) continue; // ads
    const snip = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i.exec(b)?.[1] ?? "";
    const strip = (s: string) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    if (hits.some((h) => h.url === url)) continue;
    hits.push({ title: strip(a[2]).slice(0, 160), url, snippet: strip(snip).slice(0, 300) });
    if (hits.length >= max) break;
  }
  return hits;
}

/** What the model gets back after a round of searches and reads. */
export function resultsMessage(found: { search: { q: string; hits: SearchHit[] | string }[]; read: { url: string; text: string }[] }, lastRound: boolean): string {
  const parts: string[] = [];
  for (const s of found.search) {
    parts.push(
      `<search_results query="${s.q.replace(/"/g, "'")}">\n${
        typeof s.hits === "string"
          ? s.hits
          : s.hits.length
            ? s.hits.map((h, i) => `${i + 1}. ${h.title}\n   ${h.url}\n   ${h.snippet}`).join("\n")
            : "No results."
      }\n</search_results>`,
    );
  }
  for (const r of found.read) parts.push(`<page url="${r.url}">\n${r.text}\n</page>`);
  parts.push(
    lastRound
      ? "That was your last round. Write your report now — finish with the <report> block, including your rewritten notebook in \"pad\"."
      : "You can do one more round of <search>/<read>, or write your report now.",
  );
  return parts.join("\n\n");
}
