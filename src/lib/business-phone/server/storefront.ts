// What the public pages show about plans and prices.

import "server-only";
import { DEFAULT_PLANS, DEFAULT_RATES } from "../plans";
import type { Plan } from "../types";
import { stripeReady } from "./billing";
import { SetupError } from "./db";
import { plans, rates, readConfig, resources } from "./platform";
import { telnyxReady } from "./telnyx";

export interface Review { name: string; business: string; text: string }
export interface Storefront {
  plans: Plan[]; extraNumberCents: number; overage: { call: number; text: number; ai: number };
  /** Only reviews the owner has entered. Never invented. */
  reviews: Review[]; canSearch: boolean; canBuy: boolean;
}

export async function storefront(): Promise<Storefront> {
  const [p, r, res, reviews] = await Promise.all([plans(), rates(), resources(), readConfig<{ items: Review[] }>("reviews", { items: [] })]);
  return { plans: p, extraNumberCents: r.extraNumberCents, overage: { call: r.callMinuteCents, text: r.textCents, ai: r.aiMinuteCents }, reviews: reviews.items,
    canSearch: telnyxReady(), canBuy: telnyxReady() && stripeReady() && Boolean(res.connectionId && res.messagingProfileId) };
}

/** For a public page: it always opens, on the standard plans when the database cannot be read. Nothing can be bought then. */
export async function storefrontOrDefault(): Promise<Storefront> {
  try { return await storefront(); }
  catch (e) {
    console.error(e instanceof SetupError ? "business-phone: the tables are not set up yet, so the site shows the standard plans." : e);
    return { plans: DEFAULT_PLANS, extraNumberCents: DEFAULT_RATES.extraNumberCents, overage: { call: DEFAULT_RATES.callMinuteCents, text: DEFAULT_RATES.textCents, ai: DEFAULT_RATES.aiMinuteCents }, reviews: [], canSearch: telnyxReady(), canBuy: false };
  }
}
