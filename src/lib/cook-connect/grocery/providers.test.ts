import { afterEach, describe, expect, it, vi } from "vitest";
import { describeProvider, instacartProvider, itemsHash, ProviderError } from "./providers";

afterEach(() => vi.restoreAllMocks());

const items = [
  { name: "Whole milk", display_text: "3 cups Whole milk", measurements: [{ quantity: 3, unit: "cup" }] },
  { name: "Butter", measurements: [{ quantity: 0.63, unit: "cup" }] },
];

describe("Instacart, as its docs describe it", () => {
  it("says what is needed when there is no key, and claims no prices or product search", () => {
    const p = instacartProvider({});
    expect(p.setupNeeded()).toMatch(/INSTACART_API_KEY/);
    expect(describeProvider(p)).toMatchObject({
      ready: false,
      capabilities: { hostedCheckout: true, retailers: true, productSearch: false, pricing: false },
    });
  });

  it("posts line items to the documented shopping-list endpoint on the dev host by default", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ products_link_url: "https://www.instacart.com/store/shopping_lists/1" }), { status: 200 }),
    );
    const p = instacartProvider({ INSTACART_API_KEY: "keys.abc" });
    const result = await p.createHandoff({ title: "Sunday dinner", items, linkbackUrl: "https://x.test/back" });

    expect(result.url).toBe("https://www.instacart.com/store/shopping_lists/1");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://connect.dev.instacart.tools/idp/v1/products/products_link");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer keys.abc");
    const sent = JSON.parse(String(init.body));
    expect(sent).toMatchObject({
      title: "Sunday dinner",
      link_type: "shopping_list",
      line_items: [
        { name: "Whole milk", display_text: "3 cups Whole milk", line_item_measurements: [{ quantity: 3, unit: "cup" }] },
        { name: "Butter", line_item_measurements: [{ quantity: 0.63, unit: "cup" }] },
      ],
      landing_page_configuration: { partner_linkback_url: "https://x.test/back" },
    });
  });

  it("uses the production host only when told to", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ retailers: [{ retailer_key: "costco", name: "Costco", retailer_logo_url: "https://l" }] })),
    );
    const p = instacartProvider({ INSTACART_API_KEY: "keys.abc", INSTACART_ENV: "production" });
    const stores = await p.nearbyRetailers("94105", "US");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://connect.instacart.com/idp/v1/retailers?postal_code=94105&country_code=US",
    );
    expect(stores).toEqual([{ key: "costco", name: "Costco", logoUrl: "https://l" }]);
  });

  it("turns a rejected key into a plain message for the shopper", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 401 }));
    const p = instacartProvider({ INSTACART_API_KEY: "keys.bad" });
    const err = await p.createHandoff({ title: "x", items }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.status).toBe(401);
    expect(err.userMessage).toMatch(/key/);
  });

  it("refuses a response with no link rather than inventing one", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    const p = instacartProvider({ INSTACART_API_KEY: "keys.abc" });
    await expect(p.createHandoff({ title: "x", items })).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("reusing a link for an unchanged list", () => {
  it("gives the same fingerprint whatever the order", () => {
    expect(itemsHash(items)).toBe(itemsHash([...items].reverse()));
    expect(itemsHash(items)).not.toBe(itemsHash(items.slice(1)));
  });
});
