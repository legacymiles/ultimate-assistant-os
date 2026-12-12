// ---------------------------------------------------------------------------
// Artist Persona Studio — the research collector.
//
// The research agent does not browse on its own. This module gathers the
// evidence first, so every finding can point at a source that was actually
// read. The preferred search provider is the owner's central Jarvis Search
// service (the `jarvis-search` skill); when that is not configured in this
// checkout it falls back to the public Bing RSS feed, Wikipedia and
// MusicBrainz. Nothing here scrapes a search results page.
//
// Server-only: it makes outbound requests and holds the AI call.
// ---------------------------------------------------------------------------

import "server-only";

import { DEFAULT_MODEL, aiConfigured, aiFetch } from "@/lib/ai/provider";
import type { ArtistCatalogue, ResearchDossier } from "./persona";
import {
  type ResearchSourceInput,
  researchSystem,
  researchUser,
  sanitizeResearch,
} from "./research";

const UA = { "user-agent": "UltimateAssistantOS/1.0 (artist research; private studio)" };
const PAGE_LIMIT = 6_000;

interface SearchResult {
  title: string;
  url: string;
  description: string;
  provider: string;
}

function decode(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(html: string): string {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
      .replace(/<header[\s\S]*?<\/header>/gi, " ")
      .replace(/<footer[\s\S]*?<\/footer>/gi, " "),
  ).slice(0, PAGE_LIMIT);
}

function publicUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === "0.0.0.0" ||
      host === "::1"
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

// ----- the central Jarvis Search service ----------------------------------

async function jarvisSearch(query: string): Promise<SearchResult[]> {
  const base = (process.env.JARVIS_SEARCH_URL ?? "").trim();
  const key = (process.env.JARVIS_SEARCH_KEY ?? "").trim();
  if (!base) return [];
  try {
    const res = await fetch(base, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(key ? { authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({ query, extract: 2, app: "artist-persona-studio" }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { results?: { title?: string; url?: string; description?: string; content?: { text?: string } }[] };
    return (body.results ?? [])
      .filter((r) => r.url && publicUrl(r.url))
      .map((r) => ({
        title: r.title ?? r.url ?? "",
        url: r.url as string,
        description: [r.description, r.content?.text].filter(Boolean).join(" ").slice(0, PAGE_LIMIT),
        provider: "Jarvis Search",
      }));
  } catch {
    return [];
  }
}

// ----- public fallbacks ----------------------------------------------------

async function bingRss(query: string): Promise<SearchResult[]> {
  try {
    const url = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6);
    return items
      .map((match) => {
        const block = match[1];
        const title = decode(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
        const link = decode(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
        const description = decode(block.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? "");
        return { title, url: link, description, provider: "Bing RSS" };
      })
      .filter((r) => r.url && publicUrl(r.url));
  } catch {
    return [];
  }
}

async function googleNews(query: string): Promise<SearchResult[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return [];
    const xml = await res.text();
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
      .slice(0, 6)
      .map((match) => {
        const block = match[1];
        return {
          title: decode(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ""),
          url: decode(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? ""),
          description: decode(block.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? ""),
          provider: "Google News RSS",
        };
      })
      .filter((r) => r.url && publicUrl(r.url));
  } catch {
    return [];
  }
}

async function wikipedia(artist: string): Promise<ResearchSourceInput | null> {
  try {
    // The summary endpoint is one paragraph. The full extract carries the
    // "Musical style" / "Artistry" sections, which is exactly the material the
    // research agent needs for voice, cadence and influences.
    const title = artist.replace(/\s+/g, "_");
    const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`;
    const res = await fetch(url, { headers: { ...UA, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      query?: { pages?: Record<string, { title?: string; extract?: string; missing?: string }> };
    };
    const page = Object.values(body.query?.pages ?? {})[0];
    if (!page?.extract) return null;
    return {
      title: page.title ?? artist,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent((page.title ?? artist).replace(/\s+/g, "_"))}`,
      provider: "Wikipedia",
      snippet: "Full article extract",
      text: page.extract.slice(0, PAGE_LIMIT),
      read: true,
    };
  } catch {
    return null;
  }
}

async function musicbrainz(artist: string): Promise<ResearchSourceInput | null> {
  try {
    const res = await fetch(
      `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(artist)}&fmt=json&limit=1`,
      { headers: { ...UA, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(12_000) },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      artists?: {
        id?: string;
        name?: string;
        type?: string;
        country?: string;
        area?: { name?: string };
        "life-span"?: { begin?: string };
        tags?: { name?: string; count?: number }[];
      }[];
    };
    const found = body.artists?.[0];
    if (!found?.id) return null;
    const tags = (found.tags ?? []).sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, 10).map((t) => t.name).filter(Boolean);
    return {
      title: `MusicBrainz: ${found.name ?? artist}`,
      url: `https://musicbrainz.org/artist/${found.id}`,
      provider: "MusicBrainz",
      snippet: tags.join(", "),
      text: [
        `Name: ${found.name ?? artist}`,
        found.type ? `Type: ${found.type}` : "",
        found.country ? `Country: ${found.country}` : "",
        found.area?.name ? `Area: ${found.area.name}` : "",
        found["life-span"]?.begin ? `Active from: ${found["life-span"].begin}` : "",
        tags.length ? `Tags/genres: ${tags.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      read: true,
    };
  } catch {
    return null;
  }
}

async function readPage(url: string): Promise<string | null> {
  const parsed = publicUrl(url);
  if (!parsed) return null;
  try {
    const res = await fetch(parsed, {
      headers: { ...UA, accept: "text/html,application/xhtml+xml" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("html") && !type.includes("text")) return null;
    const html = await res.text();
    if (html.length > 2_000_000) return null;
    const text = stripHtml(html);
    return text.length > 400 ? text : null;
  } catch {
    return null;
  }
}

// ----- the collector -------------------------------------------------------

export interface CollectedResearch {
  sources: ResearchSourceInput[];
  provider: string;
  queries: string[];
}

export async function collectResearch(artist: string, catalogue: ArtistCatalogue | null): Promise<CollectedResearch> {
  const queries = [
    `${artist} "vocal style" review`,
    `${artist} interview singing voice technique`,
    `${artist} ad libs background vocals producer interview`,
    `${artist} album review vocals harmonies`,
    `${artist} musical style artistry`,
    `site:allmusic.com ${artist}`,
    `site:pitchfork.com ${artist} review`,
    `site:rollingstone.com ${artist} interview`,
    `${artist} "vocal range"`,
    `${artist} signature ad lib catchphrase`,
    `${artist} producer tag adlib`,
  ];

  const central = await jarvisSearch(queries[0]);
  const usedCentral = central.length > 0;
  const provider = usedCentral ? "Jarvis Search" : "Bing RSS + Google News + Wikipedia + MusicBrainz";

  const [wiki, mb] = await Promise.all([wikipedia(artist), musicbrainz(artist)]);
  const searches = usedCentral
    ? await Promise.all(queries.slice(1, 7).map((q) => jarvisSearch(q)))
    : await Promise.all([
        ...queries.slice(0, 6).map((q) => bingRss(q)),
        ...queries.slice(0, 2).map((q) => googleNews(`${artist} interview vocals`)),
        ...queries.slice(6).map((q) => bingRss(q)),
      ]);

  const seen = new Set<string>();
  const results: SearchResult[] = [];
  for (const list of searches) {
    for (const item of list) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      results.push(item);
    }
  }

  // Prefer pages that are actually about the music. YouTube and lyric sites
  // cannot be read here, and a news story about an arrest is not vocal
  // evidence; domain and wording decide what gets fetched first.
  const priority = (r: SearchResult): number => {
    const host = (() => {
      try {
        return new URL(r.url).hostname.replace(/^www\./, "");
      } catch {
        return "";
      }
    })();
    let score = 0;
    if (/allmusic|pitchfork|rollingstone|complex|xxlmag|theguardian|npr|spin|billboard/.test(host)) score += 6;
    if (/wikipedia/.test(host)) score += 3;
    if (/youtube|youtu\.be|tiktok|instagram|facebook/.test(host)) score -= 8;
    if (/voice|vocal|sing|rap|style|review|interview/.test(`${r.title} ${r.description}`.toLowerCase())) score += 2;
    return score;
  };
  results.sort((a, b) => priority(b) - priority(a));
  const readable = results.filter((r) => !/youtube|youtu\.be|tiktok|instagram|facebook/.test(r.url)).slice(0, 6);
  const pages = await Promise.all(readable.slice(0, 4).map((r) => readPage(r.url)));

  const sources: ResearchSourceInput[] = [];
  const sourceUrls = new Set<string>();
  const addSource = (source: ResearchSourceInput) => {
    if (sourceUrls.has(source.url)) return;
    sourceUrls.add(source.url);
    sources.push(source);
  };
  if (wiki) addSource(wiki);
  if (mb) addSource(mb);

  readable.forEach((result, i) => {
    const text = pages[i];
    addSource({
      title: result.title,
      url: result.url,
      provider: result.provider,
      snippet: result.description,
      text: text ?? undefined,
      read: !!text,
    });
  });

  if (catalogue?.topTracks?.length) {
    addSource({
      title: `Catalogue: ${catalogue.name}`,
      url: "https://www.deezer.com/",
      provider: catalogue.source ?? "Catalogue",
      snippet: catalogue.topTracks.map((t) => t.title).slice(0, 8).join(", "),
      text: `Known recordings: ${catalogue.topTracks.map((t) => t.title).join("; ")}. Genres: ${(catalogue.genres ?? []).join(", ")}.`,
      read: true,
    });
  }

  return { sources: sources.slice(0, 12), provider, queries };
}

/**
 * Run the research agent over the collected sources.
 *
 * Null when no AI key or the model cannot answer. The caller keeps the
 * catalogue-only persona in that case; it does not pretend research happened.
 */
export async function researchArtist(
  artist: string,
  catalogue: ArtistCatalogue | null,
): Promise<{ dossier: ResearchDossier; provider: string; queries: string[]; sourcesRead: number } | null> {
  if (!aiConfigured()) return null;
  const { sources, provider, queries } = await collectResearch(artist, catalogue);
  if (!sources.length) return null;

  const model = process.env.MUSIC_MODEL || process.env.AI_MODEL || DEFAULT_MODEL;
  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.35,
        max_tokens: 7_000,
        reasoning: { max_tokens: 1_500 },
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: researchSystem() },
          { role: "user", content: researchUser(artist, catalogue, sources) },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = readJson(String(data?.choices?.[0]?.message?.content ?? ""));
    if (!raw) return null;
    const dossier = sanitizeResearch(raw, {
      sources,
      artist,
      searchProvider: provider,
      queries,
      catalogue,
    });
    return {
      dossier,
      provider,
      queries,
      sourcesRead: sources.filter((s) => s.read).length,
    };
  } catch {
    return null;
  }
}

function readJson(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1] : text).trim();
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}
