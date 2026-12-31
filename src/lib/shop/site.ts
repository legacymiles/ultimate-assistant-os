// ---------------------------------------------------------------------------
// Legacy Miles Shop — DTF Studio on its own domain (owner, 2026-12-30:
// "copy my app dtf studio app and rename it legacy miles shop inside of the app
// and push it live … it should not be connected to jarvis. it shouldnt have a
// back button to take this to jarvis but it can keep the jarvis harness").
//
// ONE code base, two front doors. The same Worker answers legacymileshop.com
// and bighomieai.com; on the shop's host only the shop's pages exist, the
// name on every page is Legacy Miles Shop, and every other hub page sends the
// visitor back to the shop. The APIs are left alone, so the AI artist, the
// drawing on the owner's PC and the print queue (the harness) all keep working,
// and every improvement to DTF Studio reaches the shop with no second copy to
// keep in step.
//
// Pure: no Next, no fetch. Used by middleware, the DTF layouts and the tests.
// ---------------------------------------------------------------------------

export const SHOP_HOSTS = ["legacymileshop.com", "www.legacymileshop.com"] as const;

/** The address links and link previews use. */
export const SHOP_ORIGIN = "https://legacymileshop.com";

export const SHOP_NAME = "Legacy Miles Shop";

/** What the DTF pages call themselves on each front door. */
export type DtfBrand = {
  shop: boolean;
  /** Full name, for titles and screen readers. */
  name: string;
  /** The big italic word of the wordmark. */
  mark: string;
  /** The small caps word after it. */
  sub: string;
};

export const HUB_BRAND: DtfBrand = { shop: false, name: "DTF Studio", mark: "DTF", sub: "Studio" };
export const SHOP_BRAND: DtfBrand = { shop: true, name: SHOP_NAME, mark: "Legacy Miles", sub: "Shop" };

/** Host header → bare lower-case name, port dropped. */
function hostName(host: string | null | undefined): string {
  return (host ?? "").trim().toLowerCase().replace(/:\d+$/, "");
}

export function isShopHost(host: string | null | undefined): boolean {
  const name = hostName(host);
  if ((SHOP_HOSTS as readonly string[]).includes(name)) return true;
  // Local testing: shop.localhost:<port> behaves like the shop.
  return name === "shop.localhost";
}

export function brandFor(host: string | null | undefined): DtfBrand {
  return isShopHost(host) ? SHOP_BRAND : HUB_BRAND;
}

/** The shop's home: the garment studio itself. */
export const SHOP_HOME = "/apps/dtf-studio";

/** Its own sign-in page, so a customer never sees the hub's. */
export const SHOP_SIGN_IN = "/apps/dtf-studio/sign-in";

/** Pages the shop's host may show. Everything else is the hub's. */
const SHOP_PAGES = ["/apps/dtf-studio", "/apps/dtf-production", "/auth", "/legal"];

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

export type ShopRoute =
  /** Serve this path instead, keeping the address bar as it is. */
  | { kind: "rewrite"; to: string }
  /** Send the visitor here (a hub page asked for on the shop's host). */
  | { kind: "redirect"; to: string }
  /** Leave it alone. */
  | { kind: "pass" };

/**
 * What the shop's host does with a request path. Only called for the shop's
 * host — the hub's own host never goes through here.
 */
export function shopRoute(path: string): ShopRoute {
  if (path === "/" || path === "") return { kind: "rewrite", to: SHOP_HOME };
  // The shop's own sign-in in place of the hub's, at the address every
  // "Sign in" link in the studio already uses.
  if (under(path, "/login")) return { kind: "rewrite", to: SHOP_SIGN_IN };
  // APIs stay as they are: the harness, the artist, the queue, the print
  // station and Stripe all call them, and each already checks who may.
  if (under(path, "/api")) return { kind: "pass" };
  if (path.startsWith("/_next/")) return { kind: "pass" };
  // Static files from public/ (fonts, models, the garment photos, the icon).
  if (/\.[a-z0-9]{2,5}$/i.test(path)) return { kind: "pass" };
  if (SHOP_PAGES.some((p) => under(path, p))) return { kind: "pass" };
  // Jarvis, the hub's front page, every other app: not part of the shop.
  return { kind: "redirect", to: "/" };
}
