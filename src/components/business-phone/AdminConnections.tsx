"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { admin, to } from "@/lib/business-phone/brand";
import type { Texting } from "@/lib/business-phone/types";
import { asError, useApi, api } from "./api";
import type { Me, Numbers } from "./Dash";
import { many, pretty } from "./format";
import { CopyBox, exact, HouseForm, post, useBring, type Connected } from "./AdminParts";
import { calm, INK, osc, syll, TEAL } from "./line";
import { Go, Loaded, St, Trouble, useDo, useSay, Waiting } from "./ui";
import "./css/admin-connections.css";

type Id = "database" | "origin" | "telnyx" | "telnyx_key" | "profiles" | "stripe" | "stripe_webhook" | "tick" | "email";
interface Item { id: Id; group: string; name: string; keys: string[]; item?: string; on: string; without: string; how?: ReactNode[]; link?: [string, string]; hook?: "telnyx" | "stripe" | "tick"; hookName?: string }

const project = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")?.[1], supabase = project ? `https://supabase.com/dashboard/project/${project}` : "https://supabase.com/dashboard";
const SQL = "supabase/migrations/20261230000000_business_phone.sql";
const EVENTS = "checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.created, invoice.paid, invoice.payment_failed";

/** In the order they have to be done. */
const LIST: Item[] = [
  { id: "database", group: "1. The base", name: "Database", keys: ["SUPABASE_SERVICE_ROLE_KEY"], on: "Keeps customers, numbers, calls and texts.", without: "Without it only the public pages open, with the plans as first written.", link: [`${supabase}/settings/api-keys`, "Open Supabase API keys"],
    how: [<>In Supabase, open the SQL Editor, paste everything from the file <b>{SQL}</b> and press Run. It is safe to run twice.</>, "Then open Settings, API keys, and copy the service role key."] },
  { id: "origin", group: "1. The base", name: "Site address", keys: ["BUSINESS_PHONE_ORIGIN"], on: "The https address Telnyx and Stripe send news to.", without: "Without it calls, texts and payments cannot report back, so setup stops here.", how: ["Use the address customers open, starting with https.", "Leave off the slash at the end."] },
  { id: "telnyx", group: "2. Calls and texts", name: "Telnyx API key", keys: ["TELNYX_API_KEY"], on: "Finds and buys numbers, places calls, sends texts, runs the receptionist.", without: "Without it visitors can read the pages and sign up, but number search and checkout stay closed.", how: ["In Telnyx, open API Keys and make a new key.", "Copy it once. Telnyx does not show it again."], link: ["https://portal.telnyx.com/#/api-keys", "Open Telnyx API keys"] },
  { id: "telnyx_key", group: "2. Calls and texts", name: "Telnyx public key", keys: ["TELNYX_PUBLIC_KEY"], on: "Proves that a call or text event really came from Telnyx.", without: "Without it every incoming call and text event is refused.", how: ["In Telnyx, open Keys and Credentials, then Public Key.", "Copy it. It is not a secret, but it is kept with the others."], link: ["https://portal.telnyx.com/#/api-keys/public-key", "Open the public key page"] },
  { id: "profiles", group: "2. Calls and texts", name: "Calls and texts set up", keys: [], on: "One press makes the call and texting profiles in your Telnyx account and points them here, with a $50 a day limit on outgoing calls.", without: "Until it is done, no number can be bought or connected.", hook: "telnyx", hookName: "Webhook address, filled in at Telnyx for you" },
  { id: "stripe", group: "3. Card payments", name: "Stripe key", keys: ["BUSINESS_PHONE_STRIPE_SECRET_KEY"], on: "Takes the first payment, monthly renewals and extra use.", without: "Without it nobody can buy a plan. Your own line still works.", how: ["In Stripe, open Developers, then API keys, and copy the secret key.", "Start with a test key. Swap in the live key when a test payment has gone through."], link: ["https://dashboard.stripe.com/apikeys", "Open Stripe API keys"] },
  { id: "stripe_webhook", group: "3. Card payments", name: "Stripe webhook secret", keys: ["BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET"], on: "Tells this site that a payment went through, which is what starts the number order.", without: "Without it checkout stays closed, so nobody pays for a number that never arrives.", link: ["https://dashboard.stripe.com/webhooks", "Open Stripe webhooks"], hook: "stripe", hookName: "Webhook address to paste at Stripe",
    how: ["In Stripe, open Developers, then Webhooks, and add an endpoint with the webhook address below.", `Send these events: ${EVENTS}.`, "Copy the signing secret that Stripe shows. A test key and a live key each need their own endpoint and secret."] },
  { id: "tick", group: "4. Running by itself", name: "Timer secret", keys: ["BUSINESS_PHONE_TICK_SECRET"], on: "Lets a timer pick up number orders that stalled.", without: "Without it a stalled order waits until you press Retry.", link: ["https://github.com/legacymiles/ultimate-assistant-os/settings/secrets/actions", "Open GitHub secrets"], hook: "tick", hookName: "Timer address",
    how: ["Make up a long random password.", "Save the same password on GitHub as a repository secret with this name. The timer there already runs every 10 minutes and does nothing until it has it.", <>If this site is not on bighomieai.com, add a GitHub variable named <b>BUSINESS_PHONE_SITE_URL</b> with its address.</>] },
  { id: "email", group: "4. Running by itself", name: "Email", keys: ["RESEND_API_KEY", "BUSINESS_PHONE_EMAIL_FROM"], item: "RESEND_API_KEY and BUSINESS_PHONE_EMAIL_FROM", on: "Emails customers their alerts and your support replies.", without: "Without it customers only see replies on their Support page.", how: ["In Resend, verify the domain you send from, then make an API key.", "The second name is the sender, written like: Your Business <hello@yourdomain.com>."], link: ["https://resend.com/api-keys", "Open Resend"] },
];
const NEED: Id[] = ["database", "origin", "telnyx", "telnyx_key", "profiles"];
type Result = { ok: boolean; message: string };

/** The voice line runs down through every connection: moving beside a connected one, flat beside one that is not. */
function useWire(mark: string) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), kick = useRef<() => void>(() => undefined);
  useEffect(() => {
    const w = box.current!, c = cv.current!; let raf = 0, awake = 0;
    const paint = (now: number) => {
      raf = 0; const W = c.clientWidth, H = w.offsetHeight, d = Math.min(devicePixelRatio || 1, H > 3800 ? 1 : 2), g = c.getContext("2d"); if (!g || !W) return;
      if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
      const wide = W > 60, cx = W / 2 - (wide ? 6 : 4), t = calm() ? 0 : now / 1e3, top = w.getBoundingClientRect().top, lw = wide ? 4 : 2.6; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = "round"; g.lineWidth = lw;
      const rows = [...w.querySelectorAll<HTMLElement>(".con")].map((e) => { const r = e.getBoundingClientRect(); return { on: e.dataset.off === undefined, d: r.top - top + 38, b: r.bottom - top }; }); let y = 0;
      const seg = (a: number, b: number, on: boolean) => { g.beginPath(); g.strokeStyle = on ? TEAL : "#15180e59"; for (let q = a; q <= b; q += 2) g.lineTo(cx + (on ? W * 0.42 * Math.min(1, (q - a) / 26, (b - q) / 26) * syll(q * 1.9) * osc(q, t, 0.12) : 0), q); g.stroke(); };
      for (const r of rows) { if (r.d > y) seg(y, r.d, false); seg(r.d, r.b, r.on); y = r.b; }
      for (const r of rows) { g.beginPath(); g.arc(cx, r.d, wide ? 11 : 8, 0, 7); g.fillStyle = r.on ? TEAL : "#fbfcf3"; g.fill(); g.lineWidth = 3; g.strokeStyle = r.on ? TEAL : INK; g.stroke(); g.lineWidth = lw; }
      if (!calm() && !document.hidden && now < awake) raf = requestAnimationFrame(paint);
    };
    const go = () => { awake = performance.now() + 2400; raf ||= requestAnimationFrame(paint); }; kick.current = go;
    const size = new ResizeObserver(go), scroll = () => { if (!calm()) go(); }; size.observe(w); addEventListener("scroll", scroll, { passive: true });
    return () => { cancelAnimationFrame(raf); size.disconnect(); removeEventListener("scroll", scroll); };
  }, []);
  useEffect(() => kick.current(), [mark]);
  return { box, cv };
}

function WhereKeysGo() {
  return <section className="box" style={{ marginBottom: 6 }}><h2>How to add a name from this page</h2><ol className="where"><li>Copy the name here, and get its value from the place each step names.</li><li>In Cloudflare, open Workers and Pages, then this site’s Worker, then Settings, then Variables and Secrets.</li><li>Press Add, choose Secret, paste the name and the value, and press Deploy.</li><li>Come back and press Test. Values are never typed or shown on this page.</li></ol><a className="btn line small" href="https://dash.cloudflare.com/?to=/:account/workers-and-pages" target="_blank" rel="noopener">Open Cloudflare</a></section>;
}

const REG: [Texting, string][] = [["not_started", "Not started"], ["submitted", "Sent, waiting for the carriers"], ["approved", "Approved"], ["rejected", "Rejected"]];
function Registration({ me, reload }: { me: Me; reload: () => Promise<void> }) {
  const b = me.business?.house ? me.business : null, { busy, run } = useDo(), { toast } = useSay(), now = b?.texting ?? "not_started";
  return <section className="con" id="con-reg" data-off={now === "approved" ? undefined : ""} style={{ borderTop: 0 }}><div className="hd"><h2>Texting registration</h2><St kind={now === "approved" ? "" : now === "rejected" ? "bad" : "warn"}>{now === "approved" ? "Marked approved" : now === "rejected" ? "Marked rejected" : now === "submitted" ? "Waiting for the carriers" : "To do"}</St><i />
    <p>US carriers only deliver business texts from registered senders. Register your business, and each customer who texts, in Telnyx. A toll-free number needs its own check there instead. Approval takes days, so start early. <b>Calls work without it.</b> This page cannot see the carriers’ answer, so mark it yourself.</p></div>
    <div className="acts" style={{ alignItems: "end", marginTop: 10 }}><a className="btn line small" href="https://portal.telnyx.com/#/messaging-10dlc/brands" target="_blank" rel="noopener">Open registration in Telnyx</a>
      {b && <label className="f reg">Where {b.name} stands<select value={now} disabled={Boolean(busy)} onChange={(e) => { const status = e.target.value; void run(async () => { await post("texting", { id: b.id, status }); await reload(); toast("Registration updated."); }, "reg"); }}>{REG.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>}</div>
    {!b && <p style={{ marginTop: 10 }}>You can mark it here after you set up your own business in the next step. Mark your customers on the <Link href={admin("customers")}>Customers page</Link>.</p>}</section>;
}

// ----- the last step: my own number, ringing ----------------------------------------------

interface Heard { id: string; direction: string; from: string; to: string; at: string; status: string; handledBy: string; voicemail: boolean }
const outcome = (c: Heard) => (c.status === "ringing" ? "It is ringing now." : c.status === "in_progress" ? "It is on the line now." : c.voicemail ? "It left a voicemail." : c.handledBy === "ai" ? "Your receptionist answered." : c.handledBy === "person" ? "It was picked up." : "Nobody picked up and no message was left.");

function TestCall({ n }: { n: Numbers["numbers"][number] }) {
  const calls = useApi<{ calls: Heard[] }>(`me/calls?number=${n.id}`, 5), last = calls.data?.calls.find((c) => c.direction === "incoming"), { busy, run } = useDo(), [line, setLine] = useState<{ ok: boolean; items: { what: string; ok: boolean; fix?: string }[] } | null>(null);
  return <div className="fg"><p className="big num">{pretty(n.e164)}</p>
    <div className="acts"><a className="btn fill" href={`tel:${n.e164}`}>Call it now</a><Go type="button" className="btn line" busy={busy === "check"} onClick={() => void run(async () => setLine(await api(`me/numbers/${n.id}/check`)), "check")}>Check this line</Go></div>
    {line && <ul className="checks" role="status">{line.items.map((i) => <li key={i.what}><St kind={i.ok ? "" : "bad"}>{i.what}</St>{i.fix && <span>{i.fix}</span>}</li>)}</ul>}
    <Loaded from={calls} rows={1}>{() => <div className="tell" style={{ background: "#fff" }} aria-live="polite">{last ? <><span><St>A call reached it</St><br />{exact(last.at)}, from {pretty(last.from)}. {outcome(last)}</span><Link className="btn line small" href={to("dashboard/calls")}>Open the call</Link></> : <span><St kind="off">No call has reached it yet</St><br />Call it from any phone. This changes by itself a few seconds after it rings.</span>}</div>}</Loaded>
    <div className="acts"><Link className="btn line" href={to(`dashboard/numbers/${n.id}`)}>Choose who answers</Link><Link className="btn line" href={to("dashboard")}>Open my dashboard</Link></div></div>;
}

function PickOwn({ id, name, done }: { id: string; name: string; done: () => Promise<unknown> }) {
  const b = useBring(), { busy, run } = useDo(), { toast } = useSay();
  const go = (e: FormEvent) => { e.preventDefault(); const n = b.number(); if (n) void run(async () => { await post("import", { id, number: n }); toast(`${pretty(n)} is connected. Call it now.`); await done(); }, "own", (x) => { if (x.status !== 400 && x.status !== 404) return; b.no(x.message); return true; }); };
  return <form className="fg" noValidate onSubmit={go}>{b.list}{b.input}<Go className="btn fill" busy={busy === "own"}>Connect it to {name}</Go><p>No number at Telnyx yet? <Link href={to("dashboard/numbers")}>Buy a new one on your dashboard</Link>. It goes on your Telnyx bill.</p></form>;
}

function Own({ needs, me, reload }: { needs: Item[]; me: Me; reload: () => Promise<void> }) {
  const house = me.business?.house ? me.business : null, mine = useApi<Numbers>(house ? "me/numbers" : null), { toast } = useSay();
  const jump = (id: Id) => { const s = document.getElementById(`con-${id}`); s?.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" }); s?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }); };
  const has = mine.data?.numbers.length;
  return <section className="own" id="own"><div><h2>{has ? "Call your own number" : "Connect my own number"}</h2><p className="lead">{has ? "New numbers send callers to voicemail until you choose who picks up." : "Your business line runs here first, with no subscription. Call it, text it and let the receptionist answer before you sell to anyone."}</p></div>
    <div>{!house ? <><HouseForm me={me} onDone={async (name) => { await reload(); toast(`${name} is set up.`); }} />{needs.length > 0 && <p style={{ marginTop: 14 }}>You can do this now. The number itself comes after {needs[0].name}.</p>}</>
      : <Loaded from={mine} rows={1}>{(m) => m.numbers.length ? <TestCall n={m.numbers[0]} /> : needs.length ? <div className="tell" style={{ background: "#fff" }}><span>{house.name} is ready. Still needed before it can have a number: {needs.map((x) => x.name).join(", ")}.</span><button type="button" className="btn fill small" onClick={() => jump(needs[0].id)}>Go to {needs[0].name}</button></div> : <PickOwn id={house.id} name={house.name} done={mine.reload} />}</Loaded>}</div></section>;
}

// ----- the page ------------------------------------------------------------------------------

export function AdminConnections() {
  const conn = useApi<Connected>("admin?view=connections"), me = useApi<Me>("me"), d = conn.data, { toast } = useSay();
  const [res, setRes] = useState<Partial<Record<Id, Result>>>({}), [busy, setBusy] = useState<ReadonlySet<Id>>(new Set()), [all, setAll] = useState(false), first = useRef(false), [here, setHere] = useState("");
  const saved = (x: Item) => (x.id === "profiles" ? Boolean(d?.profiles) : Boolean(d?.items.find((i) => i.key === (x.item ?? x.keys[0]))?.ok));
  const test = useCallback(async (id: Id) => {
    setBusy((b) => new Set(b).add(id));
    let r: Result;
    try { r = await post<Result>("test", { what: id }); } catch (e) { r = { ok: false, message: asError(e).message }; }
    setRes((was) => ({ ...was, [id]: r })); setBusy((b) => { const n = new Set(b); n.delete(id); return n; });
    return r.ok;
  }, []);
  // A saved key is not a working one, so everything saved is asked about when the page opens.
  useEffect(() => { if (!d || first.current) return; first.current = true; for (const x of LIST) if (saved(x)) void test(x.id); }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setHere(location.protocol === "https:" ? location.origin : ""); }, []);
  const loaded = Boolean(d && me.data);
  useEffect(() => { if (loaded && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, [loaded]);
  const state = (x: Item): "on" | "off" | "bad" | "wait" => { const r = res[x.id]; return busy.has(x.id) ? "wait" : r ? (r.ok ? "on" : saved(x) || (x.id === "profiles" && d?.moved) ? "bad" : "off") : saved(x) ? "wait" : "off"; };
  const on = LIST.filter((x) => state(x) === "on").length, needs = LIST.filter((x) => NEED.includes(x.id) && state(x) !== "on"), wire = useWire(`${on} ${busy.size} ${loaded}`);
  const everything = async () => { setAll(true); await conn.reload(); const oks = await Promise.all(LIST.map((x) => test(x.id))); setAll(false); const n = oks.filter(Boolean).length; toast(n === LIST.length ? "Everything is connected." : `${n} of ${LIST.length} answered. The rest say why below.`); };
  const setup = async () => {
    setBusy((b) => new Set(b).add("profiles"));
    try { await post("setup"); await conn.reload(); if (await test("profiles")) toast("Calls and texts are set up at Telnyx."); }
    catch (e) { reportCaught(e, "business-phone/setup"); setRes((w) => ({ ...w, profiles: { ok: false, message: asError(e).message } })); setBusy((b) => { const n = new Set(b); n.delete("profiles"); return n; }); }
  };

  const row = (x: Item) => {
    const s = state(x), r = res[x.id], set = x.id === "profiles", miss = set ? LIST.filter((y) => ["origin", "telnyx", "telnyx_key"].includes(y.id) && !saved(y)) : [], hook = x.hook && d?.webhooks[x.hook];
    const how = x.how && <details open={s !== "wait"}><summary>{s === "on" ? "Where to find it" : "How to add it"}</summary><ol>{x.how.map((h, i) => <li key={i}>{h}</li>)}<li>Save it on the server under {x.keys.length > 1 ? "these names" : "this name"}, then press Test.</li></ol>{x.keys.map((k) => <CopyBox key={k} text={k} name={k} />)}
        {x.id === "origin" && here && <><p style={{ marginTop: 10, fontWeight: 600 }}>This page is open at</p><CopyBox text={here} name="this address" /></>}
        <span className="acts">{x.id === "database" && <a className="btn quiet small" href={project ? `${supabase}/sql/new` : supabase} target="_blank" rel="noopener">Open the SQL Editor</a>}{x.link && <a className="btn quiet small" href={x.link[0]} target="_blank" rel="noopener">{x.link[1]}</a>}</span></details>;
    const hooks = x.hook && <><p style={{ marginTop: 8, fontWeight: 600 }}>{x.hookName}</p>{hook?.startsWith("https://") ? <CopyBox text={hook} name={x.hookName ?? ""} /> : <p style={{ color: "var(--ink-2)" }}>It appears here once the site address is saved.</p>}</>;
    return <section className="con" id={`con-${x.id}`} data-off={s === "on" ? undefined : ""}><div className="hd"><h2>{x.name}</h2><St kind={s === "on" ? "" : s === "bad" ? "bad" : s === "wait" ? "warn" : "off"}>{s === "on" ? "Connected" : s === "bad" ? "Failed" : s === "wait" ? "Checking" : "Not connected"}</St>
      <span className="acts">{set && <Go type="button" className={`btn small ${s === "on" ? "quiet" : "teal"}`} busy={busy.has(x.id)} disabled={miss.length > 0} onClick={() => void setup()}>{s === "on" || d?.moved ? "Set up again" : "Set up"}</Go>}<Go type="button" className="btn line small" aria-label={`Test ${x.name}`} busy={!set && busy.has(x.id)} disabled={busy.has(x.id)} onClick={() => void conn.reload().then(() => test(x.id))}>Test</Go></span>
      {s !== "on" && <p>{x.on} <b>{x.without}</b></p>}</div>
      <p className={`res ${r?.ok ? "t" : "c"}`} role="status">{busy.has(x.id) ? "" : r?.message}</p>
      {x.id === "stripe" && s === "on" && d?.stripeTest && <p style={{ marginTop: 6 }}>Swap in the live key and its own webhook secret before you sell.</p>}
      {miss.length > 0 && <p className="c" style={{ marginTop: 6 }}>First connect: {miss.map((m) => m.name).join(", ")}.</p>}
      {s === "on" ? <details key="on"><summary aria-label={`Details of ${x.name}`}>Details</summary><p>{x.on}</p>{how}{hooks}</details> : <>{how}{hooks}</>}</section>;
  };

  const groups = [...new Set(LIST.map((x) => x.group))];
  return <div className="pg-admin-connections"><div className="dbar"><h1>Connections<small>{!d ? "From nothing to a ringing phone, in order." : on === LIST.length ? "Everything is connected." : `${on} of ${LIST.length} connected. Do them from the top.`}</small></h1><Go type="button" className="btn teal small" busy={all} disabled={!d} onClick={() => void everything()}>Test everything</Go></div>
    <WhereKeysGo />
    <div className="wire" ref={wire.box} data-standout="line-through-connections" data-component="tracing-beam"><canvas ref={wire.cv} aria-hidden="true" />
      {d ? groups.map((g) => <div key={g}><h2 className="grp">{g}</h2>{LIST.filter((x) => x.group === g).map((x) => <div key={x.id}>{row(x)}</div>)}</div>)
        : conn.error ? <div style={{ padding: "20px 0" }}><Trouble error={conn.error} help={<button type="button" className="btn line small" onClick={() => { void conn.reload(); void me.reload(); }}>Try again</button>} />{row(LIST[0])}</div> : <Waiting rows={4} />}
      {d && me.data && <><h2 className="grp">5. Before texts reach people</h2><Registration me={me.data} reload={me.reload} /></>}</div>
    {d && me.data ? <><h2 className="grp">6. Your own line, then a test call</h2><Own needs={needs} me={me.data} reload={me.reload} /></> : me.error && <Trouble error={me.error} retry={() => void me.reload()} />}
    {on > 0 && on < LIST.length && d && <p className="note">{many(LIST.length - on, "connection")} left.</p>}
  </div>;
}
