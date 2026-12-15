// ---------------------------------------------------------------------------
// Where the v2 warriors may be shown.
//
// The Angel and Demon warriors were shaped by Tencent Hunyuan3D-2, whose
// community licence does not apply in the European Union, the United Kingdom
// or South Korea, and forbids using or displaying its outputs there (§5c).
// Visitors from those places get the older per-fighter soldiers instead —
// the same fallback the game uses when a warrior fails to load.
//
// The country comes from Cloudflare's CF-IPCountry header on the hub. No
// header (local dev) means not outside; an unknown answer from the server
// means "don't show" (see warriorsAllowed in babylon/soldier.ts).
// ---------------------------------------------------------------------------

/** The 27 EU member states, the United Kingdom and South Korea (ISO 3166-1 alpha-2). */
export const OUTSIDE_TERRITORY: ReadonlySet<string> = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "GB", "KR",
]);

/** May the Hunyuan-made warriors be shown to a visitor from this country? */
export function warriorsAllowedIn(country: string | null | undefined): boolean {
  if (!country) return true;
  const c = country.trim().toUpperCase();
  // Cloudflare's own codes: XX = unknown, T1 = Tor. Neither proves the visitor is inside.
  if (c === "XX" || c === "T1") return false;
  return !OUTSIDE_TERRITORY.has(c);
}
