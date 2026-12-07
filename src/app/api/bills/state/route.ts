import { NextResponse } from "next/server";
import { financeContext } from "@/lib/finance/server/context";
import { listPayments, mirrorBills } from "@/lib/bills/server/store";
import { addDays, todayKey } from "@/lib/finance/dates";
import type { Bill } from "@/lib/bills/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** How much payment history the tab is handed at once. */
const HISTORY_DAYS = 400;

/**
 * The bills tab's one server call: push the bills up, read the payments back.
 *
 * One round trip rather than two because they are one thought — "here is what
 * I think the bills are, tell me which of them are paid" — and because the
 * mirror must be current before the answer is read: a payment keyed to a bill
 * the server has not heard of yet would come back unattached.
 *
 * With Supabase unconfigured or nobody signed in this answers
 * `available: false` with the reason, and the tab carries on from the local
 * blob. That is the whole offline story: a missing key degrades visibly and
 * never 500s.
 */
export async function POST(req: Request) {
  const ctx = await financeContext();
  if (!ctx.available) {
    return NextResponse.json({ available: false, reason: ctx.reason, payments: [] });
  }

  let bills: Bill[] = [];
  try {
    const body = (await req.json()) as { bills?: Bill[] };
    bills = Array.isArray(body.bills) ? body.bills : [];
  } catch {
    return NextResponse.json({ available: false, reason: "Body must be JSON.", payments: [] }, { status: 400 });
  }

  try {
    const mirror = await mirrorBills(ctx, bills);
    const payments = await listPayments(ctx, addDays(todayKey(), -HISTORY_DAYS));
    return NextResponse.json({ available: true, reason: "", mirror, payments });
  } catch (e) {
    return NextResponse.json({
      available: false,
      reason: e instanceof Error ? e.message : "Could not reach your bills.",
      payments: [],
    });
  }
}

/** Payments alone, for a reader that has nothing to push. */
export async function GET() {
  const ctx = await financeContext();
  if (!ctx.available) {
    return NextResponse.json({ available: false, reason: ctx.reason, payments: [] });
  }
  try {
    const payments = await listPayments(ctx, addDays(todayKey(), -HISTORY_DAYS));
    return NextResponse.json({ available: true, reason: "", payments });
  } catch (e) {
    return NextResponse.json({
      available: false,
      reason: e instanceof Error ? e.message : "Could not read your payments.",
      payments: [],
    });
  }
}
