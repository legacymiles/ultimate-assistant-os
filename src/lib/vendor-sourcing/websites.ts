// ---------------------------------------------------------------------------
// The sourcing desk, as the Websites library sees it.
//
// A supplier's shop page is the most deliberately saved address in this whole
// app: the owner found the factory, pasted its link, and will go back to it
// every time they reorder. The library exists so an address like that is never
// invisible - so the desk feeds it, rather than keeping its links to itself.
//
// Pure, so it is tested without a database: the route reads the doc, this says
// what the library should see.
// ---------------------------------------------------------------------------

import type { SavedSourceItem } from "@/lib/websites/collect";
import { MARKETS } from "./types";
import type { SourcingDoc } from "./types";

/** The marketplace's own name, for the note under the row. */
function marketName(id: string): string {
  return MARKETS.find((m) => m.id === id)?.label ?? "a wholesale marketplace";
}

/**
 * Every address the owner typed into the sourcing desk, as library sources.
 *
 * Suppliers first, then the product pages, because a product page is only
 * worth keeping when the owner pasted a direct link to that exact item.
 */
export function sourcingWebsites(doc: SourcingDoc): SavedSourceItem[] {
  const out: SavedSourceItem[] = [];
  const vendorById = new Map(doc.vendors.map((v) => [v.id, v]));

  for (const v of doc.vendors) {
    if (!v.url) continue;
    out.push({
      id: `sourcing-vendor:${v.id}`,
      kind: "supplier",
      url: v.url,
      title: v.name,
      label: "Vendor Sourcing",
      note: `${v.maker === "factory" ? "Factory-direct" : v.maker === "trading" ? "Trading company" : "Supplier"} on ${marketName(v.market)}`,
      at: v.addedAt,
      about: {
        category: "Suppliers & wholesale",
        summary: `${v.name}, a clothing supplier the owner found on ${marketName(v.market)} and saved to their sourcing desk.`,
      },
    });
  }

  for (const p of doc.products) {
    if (!p.url) continue;
    const v = vendorById.get(p.vendorId);
    out.push({
      id: `sourcing-product:${p.id}`,
      kind: "supplier",
      url: p.url,
      title: p.name,
      label: "Vendor Sourcing",
      note: v ? `${p.name} at ${v.name}` : p.name,
      at: p.addedAt,
      about: {
        category: "Suppliers & wholesale",
        summary: `A wholesale listing for ${p.name}${v ? ` from ${v.name}` : ""}, priced and ranked on the owner's sourcing desk.`,
      },
    });
  }

  return out;
}
