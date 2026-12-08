// ---------------------------------------------------------------------------
// Websites — the canonical key.
//
// "Avoid duplicate entries when the same URL is saved in multiple places" is
// this file. The same supplier pasted from a phone, a newsletter and a Google
// result arrives as three different strings:
//   https://www.acme-print.com/posters/?utm_source=mail&utm_campaign=spring
//   acme-print.com/posters
//   http://ACME-PRINT.com/posters/#gallery
// All three are one website, and this turns them into one key.
//
// Pure, exported, and unit tested, because every piece of the library — the
// derivation, the enrichment cache, the overrides and the memory row's
// external_id — is keyed on its output. A change here renames every stored
// key, so it is versioned by behaviour, not by accident.
// ---------------------------------------------------------------------------

/** Query parameters that identify a campaign, not a page. */
const TRACKING = [
  /^utm_/i,
  /^ga_/i,
  /^mc_/i,
  /^hsa_/i,
  /^(fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid)$/i,
  /^(igshid|igsh|si|feature|app|share_id|ref_src|ref_url)$/i,
  /^(mkt_tok|vero_id|_hsenc|_hsmi|oly_enc_id|oly_anon_id)$/i,
];

/** Hosts that are never a saved website: a dev server, a blob, a bare word. */
function hostIsReal(host: string): boolean {
  if (!host.includes(".")) return false;
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(host)) return false;
  if (/\.local$/i.test(host)) return false;
  return true;
}

/**
 * A scheme that is not http(s) and not a bare `host:port`. Worth naming,
 * because prefixing `https://` blindly turns `mailto:me@x.com` into a URL
 * whose HOST is x.com — the mail address of whoever sent the note would have
 * been filed as a website.
 */
const FOREIGN_SCHEME = /^[a-z][a-z0-9+.-]*:(?!\/\/)(?!\d)/i;

/** Give a bare string a scheme so `new URL` can read it. */
export function withScheme(text: string): string {
  const t = text.trim();
  if (!t) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
}

/** Parse anything that might be a web address. Returns null when it is not one. */
export function parseWebUrl(text: string): URL | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed) && FOREIGN_SCHEME.test(trimmed)) return null;
  const raw = withScheme(trimmed);
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  // Credentials in the authority are never something to file and open later.
  if (u.username || u.password) return null;
  if (!hostIsReal(u.hostname)) return null;
  return u;
}

export function isWebUrl(text: string): boolean {
  return parseWebUrl(text) !== null;
}

/**
 * The dedupe key: scheme dropped, host lowercased and de-`www.`'d, tracking
 * parameters removed, remaining parameters sorted, fragment dropped, trailing
 * slash dropped.
 *
 * The fragment goes because a saved link to `#gallery` and one to `#contact`
 * are the same website; a hash ROUTE (`#/dashboard`) would be lost with it,
 * which is a real but rare cost, and far cheaper than filing one site twice.
 */
export function urlKey(text: string): string {
  const u = parseWebUrl(text);
  if (!u) return "";
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const port = u.port && u.port !== "80" && u.port !== "443" ? `:${u.port}` : "";

  const params = [...u.searchParams.entries()]
    .filter(([k]) => !TRACKING.some((re) => re.test(k)))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  // Re-encoded, not pasted back raw: searchParams DECODES on the way out, so
  // `?q=poster+frames` would otherwise become a key with a literal space in
  // it — fine as a map key, wrong the moment it is used as a URL again.
  const query = params.length
    ? "?" + params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")
    : "";

  let path = u.pathname.replace(/\/+$/, "");
  if (path === "/") path = "";

  return `${host}${port}${path}${query}`;
}

/** The URL to actually open: the key, put back together as https. */
export function canonicalUrl(text: string): string {
  const u = parseWebUrl(text);
  if (!u) return "";
  const key = urlKey(text);
  return key ? `https://${key}` : "";
}

/** Bare host, for the domain filter and the card's second line. */
export function domainOf(text: string): string {
  const u = parseWebUrl(text);
  return u ? u.hostname.toLowerCase().replace(/^www\./, "") : "";
}

/**
 * The company-ish name behind a domain: "acme-print.com" → "Acme Print".
 * Used only as a last resort title, when no source named the site and the page
 * could not be read.
 */
export function nameFromDomain(text: string): string {
  const host = domainOf(text);
  if (!host) return text.trim();
  const parts = host.split(".");
  // Drop the public suffix, and a country code behind it ("co.uk", "com.au").
  let base = parts[0];
  if (parts.length > 2 && /^(www|app|shop|store|my|en|go|get|the)$/i.test(parts[0])) {
    base = parts[1];
  }
  return base
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** A favicon that needs no key and no scraping. */
export function faviconUrl(text: string, size = 64): string {
  const host = domainOf(text);
  if (!host) return "";
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=${size}`;
}

/** Every web address inside a block of text — how notes give up their links. */
export function urlsInText(text: string): string[] {
  if (!text) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    // Markdown and prose glue punctuation onto the end of a URL.
    const trimmed = raw.replace(/[),.;:!?'"\]}>]+$/, "");
    const key = urlKey(trimmed);
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  };
  for (const m of text.matchAll(/https?:\/\/[^\s<>"'`()[\]{}]+/gi)) push(m[0]);
  // Bare domains people paste without a scheme, but only ones that look like a
  // real address — a sentence with "e.g." in it must not become a website.
  for (const m of text.matchAll(
    /(?<![@\w/.-])((?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)*\.(?:com|net|org|io|co|dev|app|ai|shop|store|uk|us|ca|au|de|fr|es|it|nl|eu|info|biz|me|tv|xyz|gg|so|sh)(?:\/[^\s<>"'`()[\]{}]*)?)/gi,
  )) {
    push(m[1]);
  }
  return out;
}
