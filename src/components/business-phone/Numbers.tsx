"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { admin, to } from "@/lib/business-phone/brand";
import { isOpen } from "@/lib/business-phone/routing";
import { api, asError, useApi, type ApiError } from "./api";
import { useDesk, type CallRow, type Desk } from "./callLog";
import { useDash, type MyNumber, type MyOrder } from "./Dash";
import { many, pretty, price } from "./format";
import { Icon } from "./icons";
import { aiState, insteadOf, routingOf, sentence } from "./routes";
import { Empty, Go, Loaded, Sheet, St, Tabs, Trouble, useDo, useSay, Waiting } from "./ui";
import { Voice } from "./Voice";
import "./css/numbers.css";

const PENDING = ["queued", "ordering", "ordered"];

export function NumbersPage() {
  const { me, numbers } = useDash(), { desk } = useDesk(), { toast } = useSay(), [adding, setAdding] = useState<Found | true | null>(null), data = numbers.data, { reload } = numbers;
  // A failed order is news for two weeks, unless the number came through another way.
  const orders = (data?.orders ?? []).filter((o, i, all) => PENDING.includes(o.status) || (Date.now() - Date.parse(o.at) < 14 * 864e5 && !data!.numbers.some((n) => n.e164 === o.e164) && all.findIndex((x) => x.e164 === o.e164) === i));
  const coming = orders.filter((o) => PENDING.includes(o.status)), waiting = coming.length > 0, was = useRef<string[]>([]);
  useEffect(() => { if (!waiting) return; const t = setInterval(() => { if (!document.hidden) void reload(); }, 8000); return () => clearInterval(t); }, [waiting, reload]);
  useEffect(() => { if (!data) return; const got = was.current.find((e) => data.numbers.some((n) => n.e164 === e)); if (got) toast(`${pretty(got)} is ready.`); was.current = data.orders.filter((o) => PENDING.includes(o.status)).map((o) => o.e164); }, [data, toast]);
  const held = data?.numbers.length ?? 0, extra = data && me.limits && !me.business.house ? Math.max(0, held - data.included) : 0;
  return <div className="pg-numbers">
    <div className="dbar"><h1>Phone Numbers<small className="num">{!data ? "The numbers customers call and text" : `${many(held, "number")}.${me.business.house || !me.limits ? "" : ` Your plan includes ${data.included}${extra ? `, so ${extra} ${extra === 1 ? "is" : "are"} extra` : ""}.`}`}</small></h1><button type="button" className="btn teal small" onClick={() => setAdding(true)}><Icon n="plus" />Add a number</button></div>
    <div data-standout="number-lines" data-component="number-ticker"><Loaded from={numbers} rows={3}>{(d) => d.numbers.length || orders.length ? <>
      {d.numbers.length > 0 && <p className="key"><span><b>Latest calls</b></span><span><i className="p" />Your team</span><span><i className="s2" />Receptionist</span><span><i className="s3" />Missed</span></p>}
      <ul className="own">{orders.map((o) => <OrderRow key={o.id} o={o} again={() => setAdding({ e164: o.e164, type: o.type, place: "", sms: true, voice: true })} />)}{d.numbers.map((n) => <Line key={n.id} n={n} desk={desk.data} />)}</ul></>
      : <Empty actions={<button type="button" className="btn teal" onClick={() => setAdding(true)}>Add a number</button>}><p className="big0 num" aria-hidden="true">(___) ___-____</p><p>You have no numbers yet. Choose one and customers can call and text it.{me.limits && !me.business.house ? ` Your plan includes ${d.included}.` : ""}</p></Empty>}</Loaded></div>
    {adding && <AddSheet start={adding === true ? null : adding} used={held + coming.length} close={() => setAdding(null)} />}
  </div>;
}

function OrderRow({ o, again }: { o: MyOrder; again: () => void }) {
  const slow = Date.now() - Date.parse(o.at) > 20 * 60_000;
  return <li className="wait"><div><p className="lab">{o.type === "toll_free" ? "New toll-free number" : "New number"}</p><p className="big num">{pretty(o.e164)}</p></div>
    <div role="status">{o.status === "failed" ? <><p><St kind="bad">The order did not go through</St></p><p className="then">{o.error || "The phone network could not complete the order."} You are not charged for this number.</p></>
      : <><p><St kind="warn">Ordering</St></p><p className="then">{slow ? "This is taking longer than usual. We keep trying, and it shows here when it is ready." : "Usually a few minutes. You can leave this page."}</p></>}</div>
    <div className="acts">{o.status === "failed" ? <button type="button" className="btn teal small" onClick={again}>Try again</button> : slow && <Link className="btn line small" href={to("dashboard/support")}>Contact support</Link>}</div></li>;
}

interface Tally { team: number; ai: number; missed: number; more: boolean }
/** Counts the calls we can see, and says so when there are more. */
function useTally(id: string, seen: boolean): { tally: Tally | null; error: ApiError | null } {
  const { data, error } = useApi<{ calls: CallRow[]; more: boolean }>(seen ? `me/calls?number=${id}` : null, 60);
  const tally = useMemo(() => {
    if (!data) return null;
    const now = new Date(), from = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1), list = data.calls.filter((c) => Date.parse(c.at) >= from), ai = list.filter((c) => c.handledBy === "ai").length, missed = list.filter((c) => c.direction === "incoming" && (c.status === "missed" || c.status === "voicemail")).length;
    return { ai, missed, team: list.length - ai - missed, more: data.more && list.length === data.calls.length };
  }, [data]);
  return { tally, error };
}

function Line({ n, desk }: { n: MyNumber; desk: Desk | null }) {
  const { me, tz, nameOf } = useDash(), ref = useRef<HTMLLIElement>(null), [seen, setSeen] = useState(false), { tally: t, error } = useTally(n.id, seen);
  useEffect(() => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); o.disconnect(); } }, { rootMargin: "300px" }); o.observe(ref.current!); return () => o.disconnect(); }, []);
  const r = routingOf(n.routing), two = me.limits?.businessHours !== false, open = !two || isOpen(me.business.settings.hours, tz, new Date()), now = open ? "open" as const : "closed" as const, then = open ? "closed" as const : "open" as const;
  const ai = aiState(desk, n.id, me.connected.phone), name = desk?.numbers.find((x) => x.id === n.id)?.receptionist?.config.name || "The AI receptionist", href = to(`dashboard/numbers/${n.id}`);
  const uses = r[now] === "ai" || (two && r[then] === "ai") || ([r[now], two && r[then]].includes("forward") && r.noAnswer === "ai"), sum = t ? t.team + t.ai + t.missed : 0;
  const parts: [string, number][] = t ? [["p", t.team], ["r", t.ai], ["k", t.missed]] : [];
  let at = 0; const segs = parts.filter(([, v]) => v).map(([k, v]) => { const a = at / sum; at += v; return `${k}:${(a + 0.01).toFixed(3)}-${Math.max(a + 0.02, at / sum - 0.012).toFixed(3)}`; }).join(" ");
  return <li ref={ref}><div><p className="lab">{n.label || "No name yet"}</p><Link className="big num" href={href}>{pretty(n.e164)}</Link>
    <p className="calls">{sum > 0 && <Voice segs={segs} style={{ width: `${Math.round(18 + Math.min(50, sum))}%` }} />}<span>{t ? sum ? <><b className="num">{sum}{t.more ? " or more" : ""}</b> {sum === 1 && !t.more ? "call" : "calls"} this month</> : "No calls this month" : error ? "Calls did not load" : "Counting calls"}</span></p></div>
    <div><p className="now">{two ? (open ? "Open now. " : "Closed now. ") : ""}{sentence(r, now, name, nameOf)}</p>{two && <p className="then">{open ? "When you are closed: " : "When you are open: "}{sentence(r, then, name, nameOf)}</p>}
      {uses && ai && !ai.ready && <p className="then not">{ai.why} {insteadOf(desk, n.id, r, n.e164)}</p>}{n.assignedTo && <p className="then">Assigned to {n.assignedTo}</p>}</div>
    <div className="acts"><Link className="btn line small" href={href} aria-label={`Open ${pretty(n.e164)}`}>Open</Link></div></li>;
}

// ----- adding one ------------------------------------------------------------------------

interface Found { e164: string; type: "local" | "toll_free"; place: string; sms: boolean; voice: boolean }

function AddSheet({ start, used, close }: { start: Found | null; used: number; close: () => void }) {
  const { me } = useDash(), [pick, setPick] = useState<Found | null>(start), [gone, setGone] = useState<string[]>([]), [kind, setKind] = useState<Found["type"]>(start?.type ?? "local"), [q, setQ] = useState("");
  if (me.role === "agent") return <Sheet title="Add a number" onClose={close}><p>Only the account owner or an admin can add a number. Ask them to add it for you.</p><div className="acts"><button type="button" className="btn fill" onClick={close}>Close</button></div></Sheet>;
  if (!me.limits) return <Sheet title="Choose a plan first" onClose={close}><p>A number needs a running plan. Your first number comes with it.</p><div className="acts"><Link className="btn teal" href={to(me.subscription ? "dashboard/billing" : "get-started")}>Choose a plan</Link><button type="button" className="btn line" onClick={close}>Not now</button></div></Sheet>;
  if (!me.connected.phone) return <Sheet title="Ordering is not open yet" onClose={close}><p>Phone service is not connected yet, so numbers cannot be ordered.</p><div className="acts">{me.admin ? <Link className="btn teal" href={admin("connections")}>Open Connections</Link> : <Link className="btn teal" href={to("dashboard/support")}>Ask support</Link>}<button type="button" className="btn line" onClick={close}>Close</button></div></Sheet>;
  if (pick) return <Order key={pick.e164} n={pick} used={used} close={close} back={(taken) => { if (taken) setGone((g) => [...g, pick.e164]); setPick(null); }} />;
  return <Sheet title="Add a number" onClose={close}><Tabs className="tabs kind" label="Kind of number" list={[["local", "Local"], ["toll_free", "Toll-free"]]} now={kind} pick={setKind} />
    {gone.length > 0 && <p className="tell bad" role="alert" style={{ marginBottom: 16 }}><span>Someone else just took {pretty(gone[gone.length - 1])}. Pick another one.</span></p>}
    <Search key={kind} kind={kind} q={q} setQ={setQ} skip={gone} pick={setPick} /></Sheet>;
}

function Search({ kind, q, setQ, skip, pick }: { kind: Found["type"]; q: string; setQ: (q: string) => void; skip: string[]; pick: (n: Found) => void }) {
  const [list, setList] = useState<Found[] | null>(null), [error, setError] = useState<ApiError | null>(null), [again, setAgain] = useState(0);
  const typed = kind === "toll_free" ? "" : q.trim(), digits = /^\d*$/.test(typed), ready = kind === "toll_free" || (digits ? typed.length === 3 : typed.length > 2);
  useEffect(() => {
    setError(null); setList(null);
    if (!ready) return;
    const stop = new AbortController(), t = setTimeout(async () => {
      const p = new URLSearchParams({ type: kind }), [city, state] = typed.split(",").map((x) => x.trim());
      if (typed) { if (digits) p.set("area", typed); else { p.set("city", city); if (state && /^[a-z]{2}$/i.test(state)) p.set("state", state.toUpperCase()); } }
      try { const r = await api<{ numbers: Found[] }>(`public/numbers?${p}`, "GET", undefined, stop.signal); if (!stop.signal.aborted) setList(r.numbers); }
      catch (e) { if (!stop.signal.aborted) setError(asError(e)); }
    }, kind === "local" ? 450 : 0);
    return () => { clearTimeout(t); stop.abort(); };
  }, [kind, typed, digits, ready, again]);
  const left = list?.filter((n) => !skip.includes(n.e164));
  return <>{kind === "local" && <label className="f">Area code or city<input value={q} autoFocus autoComplete="off" placeholder="937, or Dayton, OH" onChange={(e) => setQ(e.target.value)} /></label>}
    <div aria-live="polite" style={{ marginTop: 16 }}>{!ready ? <p className="note">Type a three digit area code, or a city such as Columbus, OH.</p> : error ? <Trouble error={error} retry={() => setAgain(again + 1)} help={error.notConnected ? <Link className="btn line small" href={to("dashboard/support")}>Ask support</Link> : undefined} /> : !left ? <Waiting rows={2} />
      : left.length ? <ul className="found">{left.map((n) => <li key={n.e164}><span><b className="num">{pretty(n.e164)}</b><small>{[n.place || (kind === "toll_free" ? "Toll-free" : ""), n.sms ? "" : "calls only, no texts"].filter(Boolean).join(", ")}</small></span><button type="button" className="btn line small" aria-label={`Choose ${pretty(n.e164)}`} onClick={() => pick(n)}>Choose</button></li>)}</ul>
        : <div className="empty" style={{ padding: "20px 0" }}><p>No numbers found{typed ? ` for “${typed}”` : ""}. Try an area code nearby.</p><button type="button" className="btn line small" onClick={() => setAgain(again + 1)}>Search again</button></div>}</div></>;
}

/** Nothing is ordered until the number and what it costs have been read and agreed to. */
function Order({ n, used, close, back }: { n: Found; used: number; close: () => void; back: (taken: boolean) => void }) {
  const { me, numbers } = useDash(), { toast } = useSay(), { busy, run } = useDo(), shop = useApi<{ extraNumberCents: number }>("public"), own = me.business.house;
  const [asked, setAsked] = useState(""), [ok, setOk] = useState(false), [bad, setBad] = useState(""), included = numbers.data?.included ?? 0, extra = !own && (Boolean(asked) || used >= included), cents = shop.data?.extraNumberCents;
  const cost = asked || (cents === undefined ? "" : `Your plan includes ${included}. This one adds ${price(cents)} a month.`);
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (extra && !ok) return setBad("Tick the box to agree to the extra monthly price.");
    void run(async () => {
      const { order } = await api<{ order: MyOrder }>("me/numbers", "POST", { number: n.e164, type: n.type, acceptExtra: extra && ok });
      await numbers.reload(); close();
      if (order.status === "active") toast(`${pretty(n.e164)} is ready.`); else if (order.status !== "failed") toast(`${pretty(n.e164)} is ordered.`);
    }, "order", (err) => {
      if (err.code === "extra_charge") { setAsked(err.message); setOk(false); setBad(""); return true; }
      if (err.code === "number_taken") { back(true); return true; }
    });
  };
  return <Sheet title="Order this number" onClose={close}><p className="chosen num">{pretty(n.e164)}</p>{n.place && <p>{n.place}</p>}<form noValidate onSubmit={go}>
    {own ? <p className="tell" style={{ marginTop: 18 }}><span>This is your own account, so there is no plan price. Your phone provider bills you for this number every month until you release it.</span></p>
      : !extra ? <p className="tell good" style={{ marginTop: 18 }}><span>Included in your plan. $0 extra a month.</span></p>
        : shop.error && !cost ? <div style={{ marginTop: 18 }}><Trouble error={shop.error} retry={() => void shop.reload()} /></div>
          : !cost ? <Waiting rows={1} /> : <div className="pick"><label className="agree"><input type="checkbox" checked={ok} aria-invalid={Boolean(bad)} onChange={(e) => { setOk(e.target.checked); setBad(""); }} /><span>Add {pretty(n.e164)} to my bill. {cost}</span></label>{bad && <span className="err" role="alert">{bad}</span>}</div>}
    <p className="note">Callers leave a voicemail until you choose who answers.{n.sms ? " Texts from a new number can be blocked until your carrier registration covers it." : " This number takes calls only, no texts."}</p>
    <div className="acts"><Go busy={busy === "order"} disabled={extra && !cost}>{extra ? "Order and pay monthly" : "Order this number"}</Go><button type="button" className="btn line" disabled={Boolean(busy)} onClick={() => back(false)}>Back to numbers</button></div></form></Sheet>;
}
