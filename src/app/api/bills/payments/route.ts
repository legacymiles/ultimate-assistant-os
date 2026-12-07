import { NextResponse } from "next/server";
import { financeContext } from "@/lib/finance/server/context";
import { recordPayment, removePayment } from "@/lib/bills/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The owner saying a bill is paid.
 *
 * `source` is forced to 'user' here, and that is the point of the route: this
 * is the door a PERSON comes through, so nothing arriving on it can claim bank
 * evidence. The only writer of a 'transaction' payment is the sync route,
 * which has the matched charge in hand. A client that posted
 * `source: "transaction"` would be recorded as a person's tick, which is the
 * truth about what happened.
 */
export async function POST(req: Request) {
  const ctx = await financeContext();
  if (!ctx.available) {
    return NextResponse.json({ ok: false, reason: ctx.reason }, { status: 401 });
  }

  let body: { billRef?: string; due?: string; amount?: number; paidOn?: string; note?: string; currency?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, reason: "Body must be JSON." }, { status: 400 });
  }

  const billRef = String(body.billRef ?? "").trim();
  const due = String(body.due ?? "").trim();
  if (!billRef || !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    return NextResponse.json(
      { ok: false, reason: "Need a bill and the day it was due." },
      { status: 400 },
    );
  }

  try {
    const payment = await recordPayment(ctx, {
      billRef,
      due,
      source: "user",
      amount: typeof body.amount === "number" ? body.amount : null,
      currency: typeof body.currency === "string" ? body.currency : "USD",
      paidOn: /^\d{4}-\d{2}-\d{2}$/.test(String(body.paidOn ?? "")) ? String(body.paidOn) : null,
      note: typeof body.note === "string" ? body.note : "you marked this paid",
    });
    if (!payment) {
      // The mirror has not seen this bill yet. The tab pushes bills before it
      // ticks one, so this is a stale client rather than a lost payment: say
      // so instead of inventing a bill row for an id nobody can explain.
      return NextResponse.json(
        { ok: false, reason: "That bill has not reached the server yet. Refresh and try again." },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: true, payment });
  } catch (e) {
    return NextResponse.json(
      { ok: false, reason: e instanceof Error ? e.message : "Could not record that." },
      { status: 400 },
    );
  }
}

/** Un-tick an occurrence — including one the bank marked, which is the point. */
export async function DELETE(req: Request) {
  const ctx = await financeContext();
  if (!ctx.available) {
    return NextResponse.json({ ok: false, reason: ctx.reason }, { status: 401 });
  }
  const url = new URL(req.url);
  const billRef = url.searchParams.get("billRef") ?? "";
  const due = url.searchParams.get("due") ?? "";
  if (!billRef || !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    return NextResponse.json(
      { ok: false, reason: "Need a bill and the day it was due." },
      { status: 400 },
    );
  }
  try {
    const removed = await removePayment(ctx, billRef, due);
    return NextResponse.json({ ok: true, removed });
  } catch (e) {
    return NextResponse.json(
      { ok: false, reason: e instanceof Error ? e.message : "Could not undo that." },
      { status: 400 },
    );
  }
}
