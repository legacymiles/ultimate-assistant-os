// Who is asking. Every customer route starts with requireTenant, every admin
// route with requireAdmin. The tenant comes from the membership row of the
// signed-in account, never from anything the browser sends.

import "server-only";
import { isOwner, parseOwnerEmails } from "@/lib/hubAccess";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { DEFAULT_SETTINGS, limitsFor } from "../plans";
import type { Plan, PlanLimits, Role, Subscription, Tenant } from "../types";
import { Conflict, rootDb, SetupError, tenantDb, type Db } from "./db";
import { logError, plans, type Area } from "./platform";
import { NotConnected, TelnyxError } from "./telnyx";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = "") { super(message); }
}
export interface Caller { id: string; email: string; admin: boolean }

export async function caller(): Promise<Caller | null> {
  if (!isSupabaseConfigured()) {
    // The developer's own machine with no accounts at all. Never in production.
    return process.env.NODE_ENV === "production" ? null : { id: "00000000-0000-4000-8000-000000000001", email: "local@example.test", admin: true };
  }
  const sb = await getSupabaseServerClient();
  const { data } = (await sb?.auth.getUser()) ?? { data: { user: null } };
  if (!data.user) return null;
  const email = data.user.email ?? "";
  return { id: data.user.id, email, admin: isOwner(email, parseOwnerEmails(process.env.HUB_OWNER_EMAILS)) };
}

export async function requireUser(): Promise<Caller> {
  const c = await caller();
  if (!c) throw new HttpError(401, "Sign in to continue.", "sign_in");
  return c;
}
export async function requireAdmin(): Promise<Caller> {
  const c = await requireUser();
  if (!c.admin) throw new HttpError(403, "This page is for the platform owner.");
  return c;
}

export interface Session { user: Caller; tenant: Tenant; role: Role; ringPhone: string; db: Db; sub: Subscription | null; plan: Plan | null; limits: PlanLimits | null }

export const withDefaults = (t: Tenant): Tenant => ({ ...t, settings: { ...DEFAULT_SETTINGS, ...t.settings } });

export async function account(tenant: Tenant) {
  const sub = await rootDb().one<Subscription>("bp_subscriptions", { tenant_id: tenant.id });
  const plan = sub ? (await plans(true)).find((p) => p.id === sub.plan_id) ?? null : null;
  return { sub, plan, limits: limitsFor(tenant.house, sub, plan) };
}

const RANK: Record<Role, number> = { agent: 0, admin: 1, owner: 2 };

export async function requireTenant(least: Role = "agent"): Promise<Session> {
  const user = await requireUser();
  const member = (await rootDb().find<{ tenant_id: string; role: Role; ring_phone: string }>("bp_members", { eq: { user_id: user.id }, order: "created_at", asc: true, limit: 1 }))[0];
  const row = member && (await rootDb().one<Tenant>("bp_tenants", { id: member.tenant_id }));
  if (!member || !row) throw new HttpError(404, "Set up your business first.", "no_business");
  if (RANK[member.role] < RANK[least]) throw new HttpError(403, "Ask the account owner to change this.");
  const tenant = withDefaults(row);
  return { user, tenant, role: member.role, ringPhone: member.ring_phone ?? "", db: tenantDb(tenant.id), ...(await account(tenant)) };
}

/** Changing or using the service needs a live plan and an account in good standing. */
export function requireLive(s: Session): PlanLimits {
  if (s.tenant.status !== "active") throw new HttpError(403, "This account is paused. Contact support.", "suspended");
  if (!s.limits) throw new HttpError(402, "Choose a plan to use this.", "no_plan");
  return s.limits;
}

export async function createTenant(user: Caller, name: string, house = false): Promise<Tenant> {
  const clean = name.trim().slice(0, 80);
  if (clean.length < 2) throw new HttpError(400, "Enter your business name.");
  let t = await rootDb().one<Tenant>("bp_tenants", { owner_user_id: user.id });
  if (!t) {
    try { t = await rootDb().insert<Tenant>("bp_tenants", { owner_user_id: user.id, name: clean, email: user.email, house, settings: DEFAULT_SETTINGS }); }
    catch (e) { if (!(e instanceof Conflict)) throw e; t = await rootDb().one<Tenant>("bp_tenants", { owner_user_id: user.id }); }
  }
  if (!t) throw new Error("The business could not be saved.");
  await rootDb().insert("bp_members", { tenant_id: t.id, user_id: user.id, role: "owner" }).catch((e) => { if (!(e instanceof Conflict)) throw e; });
  return withDefaults(t);
}

/** Wraps a route: plain words out, every surprise logged. */
export function route<A extends unknown[]>(area: Area, fn: (...a: A) => Promise<unknown>) {
  return async (...a: A): Promise<Response> => {
    try {
      const out = await fn(...a);
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message, code: e.code }, { status: e.status });
      // Only the owner's side hears which service it is; a customer hears what it means for them.
      const owner = area === "admin";
      if (e instanceof NotConnected || e instanceof SetupError) return Response.json({ error: owner ? e.message : `${area === "billing" ? "Card payment is" : "Calls, texts and new numbers are"} not switched on yet.`, code: "not_connected" }, { status: 503 });
      await logError(area, e);
      if (e instanceof TelnyxError) return Response.json({ error: owner ? `The phone network refused that: ${e.message}` : "The phone network refused that. Try again in a minute, or contact support.", code: "network" }, { status: 502 });
      return Response.json({ error: "Something went wrong on our side. Try again, or contact support.", code: "server" }, { status: 500 });
    }
  };
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  const j: unknown = await req.json().catch(() => null /* unreadable JSON gets the plain 400 below */);
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new HttpError(400, "That request could not be read.");
  return j as Record<string, unknown>;
}
