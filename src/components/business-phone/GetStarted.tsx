"use client";

// Choose a number, a plan, an account and a name, then pay on Stripe's page.
// Nothing here says "bought" until the server lists the order.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { to } from "@/lib/business-phone/brand";
import { areaCode, toE164 } from "@/lib/business-phone/phone";
import type { Storefront } from "@/lib/business-phone/server/storefront";
import type { NumberType, Plan } from "@/lib/business-phone/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { api, useApi, type ApiError, type Load } from "./api";
import { emailOk, google, signIn, signUp, type Problem } from "./auth";
import type { Me, MyOrder, Numbers } from "./Dash";
import { many, pretty, price, usd } from "./format";
import { burst, calm, CORAL, INK, TEAL } from "./line";
import { GoogleMark, Password } from "./Login";
import { Go, Li, St, Tabs, Trouble, useDo, useSay, Waiting } from "./ui";
import { useTrace } from "./Voice";
import "./css/start.css";

type Num = { e164: string; type: NumberType; place: string; sms?: boolean };
interface Kept { num: Num | null; plan: string; done?: boolean }
type Props = Pick<Storefront, "plans" | "canSearch" | "canBuy"> & { over: Storefront["overage"]; query: Record<string, string> };

const TOLL = /^(\+?1)?8(00|33|44|55|66|77|88)/;
const typeOf = (n: string, said = ""): NumberType => (said === "toll_free" || (!said && TOLL.test(n)) ? "toll_free" : "local");
const kindWords = (n: Num) => [n.type === "toll_free" ? "Toll-free, free for the caller" : [n.place, "local number"].filter(Boolean).join(", ").replace(/^l/, "L"), n.sms === false && "calls only, no texts"].filter(Boolean).join(", ");
const CLOSED = "Numbers are not on sale yet.";

// ----- choices survive Google, the emailed link and Stripe ------------------------
const KEY = "bp-start";
function keep(k: Kept) {
  try { sessionStorage.setItem(KEY, JSON.stringify(k)); } catch { /* A private window can refuse storage. The page address carries the same choices. */ }
}
function kept(): Kept | null {
  try {
    const k = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<Kept> | null, e164 = toE164(k?.num?.e164);
    return k && { num: e164 && k.num ? { e164, type: typeOf(e164, k.num.type), place: String(k.num.place ?? ""), sms: k.num.sms } : null, plan: String(k.plan ?? ""), done: k.done === true };
  } catch { return null; /* Refused or damaged storage means nothing was kept. */ }
}
const here = (num: Num | null, plan: string) => {
  const q = new URLSearchParams();
  if (num) { q.set("number", num.e164.slice(2)); q.set("type", num.type); }
  if (plan) q.set("plan", plan);
  return to("get-started") + (q.size ? `?${q}` : "");
};

// ----- the line: one stretch for each step -----------------------------------------
const BUY = ["Number", "Plan", "Account", "Business", "Pay"], ORDER = ["Paid", "Ordering", "Connecting", "Ready"];
function Track({ labels, done, now, bad = -1, order }: { labels: string[]; done: boolean[]; now: number; bad?: number; order?: boolean }) {
  const n = labels.length, over = done.every(Boolean);
  const { ref, wake } = useTrace({
    at: (u) => {
      const i = Math.min(n - 1, Math.max(0, Math.floor(((u - 0.02) / 0.96) * n))), a = 0.02 + (i * 0.96) / n, b = a + 0.96 / n, p = (0.028 * 4) / n;
      if (order && over && i === n - 1) { const m = (a + b) / 2, g = 0.05; return { q: true, c: CORAL, a: Math.max(burst(u, m - g * 1.75, m - g * 0.15), burst(u, m + g * 0.15, m + g * 1.75)) }; }
      if (bad === i) return { a: burst(u, a + p, b - p) * 0.22, c: CORAL, q: true };
      if (i === now) return { a: burst(u, a + p, b - p) * (order ? 0.5 : 0.42), c: order ? TEAL : CORAL };
      return done[i] ? { a: burst(u, a + p, b - p) * (order ? 1 : 0.8), c: order ? TEAL : INK } : { a: 0, c: "#15180e59" };
    },
  });
  const key = `${done}${now}${bad}`;
  useEffect(() => wake(order ? 6000 : 2200), [key, order, wake]);
  return <div className="track" data-standout="order-on-the-line" data-component="timeline"><canvas ref={ref} aria-hidden="true" />
    {labels.map((l, i) => <span key={l} className={`sta ${done[i] || i === now ? "on" : ""} ${bad === i ? "bad" : ""}`} style={{ left: `${(0.02 + ((i + 0.5) * 0.96) / n) * 100}%` }} aria-current={i === now ? "step" : undefined} data-step={order ? undefined : `Step ${i + 1} of ${n}: `}>{l}</span>)}</div>;
}
function Top({ title, sub, side, children }: { title: string; sub: ReactNode; side?: ReactNode; children?: ReactNode }) {
  return <section className="buy"><div className="in"><h1>{title}</h1><p className="lead sub2">{sub}</p>{side && <p className="have">{side}</p>}</div>{children}</section>;
}
const Tell = ({ bad, children, action }: { bad?: boolean; children: ReactNode; action?: ReactNode }) => <div className={`tell ${bad ? "bad" : ""}`} role={bad ? "alert" : "status"}><span>{children}</span>{action}</div>;

// ----- finding a number --------------------------------------------------------------
function Finder({ start, type: first, onChoose, onClosed, busy }: { start: string; type: NumberType; onChoose: (n: Num) => void; onClosed?: () => void; busy?: string }) {
  const [q, setQ] = useState(start), [type, setType] = useState<NumberType>(first), [path, setPath] = useState<string | null>(null), [all, setAll] = useState(false);
  const typed = q.trim(), digits = /^\d/.test(typed), area = digits ? areaCode(typed) : null;
  const toll = type === "toll_free", bad = digits && typed.replace(/\D/g, "").length >= 3 && !area ? "Area codes have three digits, such as 937." : "";
  useEffect(() => {
    setAll(false);
    const p = new URLSearchParams({ type });
    if (digits) { if (!area) return setPath(null); p.set("area", area); }
    else if (typed) {
      if (typed.length < 3) return setPath(null);
      const [, city, state] = /^(.*?)(?:,\s*|\s+)([a-z]{2})$/i.exec(typed) ?? [null, typed, ""];
      p.set("city", city); if (state) p.set("state", state.toUpperCase());
    } else if (!toll) return setPath(null);
    const t = setTimeout(() => setPath(`public/numbers?${p}`), 450);
    return () => clearTimeout(t);
  }, [typed, type, digits, area, toll]);
  const from = useApi<{ numbers: Num[] }>(path);
  const down = from.error?.notConnected;
  useEffect(() => { if (down) onClosed?.(); }, [down, onClosed]);
  const change = (v: string) => { setQ(v); const d = /^\s*\d/.test(v) ? areaCode(v) : null; if (d) setType(typeOf(d)); else if (/^\s*[a-z]/i.test(v)) setType("local"); };
  const list = from.data?.numbers ?? [], show = all ? list : list.slice(0, 5);
  return <>
    <div className="finder"><label className="area">{toll ? "Toll-free code" : "Area code or city"}<input name="area" autoComplete="off" maxLength={40} placeholder={toll ? "800" : "937"} value={q} aria-invalid={Boolean(bad)} aria-describedby="findE" onChange={(e) => change(e.target.value)} /></label>
      <Tabs label="Kind of number" list={[["local", "Local"], ["toll_free", "Toll-free"]]} now={type} pick={(t) => { setType(t); setQ(""); }} /></div>
    <p className="err" id="findE" role="alert">{bad}</p>
    <div className="found" aria-live="polite" aria-busy={from.loading}>
      {!path ? <p className="note">{typed && !bad ? "Keep typing: three digits, or a city name." : bad ? "" : "Type your area code or your city to see numbers you can buy."}</p>
        : down ? <Tell>{CLOSED} We are still connecting the phone service.</Tell>
          : from.error ? from.error.status === 400 ? <Tell bad>{from.error.message}</Tell> : <Tell bad action={<button type="button" className="btn line small" onClick={() => void from.reload()}>Try again</button>}>{from.error.status ? "We could not load numbers just now." : from.error.message}</Tell>
            : !from.data ? <Waiting rows={3} />
              : !list.length ? <div className="none"><p>No open numbers for “{typed || "toll-free"}” right now. Try {toll ? "another code, such as 833 or 844" : "a nearby area code or city"}.</p><button type="button" className="btn line small" onClick={() => { setType(toll ? "local" : "toll_free"); setQ(""); }}>{toll ? "Search local numbers" : "Show toll-free numbers"}</button></div>
                : <><ul className="rows">{show.map((n) => { const p = pretty(n.e164), a = n.e164.slice(2, 5); return <li key={n.e164}><span className="n num">{area === a ? <>(<mark>{a}</mark>{p.slice(4)}</> : p}</span><span className="w">{n.place || (n.type === "toll_free" ? "Toll-free" : "United States")}<span>{n.type === "toll_free" ? "Free for the caller" : "Local number"}{n.sms === false && ", calls only"}</span></span><Go type="button" className="btn line small" busy={busy === n.e164} disabled={Boolean(busy)} aria-label={`Choose ${p}`} onClick={() => onChoose(n)}>Choose</Go></li>; })}</ul>
                  {list.length > show.length && <button type="button" className="btn line small more" onClick={() => setAll(true)}>Show {list.length - show.length} more</button>}</>}
    </div></>;
}

// ----- one step ------------------------------------------------------------------------
function Step({ title, why, open, done, got, small, change, children }: { title: string; why: ReactNode; open: boolean; done: boolean; got?: ReactNode; small?: ReactNode; change?: { words: string; run: () => void }; children: ReactNode }) {
  return <div className={`step ${open ? "open" : done ? "" : "todo"}`}><div><h2 tabIndex={-1}>{title}</h2>{open && <p className="why">{why}</p>}</div>
    {open ? <div className="body">{children}</div> : done && <div className="got"><span>{got}{small && <small>{small}</small>}</span>{change && <button type="button" className="btn line small" aria-label={`${change.words} ${title.toLowerCase()}`} onClick={change.run}>{change.words}</button>}</div>}</div>;
}

export function GetStarted(p: Props) {
  const [order, setOrder] = useState(p.query.order ?? "");
  const back = useCallback(() => { history.replaceState(null, "", to("get-started")); setOrder(""); }, []);
  return <div className="pg-start">{order ? <Order first={order} back={back} /> : <Buy {...p} query={p.query.order ? {} : p.query} />}</div>;
}

function Buy({ plans, over, canSearch, canBuy, query }: Props) {
  const asked = toE164(query.number), router = useRouter(), { toast } = useSay(), { busy, run } = useDo();
  const [num, setNum] = useState<Num | null>(asked ? { e164: asked, type: typeOf(asked, query.type), place: "" } : null);
  const [planId, setPlan] = useState(query.plan ?? ""), [picked, setPicked] = useState(""), [skip, setSkip] = useState(false);
  const [at, setAt] = useState<number | null>(null), [ready, setReady] = useState(false), [shut, setShut] = useState(!canBuy);
  const [note, setNote] = useState(query.canceled ? "You left before paying. Nothing was charged, and your choices are saved." : ""), [bad, setBad] = useState(false);
  const [mail, setMail] = useState<{ email: string; password: string } | null>(null), [held, setHeld] = useState(false);
  const [agree, setAgree] = useState(false), [payErr, setPayErr] = useState<{ words: string; href?: string; label?: string } | null>(null), [leaving, setLeaving] = useState(false);
  const me = useApi<Me>("me", mail ? 5 : 0), who = me.data?.signedIn ? me.data : null, biz = who?.business ?? null;
  const [name, setName] = useState(""), [nameErr, setNameErr] = useState("");
  const plan = plans.find((x) => x.id === planId) ?? null, choice = plans.find((x) => x.id === picked) ?? plan ?? plans.find((x) => x.id === "business") ?? plans[0];
  const steps = useRef<HTMLDivElement>(null), move = useRef(false);

  // What was chosen before leaving fills in whatever the address did not say.
  useEffect(() => {
    const was = kept();
    if (was && !was.done) { setNum((n) => (n ? (was.num?.e164 === n.e164 ? was.num : n) : was.num)); setPlan((x) => x || was.plan); }
    setReady(true);
    // Coming back from Stripe with the browser's own Back button wakes this same page.
    const f = (e: PageTransitionEvent) => { if (e.persisted) setLeaving(false); };
    addEventListener("pageshow", f); return () => removeEventListener("pageshow", f);
  }, []);
  useEffect(() => { if (ready) { keep({ num, plan: planId }); history.replaceState(null, "", here(num, planId)); } }, [ready, num, planId]);
  useEffect(() => { if (who) setMail(null); }, [who]);

  const complete = [Boolean(num) || (shut && skip), Boolean(plan), Boolean(who), Boolean(biz), false];
  const open = at ?? complete.indexOf(false);
  const go = (i: number | null, words = "", wrong = false) => { move.current = true; setAt(i); setNote(words); setBad(wrong); setPayErr(null); };
  /** After signing in or saving: the next open step follows from what the server now says. */
  const settle = async () => { move.current = true; await me.reload(); setAt(null); setNote(""); setPayErr(null); };
  useEffect(() => {
    if (!move.current) return;
    move.current = false;
    const el = steps.current?.children[open]; el?.querySelector("h2")?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
  }, [open]);
  const close = useCallback(() => setShut(true), []);

  if (mail && !who) return <CheckEmail {...mail} next={here(num, planId)} me={me} back={() => setMail(null)} />;
  if (who && (who.limits || held)) return <Have title="You already have a plan." sub={who.plan ? `${biz?.name ?? "Your business"} is on ${who.plan.name}.` : "Your business is already set up."}
    say={num ? <>To add {pretty(num.e164)}, search for it in Phone Numbers. You will see any extra cost before you agree to it.</> : "Add another number in Phone Numbers, or change your plan in Billing."}
    acts={<><Link className="btn fill" href={to("dashboard")}>Open your dashboard</Link><Link className="btn line" href={to("dashboard/numbers")}>Add a number</Link><Link className="btn line" href={to("dashboard/billing")}>Change plan</Link></>} />;
  if (biz?.status === "suspended") return <Have title="This account is paused." sub="Nothing can be ordered until it is open again." say="Write to us and we will tell you why, and what to do." acts={<><Link className="btn fill" href={to("dashboard/support")}>Get help</Link><Link className="btn line" href={to("dashboard")}>Open your dashboard</Link></>} />;

  const saveName = (e: FormEvent) => {
    e.preventDefault();
    const v = name.trim();
    if (v.length < 2) { setNameErr("Type the name of your business."); (e.currentTarget as HTMLFormElement).querySelector("input")?.focus(); return; }
    void run(async () => {
      if (biz) { const r = await api<{ warning: string | null }>("me/settings", "PATCH", { name: v }); if (r.warning) toast(r.warning); }
      else await api("me", "POST", { name: v });
      await settle();
    }, "name", (x) => { if (x.status === 401) { void me.reload(); go(null, "You were signed out. Sign in again to go on.", true); } else setNameErr(x.notConnected ? "We can’t save this yet. Accounts are still being connected." : x.message); return true; });
  };
  const refused = (e: ApiError): true => {
    const was = num ? pretty(num.e164) : "That number";
    if (e.code === "number_taken") { setNum(null); go(0, `Someone else just took ${was}. Nothing was charged. Pick another one and go on from here.`, true); }
    else if (e.code === "has_plan") { setHeld(true); void me.reload(); }
    else if (e.notConnected) setShut(true);
    else if (e.code === "no_business") { void me.reload(); go(3, "Type your business name again. Nothing was charged.", true); }
    else if (e.status === 401) { void me.reload(); go(null, "You were signed out. Sign in again to go on. Nothing was charged.", true); }
    else if (e.code === "suspended") setPayErr({ words: "This account is paused, so nothing can be ordered. Nothing was charged.", href: to("dashboard/support"), label: "Get help" });
    else if (e.status === 403) setPayErr({ words: "Only the owner of this account can pay. Ask them to sign in and order the number.", href: to("dashboard"), label: "Open your dashboard" });
    else if (e.status === 404) { setPlan(""); setPicked(""); router.refresh(); go(1, "That plan is no longer sold. Nothing was charged. Pick another one.", true); }
    else if (e.status === 400) { setNum(null); go(0, "Choose a phone number first. Nothing was charged.", true); }
    else setPayErr({ words: e.status ? "We could not open the payment page. Nothing was charged. Try again in a minute." : `${e.message} Nothing was charged.`, href: to("dashboard/support"), label: "Get help" });
    return true;
  };
  const pay = (e: FormEvent) => {
    e.preventDefault();
    if (!num) return go(0, "Choose a phone number first.");
    if (!agree) { setPayErr({ words: "Tick the box to agree before you pay." }); (e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>("[name=agree]")?.focus(); return; }
    setPayErr(null);
    void run(async () => { const { url } = await api<{ url: string }>("me/checkout", "POST", { plan: planId, number: num.e164, type: num.type }); setLeaving(true); location.assign(url); }, "pay", refused);
  };
  const leave = async () => {
    const { error } = (await getSupabaseBrowserClient()?.auth.signOut()) ?? { error: null };
    if (error) return go(null, "You were not signed out. Check your connection and try again.", true);
    setName(""); await me.reload(); go(2);
  };
  const ai = Boolean(choice?.limits.ai), shown = name.trim() || biz?.name || "Your business", said = note && <Tell bad={bad}>{note}</Tell>;
  const trouble = me.error && !me.data && (me.error.notConnected ? <Tell>Accounts are not open yet. Nothing can be ordered, and nothing is charged. You can still look at numbers and plans.</Tell> : <Trouble error={me.error} retry={() => void me.reload()} />);
  return <>
    <Top title="Get your business number." sub={shut ? `${CLOSED} You can set up your account now and nothing is charged.` : "Five short steps. You pay at the end."}
      side={!who && <>Already with us? <Link href={to("login") + (query.next ? `?next=${encodeURIComponent(query.next)}` : "")}>Sign in</Link></>}><Track labels={BUY} done={complete} now={open} /></Top>
    <section className="steps"><div className="in" ref={steps}>
      <Step title="Your number" why={shut ? "The number customers will call and text." : "Pick the number customers will call and text. You can add more once you are in."} open={open === 0} done={complete[0]} got={num ? pretty(num.e164) : "Choose later"} small={num ? kindWords(num) : "Numbers are not on sale yet"} change={{ words: "Change", run: () => go(0) }}>
        {said}{shut || !canSearch ? <Tell>{CLOSED} Set up your account now, and choose your number as soon as they are.</Tell> : <Finder key={num?.e164 ?? "new"} start={num && num.type === "local" ? num.e164.slice(2, 5) : areaCode(query.area ?? "") ?? query.area ?? ""} type={num?.type ?? typeOf(query.area ?? "", query.type)} onClosed={close} onChoose={(n) => { setNum(n); go(null); }} />}
        {shut && <div className="acts"><button type="button" className="btn fill" onClick={() => { setSkip(true); go(null); }}>Set up my account</button></div>}
        {!shut && canSearch && <p className="note">Every number here is open right now. We check it again before you pay.</p>}
      </Step>
      <Step title="Your plan" why={<>Change it whenever you like. <Link href={to("pricing")}>Work out your monthly bill</Link></>} open={open === 1} done={complete[1]} got={plan && `${plan.name}, ${price(plan.price_cents)} a month`} small={plan && about(plan)} change={{ words: "Change", run: () => go(1) }}>
        {said}{choice ? <><div role="radiogroup" aria-label="Plan">{plans.map((x) => <label className="opt" key={x.id}><input type="radio" name="plan" value={x.id} checked={x.id === choice.id} onChange={() => setPicked(x.id)} /><b>{x.name}</b><em className="num">{price(x.price_cents)}</em><p>{about(x)}</p></label>)}</div>
          <div className="acts"><button type="button" className="btn fill" onClick={() => { setPlan(choice.id); setPicked(""); go(null); }}>Use this plan</button></div></> : <Tell action={<button type="button" className="btn line small" onClick={() => router.refresh()}>Check again</button>}>No plan is on sale right now, so nothing can be ordered.</Tell>}
      </Step>
      <Step title="Your account" why="This is how you sign in to see calls and texts." open={open === 2} done={complete[2]} got={who?.email} small="Signed in" change={getSupabaseBrowserClient() ? { words: "Switch", run: () => void leave() } : undefined}>
        {said}{trouble || (me.loading ? <Waiting rows={2} /> : <Account next={here(num, planId)} onMail={setMail} onIn={settle} />)}
      </Step>
      <Step title="Your business" why="The name callers hear when the phone is answered for you." open={open === 3} done={complete[3]} got={biz?.name} change={who?.role !== "agent" ? { words: "Change", run: () => { setName(biz?.name ?? ""); go(3); } } : undefined}>
        {said}{trouble || <form noValidate onSubmit={saveName}><label className="bigf">Business name<input name="business" autoComplete="organization" maxLength={80} placeholder="Harbor Plumbing" value={name} aria-invalid={Boolean(nameErr)} aria-describedby="bizE" onChange={(e) => { setName(e.target.value); setNameErr(""); }} /></label><p className="err" id="bizE" role="alert">{nameErr}</p>
          <p className="hear"><span>{ai ? "When Riley answers, callers hear" : "When a call goes to voicemail, callers hear"}</span><q>{ai ? `${shown}, this is Riley. How can I help?` : `You have reached ${shown}. Please leave a message after the tone.`}</q></p>
          <div className="acts"><Go className="btn fill" busy={busy === "name"}>Use this name</Go></div></form>}
      </Step>
      <Step title="Check and pay" why={shut ? "Nothing can be paid for yet." : "You type your card on Stripe’s secure page. We never see the card number."} open={open === 4} done={false}>
        {said}{shut || !plan ? <div className="shut"><p className="lead"><b>{CLOSED}</b> We are still connecting the phone service and card payment. Nothing was ordered and nothing was charged.</p><p>Your account and business name are saved.{num && ` We cannot hold ${pretty(num.e164)} for you until sales open.`}</p><div className="acts"><Link className="btn fill" href={to("dashboard")}>Open your dashboard</Link><Link className="btn line" href={to("receptionist")}>See Riley take a call</Link></div></div>
          : <form noValidate onSubmit={pay}>{num && <Li a={pretty(num.e164)} b="Included" c={kindWords(num)} />}<Li a={plan.name} b={usd(plan.price_cents)} c="Each month, on the day of the month you start." />
            <Li a="Past what the plan includes" c={`Calls ${usd(over.call)} a minute, texts ${usd(over.text)} each${plan.limits.ai ? `, AI minutes ${usd(over.ai)} if you keep Riley on` : ""}.`} />
            <div className="due"><span>Due today<br /><i>before tax</i></span><b className="num">{price(plan.price_cents)}</b></div>
            <label className="agree"><input type="checkbox" name="agree" checked={agree} aria-describedby="payE" onChange={(e) => { setAgree(e.target.checked); setPayErr(null); }} /><span>I agree to the <Link href={to("legal#terms")} target="_blank">Terms</Link> and will only text people who said yes, as the <Link href={to("legal#texting")} target="_blank">Texting consent policy</Link> explains.</span></label>
            <div id="payE" role="alert">{payErr && (payErr.href ? <div className="tell bad"><span>{payErr.words}</span><Link className="btn line small" href={payErr.href}>{payErr.label}</Link></div> : <p className="err">{payErr.words}</p>)}</div>
            <div className="acts"><Go busy={busy === "pay" || leaving}>{busy === "pay" ? "Checking the number" : leaving ? "Opening Stripe" : "Go to secure payment"}</Go></div>
            <p className="note">No contract. Cancel in Billing and the plan runs to the end of the month you paid for. Calls work once the number is ready. Texts are delivered after US phone carriers register your business.</p></form>}
      </Step>
    </div></section></>;
}
const about = ({ limits: l, tagline }: Plan) => `${tagline}. ${[many(l.numbers, "number"), many(l.callMinutes, "call minute"), many(l.texts, "text"), l.aiMinutes > 0 && many(l.aiMinutes, "AI minute")].filter(Boolean).join(", ")}.`;

const Have = ({ title, sub, say, acts }: { title: string; sub: string; say: ReactNode; acts: ReactNode }) => <><Top title={title} sub={sub}><Track labels={ORDER} done={[true, true, true, true]} now={-1} order /></Top><section className="steps after"><div className="in"><p className="lead">{say}</p><div className="acts">{acts}</div></div></section></>;

// ----- the account ------------------------------------------------------------------------
function Account({ next, onMail, onIn }: { next: string; onMail: (m: { email: string; password: string }) => void; onIn: () => Promise<void> }) {
  const [old, setOld] = useState(false), [email, setEmail] = useState(""), [password, setPassword] = useState(""), [bad, setBad] = useState<Problem | null>(null), [busy, setBusy] = useState("");
  const form = useRef<HTMLFormElement>(null), err = (f: string) => (bad?.field === f ? bad.words : "");
  const wrong = (p: Problem) => { setBad(p); if (p.field) form.current?.querySelector<HTMLInputElement>(`[name=${p.field}]`)?.focus(); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk(email)) return wrong({ field: "email", words: "Type an email address, like name@yourshop.com." });
    if (old ? !password : password.length < 8) return wrong({ field: "password", words: old ? "Type your password." : "Use at least 8 characters." });
    setBad(null); setBusy("go");
    const r = old ? await signIn(email, password) : await signUp(email, password, next);
    if (r === "check-email") onMail({ email: email.trim(), password }); else if (r === "in") await onIn(); else wrong(r);
    setBusy("");
  };
  return <form noValidate ref={form} onSubmit={submit}>
    {bad && !bad.field && <Tell bad>{bad.words}</Tell>}
    <Go type="button" className="btn goog" busy={busy === "google"} disabled={Boolean(busy)} onClick={async () => { setBad(null); setBusy("google"); const p = await google(next); if (p) { setBad(p); setBusy(""); } }}><GoogleMark />{busy === "google" ? "Opening Google" : "Continue with Google"}</Go><p className="or">or use your email</p>
    <div className="fg two-up"><div><label className="f">Email<input name="email" type="email" autoComplete="email" value={email} aria-invalid={Boolean(err("email"))} aria-describedby="emE" onChange={(e) => { setEmail(e.target.value); setBad(null); }} /></label><p className="err" id="emE" role="alert">{err("email")}</p></div>
      <div><Password fresh={!old} value={password} set={(v) => { setPassword(v); setBad(null); }} error={err("password")} />{!old && <p className="note tip">At least 8 characters.</p>}</div></div>
    <div className="acts"><Go className="btn fill" busy={busy === "go"} disabled={Boolean(busy)}>{old ? "Sign in" : "Create account"}</Go><button type="button" className="btn quiet" onClick={() => { setOld(!old); setBad(null); }}>{old ? "I need a new account" : "I already have an account"}</button>{old && <Link className="btn quiet" href={`${to("login")}?next=${encodeURIComponent(next)}`}>Forgot your password?</Link>}</div></form>;
}

function CheckEmail({ email, password, next, me, back }: { email: string; password: string; next: string; me: Load<Me>; back: () => void }) {
  const [busy, setBusy] = useState(""), [say, setSay] = useState<{ words: string; bad?: boolean } | null>(null);
  const again = async () => { setBusy("again"); const r = await signUp(email, password, next); setBusy(""); if (r === "in") return void me.reload(); setSay(typeof r === "object" ? { words: r.words, bad: true } : { words: "Sent again. It can take a few minutes." }); };
  // Opening the link on a phone signs in the phone. The password signs in this screen.
  const check = async () => { setBusy("check"); const r = await signIn(email, password); if (r === "in") await me.reload(); else setSay(typeof r === "object" ? { words: r.words, bad: true } : null); setBusy(""); };
  return <><Top title="Check your email." sub="We sent you a link. Open it to finish making your account."><Track labels={BUY} done={[true, true, false, false, false]} now={2} /></Top>
    <section className="steps after"><div className="in"><p className="theirs mailto">{email}</p><div className="grid2"><div>
      <p className="lead">The link brings you back here with your number and plan still chosen. Nothing has been charged.</p>{say && <Tell bad={say.bad}>{say.words}</Tell>}
      <div className="acts"><Go type="button" className="btn fill" busy={busy === "check"} disabled={Boolean(busy)} onClick={() => void check()}>I opened the link</Go><Go type="button" className="btn line" busy={busy === "again"} disabled={Boolean(busy)} onClick={() => void again()}>Send it again</Go></div></div>
      <div><p>No email after a few minutes? Look in spam, and check the address above for a typo. If you made an account with this email before, no new link is sent: go back and sign in.</p><div className="acts"><button type="button" className="btn line small" onClick={back}>Go back</button></div></div></div></div></section></>;
}

// ----- after paying ------------------------------------------------------------------------
type Now = "loading" | "on" | "awaiting_payment" | "queued" | "ordering" | "ordered" | "active" | "failed";
function Order({ first, back }: { first: string; back: () => void }) {
  const [id, setId] = useState(first), [want, setWant] = useState<Num | null>(null), [over, setOver] = useState(false), [slow, setSlow] = useState(false), [note, setNote] = useState(""), { busy, run } = useDo();
  const box = useApi<Numbers>(`me/numbers?order=${encodeURIComponent(id)}`, over ? 0 : 4), me = useApi<Me>("me", over ? 0 : 8), o = box.data?.order;
  useEffect(() => setWant((w) => w ?? kept()?.num ?? null), []);
  useEffect(() => { if (o) setWant((w) => (w?.e164 === o.e164 ? w : { e164: o.e164, type: o.type, place: "" })); }, [o]);
  const now: Now = !box.data ? "loading" : !o ? (me.data?.limits ? "on" : "awaiting_payment") : o.status === "canceled" ? "awaiting_payment" : (o.status as Now);
  useEffect(() => { setOver(now === "active" || now === "failed"); setSlow(false); const t = setTimeout(() => setSlow(true), 120_000); return () => clearTimeout(t); }, [now, id]);
  useEffect(() => { const k = kept(); if (k && now === "active") keep({ ...k, done: true }); }, [now]);
  const mine = want && box.data?.numbers.find((n) => n.e164 === want.e164);
  const plan = me.data?.plan, spare = box.data ? box.data.included - box.data.numbers.length - box.data.orders.filter((x) => x.status !== "failed").length : 0;

  if (now === "loading") {
    const e = box.error, out = e?.status === 401;
    return <><Top title="Checking your order." sub="One moment." ><Track labels={ORDER} done={[false, false, false, false]} now={0} order /></Top><section className="steps after"><div className="in">
      {!e ? <Waiting rows={3} /> : out ? <Tell action={<Link className="btn fill small" href={`${to("login")}?next=${encodeURIComponent(to(`get-started?order=${id}`))}`}>Sign in</Link>}>Sign in to see this order. If you paid, it carries on without you.</Tell>
        : e.code === "no_business" ? <Tell action={<button type="button" className="btn fill small" onClick={back}>Get a business number</button>}>There is no order on the account you are signed in with.</Tell>
          : <Tell bad action={<button type="button" className="btn line small" onClick={() => void box.reload()}>Try again</button>}>We could not read your order just now. If you paid, it carries on without this page.</Tell>}
    </div></section></>;
  }
  const at = { on: 1, awaiting_payment: 0, queued: 1, ordering: 1, ordered: 2, active: 4, failed: 1 }[now], waiting = now === "queued" || now === "ordering" || now === "ordered";
  const swap = (n: Num) => void run(async () => {
    const r = await api<{ order: MyOrder }>("me/numbers", "POST", { number: n.e164, type: n.type });
    setNote(""); setWant(n); setId(r.order.id); keep({ num: n, plan: plan?.id ?? "" }); history.replaceState(null, "", to(`get-started?order=${r.order.id}`));
    await box.reload(); scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
  }, n.e164, (e) => { setNote(e.code === "number_taken" ? `Someone else just took ${pretty(n.e164)}. Pick another one.` : e.code === "extra_charge" ? `${e.message} Add it in Phone Numbers if you want it.` : e.notConnected ? "Numbers cannot be ordered just now. Your plan stays on. Try again later." : e.code === "network" ? "The phone company did not take that order. Pick another number, or try again in a minute." : e.message); return true; });
  const dash = <Link className="btn line" href={to("dashboard/numbers")}>Go to Phone Numbers</Link>, help = <Link className="btn line" href={to("dashboard/support")}>Get help</Link>;
  const V: { h: string; s: string; say: ReactNode; acts: ReactNode } = now === "active" ? { h: "Your number is ready.", s: "Call it from your own phone to hear what customers hear.", say: <>Callers reach voicemail until you choose who answers: {plan?.limits.ai ? "Riley, " : ""}your own phone or voicemail.</>, acts: <><Link className="btn teal" href={to(mine ? `dashboard/numbers/${mine.id}` : "dashboard/numbers")}>Choose who answers</Link><Link className="btn line" href={to("dashboard")}>Open your dashboard</Link></> }
    : now === "failed" ? { h: "That number could not be ordered.", s: "The phone company did not complete the order. You do not own this number.", say: <>Your payment was for the plan, and the plan is on. {spare > 0 ? `It includes ${many(box.data?.included ?? 1, "number")}, so the next number you pick costs nothing extra.` : "You can add a number in Phone Numbers."} Nothing is refunded automatically. If you no longer want the plan, write to us.</>, acts: help }
      : now === "on" ? { h: "Your plan is on.", s: "The payment went through.", say: "Your number is in Phone Numbers, or on its way there.", acts: <Link className="btn fill" href={to("dashboard/numbers")}>Go to Phone Numbers</Link> }
        : now === "awaiting_payment" ? slow ? { h: "Your payment is not confirmed yet.", s: "Stripe has not told us that it went through.", say: "If you paid, the order starts by itself when it does. Do not pay again. If you left Stripe’s page before paying, nothing was charged.", acts: <><button type="button" className="btn fill" onClick={() => { setSlow(false); void box.reload(); }}>Check again</button><button type="button" className="btn line" onClick={back}>I did not pay, go back</button>{help}</> }
          : { h: "Checking your payment.", s: "This usually takes a few seconds.", say: "Keep this page open. As soon as the payment is confirmed, we order your number.", acts: <Link className="btn line" href={to("dashboard")}>Open your dashboard</Link> }
          : slow ? { h: "Still working on it.", s: "The phone company is taking longer than usual.", say: "We keep trying every few minutes. You do not need to order again, and you will not be charged again.", acts: <>{dash}{help}</> }
            : { h: "Setting up your number.", s: "Payment received. Watch it here, or leave and come back.", say: "You can close this page. The order carries on, and the number appears in Phone Numbers.", acts: dash };
  const LOG: [string, string][] = [[at ? "Payment received" : "Payment", plan ? `${plan.name}, ${usd(plan.price_cents)} a month` : "Confirmed by Stripe"], ["Ordering your number", want ? pretty(want.e164) : "The one you chose"], ["Connecting it to your account", "So calls and texts reach you"], ["Ready to ring", "Try it from your own phone"]];
  return <><Top title={V.h} sub={<span role="status">{V.s}</span>}><Track labels={ORDER} done={ORDER.map((_, i) => i < at)} now={at < 4 && now !== "failed" ? at : -1} bad={now === "failed" ? 1 : -1} order /></Top>
    <section className="steps after"><div className="in">{want && <p className={`theirs num ${now === "failed" ? "gone" : ""}`}>{pretty(want.e164)}</p>}
      {box.error && <Tell bad>We could not check just now. We will keep trying.</Tell>}
      <div className="grid2"><ul className="log" aria-live="polite">{LOG.map(([a, b], i) => { const wrong = now === "failed" && i === 1, cur = i === at && !wrong && now !== "failed" && now !== "on"; return <li key={a} className={i < at ? "on" : cur || wrong ? "now" : ""}><span>{a}<small>{b}</small></span><St kind={wrong ? "bad" : i < at ? "" : cur ? "warn" : "off"}>{wrong ? "Not available" : i < at ? "Done" : cur ? (slow ? (i ? "Still trying" : "Not confirmed") : i ? "Working" : "Checking") : "Next"}</St></li>; })}</ul>
        <div><p className="lead">{V.say}</p><div className="acts">{V.acts}</div>{(now === "active" || waiting) && <p className="note">Texts are delivered after US phone carriers register your business.</p>}</div></div>
      {now === "failed" && spare > 0 && <div className="swap body"><h2>Pick another number</h2>{note && <Tell bad action={dash}>{note}</Tell>}<Finder start={want?.type === "local" ? want.e164.slice(2, 5) : ""} type={want?.type ?? "local"} onChoose={swap} busy={busy} /></div>}
    </div></section></>;
}
