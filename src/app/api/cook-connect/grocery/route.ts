// /api/cook-connect/grocery — the server side of Smart Grocery Shopping.
//
//   GET                                   → the providers and whether each is connected
//   GET  ?retailers=1&postal=…&country=US → stores near a postal code (where the provider can)
//   POST { listId, provider }             → send a saved shopping list to the provider and
//                                           get back the link where the shopper picks a store,
//                                           reviews matches and substitutions, and checks out
//   POST { items, title, provider }       → the same for a list built on the spot (Shop
//                                           Ingredients), not yet saved
//
// The list is read with the shopper's own session, so Row Level Security
// decides whose list it is. Provider keys never leave the server. A failed
// provider call is written to cook.api_failures for the admin panel.

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  ProviderError, describeProvider, getProvider, itemsHash, listProviders, type ProviderLineItem,
} from "@/lib/cook-connect/grocery/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const POSTAL = /^[A-Za-z0-9 -]{3,10}$/;

async function signedIn() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { supabase: null, user: null } as const;
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user } as const;
}

async function logFailure(provider: string, route: string, status: number | null, message: string, userId: string | null) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) {
    console.error(`[cook-connect grocery] ${provider} ${route} ${status ?? "-"}: ${message}`);
    return;
  }
  try {
    const admin = createClient(url, key, { auth: { persistSession: false }, db: { schema: "cook" } });
    await admin.from("api_failures").insert({ provider, route, status, message: message.slice(0, 1000), user_id: userId });
  } catch (err) {
    console.error("[cook-connect grocery] could not log failure:", err);
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!url.searchParams.get("retailers")) {
    return NextResponse.json({ providers: listProviders().map(describeProvider) });
  }

  const { user } = await signedIn();
  if (!user) return NextResponse.json({ error: "Sign in to look up stores." }, { status: 401 });

  const postal = (url.searchParams.get("postal") ?? "").trim();
  const country = url.searchParams.get("country") === "CA" ? "CA" : "US";
  if (!POSTAL.test(postal)) return NextResponse.json({ error: "That postal code doesn't look right." }, { status: 400 });

  const provider = getProvider(url.searchParams.get("provider") ?? "instacart");
  if (!provider || !provider.capabilities.retailers) {
    return NextResponse.json({ error: "That grocery service can't list stores." }, { status: 400 });
  }
  const setup = provider.setupNeeded();
  if (setup) return NextResponse.json({ retailers: [], setup }, { status: 200 });

  try {
    return NextResponse.json({ retailers: await provider.nearbyRetailers(postal, country) });
  } catch (err) {
    const e = err instanceof ProviderError ? err : new ProviderError(String(err), null, "Couldn't load stores just now.");
    await logFailure(provider.id, "retailers", e.status, e.message, user.id);
    return NextResponse.json({ error: e.userMessage }, { status: 502 });
  }
}

/** Line items sent straight from the browser, checked and trimmed before they reach a provider. */
function cleanItems(raw: unknown): ProviderLineItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 200) return null;
  const out: ProviderLineItem[] = [];
  for (const r of raw) {
    const row = r as { name?: unknown; display?: unknown; measurements?: unknown };
    const name = typeof row.name === "string" ? row.name.trim().slice(0, 120) : "";
    if (!name) return null;
    const ms = Array.isArray(row.measurements)
      ? (row.measurements as { quantity?: unknown; unit?: unknown }[])
        .filter((m) => typeof m.quantity === "number" && m.quantity > 0 && m.quantity < 10_000 && typeof m.unit === "string")
        .slice(0, 4)
        .map((m) => ({ quantity: Math.round((m.quantity as number) * 100) / 100, unit: String(m.unit).slice(0, 24) }))
      : [];
    const display = typeof row.display === "string" ? row.display.trim().slice(0, 60) : "";
    out.push({
      name,
      display_text: display ? `${display} ${name}` : name,
      measurements: ms.length ? ms : [{ quantity: 1, unit: "each" }],
    });
  }
  return out;
}

export async function POST(req: Request) {
  let body: { listId?: unknown; provider?: unknown; items?: unknown; title?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const provider = getProvider(typeof body.provider === "string" ? body.provider : "instacart");
  if (!provider) return NextResponse.json({ error: "That grocery service isn't supported." }, { status: 400 });

  const setup = provider.setupNeeded();
  // A missing key is a normal state, not a server error: say what to set, with a 200.
  if (setup) return NextResponse.json({ error: setup, setup: true });

  const { supabase, user } = await signedIn();
  if (!supabase || !user) return NextResponse.json({ error: "Sign in to send a list to the store." }, { status: 401 });

  // A list built on the spot: nothing to look up, nothing to cache.
  if (body.items !== undefined) {
    const direct = cleanItems(body.items);
    if (!direct) return NextResponse.json({ error: "That list is empty or couldn't be read." }, { status: 400 });
    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 200) : "Cook Connect shopping list";
    try {
      const result = await provider.createHandoff({
        title, items: direct, linkbackUrl: `${new URL(req.url).origin}/apps/cook-connect`,
      });
      return NextResponse.json({ url: result.url, reused: false });
    } catch (err) {
      const e = err instanceof ProviderError ? err : new ProviderError(String(err), null, "Couldn't reach the store just now.");
      await logFailure(provider.id, "products_link", e.status, e.message, user.id);
      return NextResponse.json({ error: e.userMessage }, { status: 502 });
    }
  }

  const listId = typeof body.listId === "string" ? body.listId : "";
  if (!/^[0-9a-f-]{36}$/i.test(listId)) return NextResponse.json({ error: "Which list? The id is missing." }, { status: 400 });
  const cook = supabase.schema("cook");

  const { data: list, error: listError } = await cook
    .from("shopping_lists").select("id, title, recipes").eq("id", listId).maybeSingle();
  if (listError || !list) return NextResponse.json({ error: "That list isn't yours or no longer exists." }, { status: 404 });

  const { data: rows, error: itemsError } = await cook
    .from("shopping_list_items").select("name, display, measurements, checked")
    .eq("list_id", listId).order("position");
  if (itemsError) return NextResponse.json({ error: "Couldn't read the list just now." }, { status: 500 });

  // Ticked items are already in the basket (or the cupboard); only the rest go to the store.
  const items: ProviderLineItem[] = (rows ?? [])
    .filter((r) => !r.checked)
    .map((r) => ({
      name: String(r.name),
      display_text: r.display ? `${r.display} ${r.name}`.trim() : String(r.name),
      measurements: Array.isArray(r.measurements) && r.measurements.length
        ? (r.measurements as { quantity: number; unit: string }[])
        : [{ quantity: 1, unit: "each" }],
    }));
  if (items.length === 0) return NextResponse.json({ error: "Everything on this list is ticked off — nothing left to buy." }, { status: 400 });

  const hash = itemsHash(items);
  const { data: cached } = await cook
    .from("grocery_handoffs").select("url, expires_at")
    .eq("list_id", listId).eq("provider", provider.id).eq("items_hash", hash)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (cached && (!cached.expires_at || new Date(cached.expires_at).getTime() > Date.now() + 86_400_000)) {
    return NextResponse.json({ url: cached.url, reused: true });
  }

  const origin = new URL(req.url).origin;
  try {
    const result = await provider.createHandoff({
      title: String(list.title || "Cook Connect shopping list"),
      items,
      linkbackUrl: `${origin}/apps/cook-connect?v=discover`,
    });
    await cook.from("grocery_handoffs").insert({
      list_id: listId, owner_id: user.id, provider: provider.id, url: result.url, items_hash: hash, expires_at: result.expiresAt,
    });
    return NextResponse.json({ url: result.url, reused: false });
  } catch (err) {
    const e = err instanceof ProviderError ? err : new ProviderError(String(err), null, "Couldn't reach the store just now. Your list is saved.");
    await logFailure(provider.id, "products_link", e.status, e.message, user.id);
    return NextResponse.json({ error: e.userMessage }, { status: 502 });
  }
}
