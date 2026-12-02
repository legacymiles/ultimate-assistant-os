// Grocery providers: the one seam between Cook Connect's shopping list and a
// store that can fill it.
//
// Every provider says up front what it can actually do. Instacart's developer
// platform, as documented (docs.instacart.com/developer_platform_api, read
// 2026-12-02), takes a list of line items and returns a link to a page it
// hosts, where the shopper picks a store, sees Instacart's own product matches,
// prices and substitutions, and checks out. It does not hand partners product
// search, prices, product photos or a cart API, so those capabilities are
// `false` here and the UI never pretends otherwise. A provider that does offer
// them later fills the same interface and the columns light up.
//
// Server-only: keys stay in process.env and never reach the browser.

export interface ProviderLineItem {
  name: string;
  display_text?: string;
  measurements: { quantity: number; unit: string }[];
}

export interface ProviderRetailer {
  key: string;
  name: string;
  logoUrl: string | null;
}

export interface HandoffRequest {
  title: string;
  items: ProviderLineItem[];
  /** Where "back to Cook Connect" on the provider's page should go. */
  linkbackUrl?: string;
  imageUrl?: string;
}

export interface HandoffResult {
  url: string;
  /** When the provider says the link stops working, if it does. */
  expiresAt: string | null;
}

export interface ProviderCapabilities {
  /** Sends the list to a page the provider hosts, where checkout happens. */
  hostedCheckout: boolean;
  /** Lists nearby stores for a postal code. */
  retailers: boolean;
  /** Returns real product matches (name, photo, size) to us. */
  productSearch: boolean;
  /** Returns real prices to us. */
  pricing: boolean;
}

export interface GroceryProvider {
  id: string;
  name: string;
  capabilities: ProviderCapabilities;
  /** Null when ready; otherwise what the owner must do to switch it on. */
  setupNeeded(): string | null;
  createHandoff(req: HandoffRequest): Promise<HandoffResult>;
  nearbyRetailers(postalCode: string, countryCode: "US" | "CA"): Promise<ProviderRetailer[]>;
}

/** A provider call that failed, with what to tell the shopper and what to log. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly userMessage: string,
  ) {
    super(message);
  }
}

/* ── Instacart ─────────────────────────────────────────────────── */

const INSTACART_HOSTS = {
  production: "https://connect.instacart.com",
  development: "https://connect.dev.instacart.tools",
} as const;

/** Shopping-list links live this many days (Instacart allows up to 365). */
const LINK_DAYS = 30;

export function instacartProvider(env: Record<string, string | undefined> = process.env): GroceryProvider {
  const key = env.INSTACART_API_KEY?.trim() ?? "";
  const host = env.INSTACART_ENV === "production" ? INSTACART_HOSTS.production : INSTACART_HOSTS.development;

  async function call(path: string, init: RequestInit): Promise<unknown> {
    let res: Response;
    try {
      res = await fetch(`${host}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
        },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new ProviderError(`instacart ${path}: ${String(err)}`, null,
        "Instacart didn't answer just now. Your list is saved — try again in a minute.");
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ProviderError(`instacart ${path} ${res.status}: ${text.slice(0, 300)}`, res.status,
        res.status === 401 || res.status === 403
          ? "Instacart turned down this site's key. The owner needs to check it in the admin panel."
          : "Instacart couldn't take this list just now. Your list is saved — try again in a minute.");
    }
    return res.json();
  }

  return {
    id: "instacart",
    name: "Instacart",
    capabilities: { hostedCheckout: true, retailers: true, productSearch: false, pricing: false },

    setupNeeded() {
      if (key) return null;
      return "Instacart isn't connected yet. Apply for Developer Platform access at "
        + "instacart.com/company/business/developers, create a key in the Instacart developer dashboard, "
        + "then set INSTACART_API_KEY (and INSTACART_ENV=production once Instacart approves the launch).";
    },

    async createHandoff(req) {
      const body = {
        title: req.title.slice(0, 200),
        link_type: "shopping_list",
        expires_in: LINK_DAYS,
        ...(req.imageUrl ? { image_url: req.imageUrl } : {}),
        line_items: req.items.map((item) => ({
          name: item.name,
          ...(item.display_text ? { display_text: item.display_text } : {}),
          line_item_measurements: item.measurements,
        })),
        ...(req.linkbackUrl ? { landing_page_configuration: { partner_linkback_url: req.linkbackUrl } } : {}),
      };
      const json = await call("/idp/v1/products/products_link", { method: "POST", body: JSON.stringify(body) });
      const url = (json as { products_link_url?: unknown }).products_link_url;
      if (typeof url !== "string" || !/^https:\/\//.test(url)) {
        throw new ProviderError("instacart products_link: no products_link_url in response", 200,
          "Instacart answered without a link. Your list is saved — try again in a minute.");
      }
      return { url, expiresAt: new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString() };
    },

    async nearbyRetailers(postalCode, countryCode) {
      const qs = new URLSearchParams({ postal_code: postalCode, country_code: countryCode });
      const json = await call(`/idp/v1/retailers?${qs}`, { method: "GET" });
      const list = (json as { retailers?: unknown }).retailers;
      if (!Array.isArray(list)) return [];
      return list.flatMap((r) => {
        const row = r as { retailer_key?: unknown; name?: unknown; retailer_logo_url?: unknown };
        return typeof row.retailer_key === "string" && typeof row.name === "string"
          ? [{ key: row.retailer_key, name: row.name, logoUrl: typeof row.retailer_logo_url === "string" ? row.retailer_logo_url : null }]
          : [];
      });
    },
  };
}

/* ── Registry ──────────────────────────────────────────────────── */

const FACTORIES: Record<string, (env?: Record<string, string | undefined>) => GroceryProvider> = {
  instacart: instacartProvider,
};

export function listProviders(env?: Record<string, string | undefined>): GroceryProvider[] {
  return Object.values(FACTORIES).map((make) => make(env));
}

export function getProvider(id: string, env?: Record<string, string | undefined>): GroceryProvider | null {
  const make = FACTORIES[id];
  return make ? make(env) : null;
}

/** What the browser may know about a provider: no keys, just abilities and status. */
export function describeProvider(p: GroceryProvider) {
  return { id: p.id, name: p.name, capabilities: p.capabilities, ready: p.setupNeeded() === null, setup: p.setupNeeded() };
}

/**
 * A short fingerprint of the items sent, so the same list does not mint a new
 * link every time (Instacart asks partners to cache links and regenerate only
 * when the content changes).
 */
export function itemsHash(items: ProviderLineItem[]): string {
  const canonical = JSON.stringify(
    items.map((i) => [i.name.toLowerCase(), i.measurements.map((m) => [m.quantity, m.unit])]).sort(),
  );
  let h = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
