// ---------------------------------------------------------------------------
// Plain http on the live site is sent to https (owner, 2026-12-17). It was
// serving the sign-in page unencrypted.
//
// Only the public hostnames are touched. localhost, a LAN address or a tunnel
// used for development has no certificate, so redirecting it would break it.
// ---------------------------------------------------------------------------

const HTTPS_HOSTS = new Set([
  "bighomieai.com",
  "www.bighomieai.com",
  // Legacy Miles Shop — the same Worker on its own domain (lib/shop/site.ts).
  "legacymileshop.com",
  "www.legacymileshop.com",
]);

/**
 * The https address a request should be sent to, or null to leave it alone.
 *
 * `forwardedProto` is what Cloudflare says the visitor used. Anything other
 * than an explicit "http" is left alone, so a missing header can never turn
 * into a redirect loop.
 */
export function httpsRedirect(host: string | null, forwardedProto: string | null, pathAndSearch: string): string | null {
  const name = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  if (!HTTPS_HOSTS.has(name)) return null;
  if (forwardedProto?.split(",")[0].trim().toLowerCase() !== "http") return null;
  return `https://${name}${pathAndSearch}`;
}
