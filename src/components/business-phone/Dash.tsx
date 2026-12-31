"use client";

// The frame round every dashboard page: who is signed in, their numbers, the
// names of the people they know, and the call and text sheets.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { ADMIN, admin, BASE, BRAND, to } from "@/lib/business-phone/brand";
import type { PlanLimits, Plan, Role, Routing, TenantSettings, Tenant, Texting } from "@/lib/business-phone/types";
import { useApi, type Load } from "./api";
import { CallSheet, TextSheet } from "./CallText";
import { pretty } from "./format";
import { Mark, NavIcon, type NAV_PATHS } from "./icons";
import { Empty, Trouble, useSay, Waiting } from "./ui";

export interface Me {
  signedIn: boolean; email: string; admin: boolean; role: Role; ringPhone: string; plan: Plan | null; limits: PlanLimits | null;
  badges: { messages: number; voicemail: number }; connected: { phone: boolean; cards: boolean; email: boolean };
  business: { id: string; name: string; email: string; status: Tenant["status"]; house: boolean; texting: Texting; settings: TenantSettings } | null;
  subscription: { status: string; periodEnd: string | null; canceling: boolean } | null;
}
export interface MyNumber { id: string; e164: string; type: "local" | "toll_free"; label: string; assignedTo: string; routing: Routing; since: string }
export interface MyOrder { id: string; e164: string; type: "local" | "toll_free"; status: string; error: string | null; at: string }
export interface Numbers { included: number; numbers: MyNumber[]; orders: MyOrder[]; order?: MyOrder | null }
export interface Contact { id: string; e164: string; name: string; email: string; notes: string; opted_out: boolean; created_at: string; updated_at: string }

interface DashValue {
  me: Me & { business: NonNullable<Me["business"]> }; reloadMe: () => Promise<void>;
  numbers: Load<Numbers>; contacts: Load<{ contacts: Contact[] }>;
  /** The shop's time zone, for every date on the page. */
  tz: string;
  /** Their name if we know it, else the number as people write it. */
  nameOf: (e164: string) => string; stopped: (e164: string) => boolean; lineName: (numberId: string | null) => string;
  call: (to?: string, fromId?: string) => void; text: (to?: string, fromId?: string, onSent?: () => void) => void;
}
const DashContext = createContext<DashValue | null>(null);
export function useDash() { const v = useContext(DashContext); if (!v) throw new Error("useDash is only for dashboard pages."); return v; }

type Item = { path: string; name: string; icon: keyof typeof NAV_PATHS };
const APP: Item[] = [
  { path: "", name: "Overview", icon: "overview" }, { path: "numbers", name: "Phone Numbers", icon: "numbers" }, { path: "calls", name: "Calls", icon: "calls" }, { path: "messages", name: "Messages", icon: "messages" }, { path: "contacts", name: "Contacts", icon: "contacts" },
  { path: "voicemail", name: "Voicemail", icon: "voicemail" }, { path: "receptionist", name: "AI Receptionist", icon: "receptionist" }, { path: "settings", name: "Business Settings", icon: "settings" }, { path: "billing", name: "Billing", icon: "billing" }, { path: "support", name: "Support", icon: "support" }];
const OWNER: Item[] = [
  { path: "", name: "Overview", icon: "overview" }, { path: "customers", name: "Customers", icon: "contacts" }, { path: "numbers", name: "Numbers and orders", icon: "numbers" }, { path: "plans", name: "Plans and rates", icon: "billing" },
  { path: "support", name: "Support", icon: "support" }, { path: "logs", name: "Logs and webhooks", icon: "calls" }, { path: "connections", name: "Connections", icon: "settings" }];

export async function signOut(fail: (e: unknown) => void) {
  const { error } = (await getSupabaseBrowserClient()?.auth.signOut()) ?? { error: null };
  if (error) return fail(new Error("You were not signed out. Check your connection and try again."));
  window.location.assign(to("login"));
}

function Frame({ owner, badges, who, children }: { owner?: boolean; badges?: Record<string, number>; who: ReactNode; children: ReactNode }) {
  const path = usePathname(), [open, setOpen] = useState(false), { fail } = useSay();
  const root = owner ? ADMIN : to("dashboard"), href = (p: string) => (owner ? admin(p) : to(p ? `dashboard/${p}` : "dashboard"));
  useEffect(() => setOpen(false), [path]);
  const here = (p: string) => (p ? path.startsWith(href(p)) : path === root);
  return <div id="app" className={owner ? "admin" : ""}>
    <a className="skip" href="#main">Skip to the page</a>
    <aside className="side"><Link className="brand" href={BASE}><Mark />{BRAND}</Link>
      <button type="button" className="menu-btn dmenu" aria-expanded={open} aria-controls="dnav" onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}</button>
      <nav id="dnav" aria-label={owner ? "Platform admin" : "Dashboard"} data-on={open ? "" : undefined}>{(owner ? OWNER : APP).map((i) => <Link key={i.path} href={href(i.path)} aria-current={here(i.path) ? "page" : undefined}><NavIcon n={i.icon} />{i.name}{badges?.[i.path] ? <em className="num" aria-label={`${badges[i.path]} new`}>{badges[i.path] > 99 ? "99+" : badges[i.path]}</em> : null}</Link>)}
        <button type="button" className="out" onClick={() => void signOut(fail)}>Sign out</button></nav>
      <div className="who">{who}<button type="button" onClick={() => void signOut(fail)}>Sign out</button></div></aside>
    <main className="dmain" id="main" tabIndex={-1}>{children}</main>
  </div>;
}

function useGoToLogin(me: Me | null) {
  useEffect(() => { if (me && !me.signedIn) window.location.replace(`${to("login")}?next=${encodeURIComponent(location.pathname + location.search)}`); }, [me]);
}

export function DashFrame({ children }: { children: ReactNode }) {
  const me = useApi<Me>("me", 30), on = Boolean(me.data?.business);
  const numbers = useApi<Numbers>(on ? "me/numbers" : null), contacts = useApi<{ contacts: Contact[] }>(on ? "me/contacts" : null);
  const [open, setOpen] = useState<{ kind: "call" | "text"; to: string; from?: string; onSent?: () => void } | null>(null);
  useGoToLogin(me.data);
  const path = usePathname();
  const people = useMemo(() => new Map((contacts.data?.contacts ?? []).map((c) => [c.e164, c])), [contacts.data]);
  const call = useCallback((who = "", from?: string) => setOpen({ kind: "call", to: who, from }), []);
  const text = useCallback((who = "", from?: string, onSent?: () => void) => setOpen({ kind: "text", to: who, from, onSent }), []);
  const m = me.data;
  if (!m || !m.signedIn) return <Frame who={null}>{me.error ? <Trouble error={me.error} retry={() => void me.reload()} /> : <Waiting rows={3} />}</Frame>;
  const b = m.business;
  if (!b) return <Frame who={<b>{m.email}</b>}><div className="dbar"><h1>Welcome</h1></div><div className="box"><Empty title="You do not have a business number yet" actions={<><Link className="btn teal" href={to("get-started")}>Choose a number</Link>{m.admin && <Link className="btn line" href={admin("connections")}>Connect my own number</Link>}</>}><p>Pick a number and a plan, and this dashboard is yours.</p></Empty></div></Frame>;
  const value: DashValue = {
    me: { ...m, business: b }, reloadMe: me.reload, numbers, contacts, tz: b.settings.timezone, call, text,
    nameOf: (n) => people.get(n)?.name || pretty(n), stopped: (n) => Boolean(people.get(n)?.opted_out),
    lineName: (id) => { const n = numbers.data?.numbers.find((x) => x.id === id); return n ? n.label || pretty(n.e164) : "A number you released"; },
  };
  return <DashContext.Provider value={value}><Frame badges={{ messages: m.badges.messages, voicemail: m.badges.voicemail }} who={<><b>{b.name}</b>{m.admin && <Link href={ADMIN}>Owner’s side</Link>}</>}>
    <div className="notes">
      {b.status === "suspended" && <div className="tell bad"><span>This account is paused. Calls to your numbers are not answered. Contact support to turn it back on.</span><Link className="btn line small" href={to("dashboard/support")}>Contact support</Link></div>}
      {b.status === "active" && !m.limits && <div className="tell bad"><span>{m.subscription ? "Your plan has ended, so calls to your numbers are not answered." : "You have no plan yet, so calls and texts are off."}</span><Link className="btn line small" href={to(m.subscription ? "dashboard/billing" : "get-started")}>Choose a plan</Link></div>}
      {m.subscription?.status === "past_due" && <div className="tell bad"><span>Your last payment did not go through. Everything still works while we try the card again.</span><Link className="btn line small" href={to("dashboard/billing")}>Update the card</Link></div>}
      {!m.connected.phone && <div className={`tell ${path === to("dashboard") ? "" : "slim"}`}><span>Phone service is not connected yet.<i> You can set everything up now, and calls and texts start once it is.</i></span>{m.admin ? <Link className="btn line small" href={admin("connections")}>Open Connections</Link> : <Link className="btn line small" href={to("dashboard/support")}>Ask support</Link>}</div>}
    </div>{children}</Frame>
    {open?.kind === "call" && <CallSheet to={open.to} from={open.from} onClose={() => setOpen(null)} />}
    {open?.kind === "text" && <TextSheet to={open.to} from={open.from} onSent={open.onSent} onClose={() => setOpen(null)} />}
  </DashContext.Provider>;
}

export function AdminFrame({ children }: { children: ReactNode }) {
  const me = useApi<Me>("me"), m = me.data;
  useGoToLogin(m);
  return <Frame owner who={<><b>Platform owner</b>{m?.business ? <Link href={to("dashboard")}>My own line</Link> : null}</>}>
    {!m || !m.signedIn ? (me.error ? <Trouble error={me.error} retry={() => void me.reload()} /> : <Waiting rows={3} />)
      : m.admin ? children : <div className="box"><Empty title="This side is for the platform owner" actions={<Link className="btn teal" href={to("dashboard")}>Go to my dashboard</Link>} /></div>}
  </Frame>;
}
