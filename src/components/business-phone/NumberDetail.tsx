"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import { safeToDial, toE164 } from "@/lib/business-phone/phone";
import { isOpen } from "@/lib/business-phone/routing";
import type { Routing } from "@/lib/business-phone/types";
import { api, ApiError, asError, useApi } from "./api";
import { markOf, otherEnd, told, useDesk, useWho, type CallRow, type Desk } from "./callLog";
import { useDash, type MyNumber } from "./Dash";
import { length, pretty, when as whenAt } from "./format";
import { Mini } from "./icons";
import { aiState, hoursRows, insteadOf, routingOf, type Pick3 } from "./routes";
import { Empty, Field, Go, Loaded, Sheet, St, Tabs, Trouble, useDo, useSay } from "./ui";
import { Voice } from "./Voice";
import "./css/number-detail.css";

const Back = () => <Link className="back" href={to("dashboard/numbers")}>Back to Phone Numbers</Link>;

export function NumberDetail({ id }: { id: string }) {
  const { numbers } = useDash(), [gone, setGone] = useState("");
  if (gone) return <div className="pg-number-detail"><Back /><div className="dbar"><h1>Number released<small className="num">{pretty(gone)} is no longer yours. Calls and texts to it stopped.</small></h1></div><div className="box" data-standout="released" data-component="animated-beam"><p>Past calls and messages on it stay in your account.</p><div className="acts" style={{ marginTop: 18 }}><Link className="btn teal small" href={to("dashboard/numbers")}>See my numbers</Link><Link className="btn line small" href={to(`dashboard/calls?number=${id}`)}>See past calls</Link></div></div></div>;
  return <div className="pg-number-detail"><Back />{!numbers.data && <h1 className="vh">Phone number</h1>}<Loaded from={numbers} rows={3}>{(d) => {
    const n = d.numbers.find((x) => x.id === id);
    return n ? <Detail key={n.id} n={n} released={() => setGone(n.e164)} /> : <><div className="dbar"><h1>Number not found</h1></div><div className="box" data-standout="call-path" data-component="animated-beam"><Empty actions={<Link className="btn teal" href={to("dashboard/numbers")}>See my numbers</Link>}><p>This number is not on your account. It may have been released.</p></Empty></div></>;
  }}</Loaded></div>;
}

interface Draft { label: string; assignedTo: string; open: Pick3; closed: Pick3; forwardTo: string; noAnswer: Routing["noAnswer"]; greeting: string }
const draftOf = (n: MyNumber): Draft => { const r = routingOf(n.routing); return { label: n.label, assignedTo: n.assignedTo, open: r.open, closed: r.closed, forwardTo: r.forwardTo && pretty(r.forwardTo), noAnswer: r.noAnswer, greeting: r.greeting }; };
const ROUTE: (keyof Draft)[] = ["open", "closed", "forwardTo", "noAnswer", "greeting"];

function Detail({ n, released }: { n: MyNumber; released: () => void }) {
  const { me, tz, numbers } = useDash(), { desk, aiName } = useDesk(), { toast } = useSay(), { busy, run } = useDo(), router = useRouter();
  const [edits, setEdits] = useState<Partial<Draft>>({}), [bad, setBad] = useState<Partial<Record<keyof Draft, string>>>({}), [release, setRelease] = useState(false), form = useRef<HTMLFormElement>(null);
  const saved = draftOf(n), s: Draft = { ...saved, ...edits }, changed = (Object.keys(edits) as (keyof Draft)[]).filter((k) => s[k] !== saved[k]), dirty = changed.length > 0;
  const two = me.limits?.businessHours !== false, openNow = isOpen(me.business.settings.hours, tz, new Date()), [view, setView] = useState<"open" | "closed">(!two || openNow ? "open" : "closed"), leave = useLeaveGuard(dirty);
  const hasAi = desk.data ? desk.data.allowed : Boolean(me.limits?.ai), ai = aiName(n.id), may = me.role !== "agent", rings = s.open === "forward" || (two && s.closed === "forward");
  const put = <K extends keyof Draft>(k: K, v: Draft[K]) => { setEdits((e) => ({ ...e, [k]: v })); setBad((b) => ({ ...b, [k]: "" })); if (k === "open" || k === "closed") setView(k); };
  const send = async (d: Draft, keys: (keyof Draft)[]) => {
    const body = { ...(keys.includes("label") ? { label: d.label } : {}), ...(keys.includes("assignedTo") ? { assignedTo: d.assignedTo } : {}), ...(keys.some((k) => ROUTE.includes(k)) ? { routing: { open: d.open, closed: d.closed, forwardTo: d.forwardTo, noAnswer: d.noAnswer, greeting: d.greeting } } : {}) };
    const r = await api<{ number: Pick<MyNumber, "id" | "label" | "assignedTo" | "routing"> }>(`me/numbers/${n.id}`, "PATCH", body);
    numbers.set((was) => ({ ...was, numbers: was.numbers.map((x) => (x.id === n.id ? { ...x, ...r.number } : x)) }));
  };
  const save = async () => {
    const wrong: typeof bad = {}, phone = toE164(s.forwardTo), d = { ...s };
    if (rings) wrong.forwardTo = !safeToDial(phone) ? "Enter the 10 digit phone to ring." : phone === n.e164 ? "A number cannot ring itself. Enter a different phone." : "";
    else d.forwardTo = saved.forwardTo;
    // A hidden choice left over from an older plan must not block saving the rest.
    if (!hasAi && !rings) d.noAnswer = "voicemail";
    if (!two) d.closed = d.closed === "ai" && !hasAi ? "voicemail" : d.closed === "forward" && !d.forwardTo ? "voicemail" : d.closed;
    if (!hasAi) for (const k of ["open", "closed"] as const) if (d[k] === "ai") wrong[k] = "Your plan does not include the AI receptionist. Choose a phone or voicemail.";
    if (!hasAi && rings && d.noAnswer === "ai") wrong.noAnswer = "Your plan does not include the AI receptionist. Choose voicemail.";
    const routes = changed.some((k) => ROUTE.includes(k));
    if (routes && Object.values(wrong).some(Boolean)) { setBad(wrong); requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()); return false; }
    const before = saved, keys = changed;
    return run(async () => { await send(d, keys); setEdits({}); setBad({}); toast(routes ? "Saved. The next call follows this path." : "Saved.", () => void run(() => send(before, keys))); }, "save");
  };
  const err = (k: "open" | "closed") => bad[k] && <span className="err" role="alert">{bad[k]}</span>;
  return <>
    <div className="top1"><h1 className="num">{pretty(n.e164)}</h1></div>
    <Path s={s} n={n} view={two ? view : "open"} setView={setView} two={two} openNow={openNow} ai={ai} desk={desk.data} />
    {!may && <div className="tell" style={{ marginBottom: 20 }}><span>You can look, but only the account owner or an admin can change this number.</span></div>}
    <div className="cols wide"><form className="box form" ref={form} noValidate onSubmit={(e) => { e.preventDefault(); if (dirty) void save(); }}><fieldset disabled={!may}>
      <fieldset><legend>This number</legend><div className="fg two-up"><Field label="Name"><input value={s.label} maxLength={60} placeholder="Main line" onChange={(e) => put("label", e.target.value)} /></Field><Field label="Assigned to"><input value={s.assignedTo} maxLength={60} placeholder="A person or a team" onChange={(e) => put("assignedTo", e.target.value)} /></Field></div></fieldset>
      <fieldset><legend>{two ? "During open hours" : "Who answers"}</legend><Tri name="open" now={s.open} pick={(v) => put("open", v)} ai={ai} hasAi={hasAi} bad={Boolean(bad.open)} />{err("open")}{!two && <p className="note">One path, day and night. Different answers after hours come with a larger plan. <Link href={to("dashboard/billing")}>See plans</Link></p>}</fieldset>
      {two && <fieldset><legend>When you are closed</legend><Tri name="closed" now={s.closed} pick={(v) => put("closed", v)} ai={ai} hasAi={hasAi} bad={Boolean(bad.closed)} />{err("closed")}</fieldset>}
      {!hasAi && desk.data && <p className="note plans">The AI receptionist is not in your plan. <Link href={to("dashboard/billing")}>See plans</Link></p>}
      {rings && <fieldset><legend>The phone that rings</legend><div className="fg two-up"><Field label="Phone number" error={bad.forwardTo}><input type="tel" inputMode="tel" autoComplete="tel" placeholder="(937) 555-0100" value={s.forwardTo} aria-invalid={Boolean(bad.forwardTo)} onChange={(e) => put("forwardTo", e.target.value)} onBlur={() => { const p = toE164(s.forwardTo); if (p && pretty(p) !== s.forwardTo) put("forwardTo", pretty(p)); }} /></Field>
        <Field label="If nobody picks up" error={bad.noAnswer}><select value={s.noAnswer} aria-invalid={Boolean(bad.noAnswer)} onChange={(e) => { put("noAnswer", e.target.value === "ai" ? "ai" : "voicemail"); }}>{(hasAi || s.noAnswer === "ai") && <option value="ai">{ai} answers</option>}<option value="voicemail">Voicemail</option></select></Field></div></fieldset>}
      <fieldset><legend>Voicemail greeting</legend><p className="note" id="greet-help" style={{ marginTop: 4 }}>Read aloud before the beep. Leave it empty to use the greeting in <Link href={to("dashboard/settings")}>Business Settings</Link>.</p><label className="f" style={{ marginTop: 10 }}><textarea aria-label="Voicemail greeting" aria-describedby="greet-help" maxLength={500} value={s.greeting} placeholder={me.business.settings.greeting || `You have reached ${me.business.name}. Please leave a message after the tone.`} onChange={(e) => put("greeting", e.target.value)} /></label></fieldset>
    </fieldset>{dirty && may && <div className="savebar"><b role="status">Not saved yet</b><button type="button" className="btn line small" disabled={Boolean(busy)} onClick={() => { setEdits({}); setBad({}); }}>Undo changes</button><Go className="btn teal small" busy={busy === "save"}>Save changes</Go></div>}</form>
      <div className="stack">{two && <section className="box"><div className="bh"><h2>Open hours</h2><Link href={to("dashboard/settings")}>Change hours</Link></div><div className="hrs num">{hoursRows(me.business.settings.hours).map(([d, h]) => <span key={d} style={{ display: "contents" }}><span>{d}</span><b style={{ fontWeight: 600 }}>{h}</b></span>)}</div></section>}
        <RecentCalls id={n.id} ai={ai} />
        <section className="box"><div className="bh"><h2>{ai === "Your receptionist" ? "AI receptionist" : `${ai} on this number`}</h2><Link href={to("dashboard/receptionist")}>Open</Link></div><p>{aiState(desk.data, n.id, me.connected.phone)?.why || `What ${ai === "Your receptionist" ? "the receptionist" : ai} says and asks when answering this number.`}</p></section>
        <LineCheck id={n.id} />
        <section className="box"><h2>Release this number</h2><p style={{ margin: "8px 0 14px" }}>You give it up for good. Someone else may get it.</p>{me.role === "owner" ? <button type="button" className="btn line small" onClick={() => setRelease(true)}>Release number</button> : <p className="note" style={{ marginTop: 0 }}>Only the account owner can release a number.</p>}</section></div></div>
    {release && <Release n={n} close={() => setRelease(false)} done={() => { setEdits({}); released(); void numbers.reload(); }} />}
    {leave.next && <Sheet title="Leave without saving?" onClose={leave.stay}><p>Your changes to {pretty(n.e164)} are not saved yet.</p><div className="acts"><Go type="button" busy={busy === "save"} onClick={async () => { const go = leave.next; if (await save()) router.push(go); else leave.stay(); }}>Save and leave</Go><button type="button" className="btn line" onClick={() => { setEdits({}); router.push(leave.next); }}>Leave without saving</button><button type="button" className="btn quiet" onClick={leave.stay}>Stay here</button></div></Sheet>}
  </>;
}

/** Stops a click on any link, or closing the tab, while there is something to lose. */
function useLeaveGuard(dirty: boolean) {
  const [next, setNext] = useState("");
  useEffect(() => {
    if (!dirty) return;
    const close = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (!a || a.target === "_blank" || a.closest("dialog") || a.origin !== location.origin || e.ctrlKey || e.metaKey || e.shiftKey || e.button || a.pathname === location.pathname) return;
      e.preventDefault(); e.stopPropagation(); setNext(a.pathname + a.search + a.hash);
    };
    addEventListener("beforeunload", close); document.addEventListener("click", click, true);
    return () => { removeEventListener("beforeunload", close); document.removeEventListener("click", click, true); };
  }, [dirty]);
  return { next, stay: () => setNext("") };
}

const Tri = ({ name, now, pick, ai, hasAi, bad }: { name: string; now: Pick3; pick: (v: Pick3) => void; ai: string; hasAi: boolean; bad: boolean }) => <div className="tri" role="radiogroup" aria-label={name === "open" ? "Who answers during open hours" : "Who answers when you are closed"}>{([["ai", `${ai} answers`], ["forward", "Ring a phone"], ["voicemail", "Voicemail"]] as const).map(([v, words]) => <label key={v} className={`radio ${v === "ai" && !hasAi ? "no" : ""}`}><input type="radio" name={name} value={v} checked={now === v} aria-invalid={bad && now === v ? true : undefined} disabled={v === "ai" && !hasAi && now !== "ai"} onChange={() => pick(v)} />{words}</label>)}</div>;

/** The whole way a call goes, drawn as the call itself. */
function Path({ s, n, view, setView, two, openNow, ai, desk }: { s: Draft; n: MyNumber; view: "open" | "closed"; setView: (v: "open" | "closed") => void; two: boolean; openNow: boolean; ai: string; desk: Desk | null }) {
  const { me, nameOf } = useDash(), w = s[view], phone = toE164(s.forwardTo), config = desk?.numbers.find((x) => x.id === n.id)?.receptionist?.config;
  const does = config?.booking.on ? "Takes a message or an appointment request." : "Answers questions and takes a message.", vm = "It plays your greeting, then records their message.";
  const stops: [string, string, "k" | "r" | "x" | "v"][] = [["A customer calls", pretty(n.e164), "k"]];
  if (w === "ai") stops.push([`${ai} answers`, does, "r"]);
  else if (w === "voicemail") stops.push(["They leave a voicemail", vm, "v"]);
  else {
    const known = phone && nameOf(phone) !== pretty(phone) ? nameOf(phone) : "";
    stops.push([phone ? (phone === me.ringPhone ? "Rings your phone" : known ? `Rings ${known}` : "Rings a phone") : "Rings a phone", phone ? `${pretty(phone)}. Pick up and you are talking.` : "Add the phone to ring below.", "x"]);
    stops.push(s.noAnswer === "ai" ? [`If nobody picks up, ${ai === "Your receptionist" ? "your receptionist" : ai}`, does, "r"] : ["If nobody picks up, voicemail", vm, "v"]);
  }
  const f = (x: number) => x.toFixed(3), segs = stops.map(([, , k], i) => { const a = i / stops.length + 0.012, b = (i + 1) / stops.length - 0.05; return k === "v" ? `p:${f(a)}-${f(a + (b - a) * 0.36)} k:${f(a + (b - a) * 0.44)}-${f(b)}` : `${k}:${f(a)}-${f(b)}`; }).join(" ");
  const state = aiState(desk, n.id, me.connected.phone), off = state && !state.ready && (w === "ai" || (w === "forward" && s.noAnswer === "ai"));
  return <section className="route" data-standout="call-path"><div className="rh"><h2>{two ? (view === "open" ? "When you are open" : "When you are closed") : "Every call, day and night"}</h2>{two && <Tabs label="Show the call path for" list={[["open", openNow ? "Open hours, now" : "Open hours"], ["closed", openNow ? "Closed" : "Closed, now"]]} now={view} pick={setView} />}</div>
    <div data-component="animated-beam" aria-live="polite"><Voice key={segs} segs={segs} /><div className="stops">{stops.map(([a, b]) => <div key={a}><b>{a}</b><span className="num">{b}</span></div>)}</div></div>
    {off && <div className="tell bad" style={{ marginTop: 20 }}><span>{state.why} {w === "ai" ? insteadOf(desk, n.id, { ...s, forwardTo: phone ?? "" }, n.e164) : "Callers leave a voicemail instead."}</span>{state.link && <Link className="btn line small" href={state.link.href}>{state.link.label}</Link>}</div>}</section>;
}

function RecentCalls({ id, ai }: { id: string; ai: string }) {
  const { tz } = useDash(), who = useWho(), calls = useApi<{ calls: CallRow[] }>(`me/calls?number=${id}`, 30);
  return <section className="box"><div className="bh"><h2>Recent calls</h2><Link href={to(`dashboard/calls?number=${id}`)}>All calls</Link></div><Loaded from={calls} rows={1}>{(d) => d.calls.length ? <div className="mini-list">{d.calls.slice(0, 4).map((c) => <Link key={c.id} href={to(`dashboard/calls?number=${id}&open=${c.id}`)}><Mini kind={markOf(c)} /><span><b className="num">{who(otherEnd(c))}</b><span>{told(c, ai)}{c.status === "completed" && c.secs ? `, ${length(c.secs)}` : ""}</span></span><time className="num" dateTime={c.at}>{whenAt(c.at, tz)}</time></Link>)}</div> : <p style={{ marginTop: 8, color: "var(--ink-2)" }}>No calls on this number yet.</p>}</Loaded></section>;
}

interface Check { ok: boolean; items: { what: string; ok: boolean; fix?: string }[] }
const fixAt = (fix = ""): [string, string] | null => (/Billing/.test(fix) ? ["Open Billing", "dashboard/billing"] : /AI Receptionist/.test(fix) ? ["Open AI Receptionist", "dashboard/receptionist"] : /registration/.test(fix) ? ["Open Business Settings", "dashboard/settings"] : /support/i.test(fix) ? ["Contact support", "dashboard/support"] : null);

/** Asks the phone network what is really set on this line, one plain answer each. */
function LineCheck({ id }: { id: string }) {
  const [got, setGot] = useState<Check | null>(null), [error, setError] = useState<ApiError | null>(null), { busy, run } = useDo();
  const go = () => { setError(null); void run(async () => setGot(await api<Check>(`me/numbers/${id}/check`)), "check", (e) => { setGot(null); setError(e.notConnected ? new ApiError("Phone service is not connected yet, so there is no live line to check.", e.status, e.code) : asError(e)); return true; }); };
  return <section className="box check"><h2>Check this line</h2><p style={{ margin: "8px 0 14px" }}>Looks at the live line and tells you what works. It changes nothing.</p>
    <div aria-live="polite">{error && <Trouble error={error} help={error.notConnected ? <Link className="btn line small" href={to("dashboard/support")}>Contact support</Link> : undefined} />}{got && <><p><b>{got.ok ? "Everything works." : "Something needs a look."}</b></p><ul>{got.items.map((i) => { const at = i.ok ? null : fixAt(i.fix); return <li key={i.what}><St kind={i.ok ? "" : "bad"}>{i.what}</St>{!i.ok && <p>{i.fix} {at && <Link href={to(at[1])}>{at[0]}</Link>}</p>}</li>; })}</ul></>}</div>
    <Go type="button" className="btn line small" busy={Boolean(busy)} onClick={go}>{busy ? "Checking the line" : got || error ? "Check again" : "Check the line"}</Go></section>;
}

function Release({ n, close, done }: { n: MyNumber; close: () => void; done: () => void }) {
  const [typed, setTyped] = useState(""), [bad, setBad] = useState(""), { busy, run } = useDo(), last = n.e164.slice(-4);
  const go = (e: FormEvent) => { e.preventDefault(); if (typed.trim() !== last) return setBad(`Those do not match. The last 4 digits are ${last}.`); void run(async () => { await api(`me/numbers/${n.id}`, "DELETE", { lastFour: last }); done(); }, "release", (err) => { setBad(err.message); return true; }); };
  return <Sheet title={<>Release <span className="num">{pretty(n.e164)}</span>?</>} onClose={close}><p>This cannot be undone. Calls and texts to this number stop at once, and you may not be able to get it back.</p><form noValidate style={{ marginTop: 18 }} onSubmit={go}><Field label={`Type its last 4 digits, ${last}`} error={bad}><input inputMode="numeric" maxLength={4} autoComplete="off" autoFocus value={typed} aria-invalid={Boolean(bad)} onChange={(e) => { setTyped(e.target.value); setBad(""); }} /></Field><div className="acts"><Go className="btn danger" busy={Boolean(busy)}>Release for good</Go><button type="button" className="btn line" disabled={Boolean(busy)} onClick={close}>Keep it</button></div></form></Sheet>;
}
