"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import { pretty, safeToDial, toE164 } from "@/lib/business-phone/phone";
import { isOpen, localTime } from "@/lib/business-phone/routing";
import type { Alert, DayHours, TenantSettings, WeekHours } from "@/lib/business-phone/types";
import { useDash } from "./Dash";
import { ask, plain, useLeaveGuard } from "./DeskParts";
import { hour } from "./format";
import { CORAL, ends, INK, TEAL } from "./line";
import { Field, Go, Sheet, Switch, useDo, useSay } from "./ui";
import { useTrace } from "./Voice";
import "./css/settings.css";

type D = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** The week starts on Monday here. The saved days count from Sunday. */
const DAYS: [D, string][] = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]];
const ZONES: [string, string][] = [["America/New_York", "Eastern Time"], ["America/Chicago", "Central Time"], ["America/Denver", "Mountain Time"], ["America/Phoenix", "Arizona Time"], ["America/Los_Angeles", "Pacific Time"], ["America/Anchorage", "Alaska Time"], ["Pacific/Honolulu", "Hawaii Time"]];
const EVENTS: [keyof Alert["on"], string][] = [["missed", "Missed call"], ["voicemail", "Voicemail"], ["ai", "Receptionist call"], ["appointment", "Appointment request"]];
const SLOTS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const ok = (h?: DayHours | null) => !h || h.open !== h.close;
const late = (h: DayHours) => h.close < h.open;
const long = (h: DayHours) => (mins(h.close) - mins(h.open) + 1440) % 1440;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface Form { name: string; settings: TenantSettings }

export function SettingsPage() {
  const { me, reloadMe } = useDash(), { busy, run } = useDo(), { toast } = useSay();
  const saved = useMemo<Form>(() => ({ name: me.business.name, settings: me.business.settings }), [me.business.name, me.business.settings]);
  const [draft, setDraft] = useState<Form | null>(null), [hot, setHot] = useState<D | null>(null), [bad, setBad] = useState<Record<string, string>>({}), [lost, setLost] = useState(""), [adding, setAdding] = useState(false), page = useRef<HTMLDivElement>(null);
  const now = draft ?? saved, s = now.settings, may = me.role !== "agent", limits = me.limits;
  const live = useRef(now);
  useEffect(() => { live.current = now; });
  const set = (part: Partial<TenantSettings>) => setDraft({ ...now, settings: { ...s, ...part } });
  const changed = (Object.keys(s) as (keyof TenantSettings)[]).filter((k) => !same(s[k], saved.settings[k])), n = changed.length + Number(now.name !== saved.name), guard = useLeaveGuard(n > 0);
  const day = (d: D, h: DayHours | null) => { const hours: WeekHours = { ...s.hours }; if (h) hours[d] = h; else delete hours[d]; setHot(d); set({ hours }); };
  const focus = (sel: string) => requestAnimationFrame(() => { const el = page.current?.querySelector<HTMLElement>(sel); el?.scrollIntoView({ block: "center" }); el?.focus({ preventScroll: true }); });
  const save = () => {
    const d = DAYS.find(([x]) => !ok(s.hours[x]));
    if (d) { setHot(d[0]); focus(`[name="close${d[0]}"]`); return; }
    const w = { ...(now.name.trim().length < 2 ? { name: "Type your business name." } : {}), ...(s.textBack.on && !s.textBack.body.trim() ? { tb: "Write the text, or switch it off." } : {}), ...(s.autoReply.when !== "off" && !s.autoReply.body.trim() ? { ar: "Write the reply, or choose Off." } : {}) };
    setBad(w); const first = Object.keys(w)[0];
    if (first) return focus(`[name="${first}"]`);
    setLost("");
    void run(async () => {
      const r = await ask<{ warning: string | null }>("me/settings", "PATCH", { ...(now.name === saved.name ? {} : { name: now.name }), settings: Object.fromEntries(changed.map((k) => [k, s[k]])) });
      await reloadMe(); setDraft(null); setHot(null); toast(r.warning ? plain(r.warning) : "Saved. Your numbers use these settings now.");
    }, "save", (e) => { setLost(e.status === 403 || e.status === 400 ? e.message : `${e.message} Your changes are still on this page.`); scrollTo({ top: 0 }); return true; });
  };
  const undo = () => { const was = now; setDraft(null); setHot(null); setBad({}); setLost(""); toast("Changes undone.", () => setDraft(was)); };
  const copy = () => { const was = s.hours, hours: WeekHours = { ...was }; for (const d of [2, 3, 4, 5] as const) { if (was[1]) hours[d] = { ...was[1] }; else delete hours[d]; } setHot(null); set({ hours }); toast("Monday’s hours copied to Tuesday through Friday.", () => setDraft({ ...live.current, settings: { ...live.current.settings, hours: was } })); };
  const drop = (i: number) => { const p = s.alerts[i]; set({ alerts: s.alerts.filter((_, j) => j !== i) }); toast(`${p.name} removed from alerts.`, () => { const c = live.current, l = [...c.settings.alerts]; l.splice(i, 0, p); setDraft({ ...c, settings: { ...c.settings, alerts: l } }); }); };
  const lose = (k: string) => setBad((b) => ({ ...b, [k]: "" })), upgrade = <Link href={to("dashboard/billing#plans")}>See plans</Link>;
  const zone = ZONES.some(([z]) => z === s.timezone) ? ZONES : [[s.timezone, s.timezone.replace(/_/g, " ")] as [string, string], ...ZONES];
  const byMail = s.alerts.some((a) => a.to.includes("@")), byText = s.alerts.some((a) => !a.to.includes("@"));
  return <div className="pg-settings" ref={page}>
    <div className="dbar"><h1>Business Settings<small>These apply to all your numbers.</small></h1></div>
    <div aria-live="polite">{!may && <div className="tell" style={{ marginBottom: 20 }}><span>You can look, but only the account owner or an admin can change these. Your own phone, further down, is yours to set.</span></div>}
      {lost && <div className="tell bad" style={{ marginBottom: 20 }}><span>{lost}</span>{may && <Go type="button" className="btn fill small" busy={busy === "save"} onClick={save}>Try again</Go>}</div>}</div>
    <Week s={s} hot={hot} pick={(d) => { setHot(d); focus(may ? `[name="on${d}"]` : `#day${d}`); }} hours={Boolean(limits?.businessHours)} noPlan={!limits} />
    <div className="stack"><fieldset className="all" disabled={!may} aria-label="Business settings"><div className="stack">
      <div className="cols even">
        <div className="stack"><section className="box"><div className="bh" style={{ margin: "0 0 6px" }}><h2>Open hours</h2><button type="button" onClick={copy}>Copy Monday to Friday</button></div>
            {DAYS.map(([d, name]) => { const h = s.hours[d]; return <div key={d} id={`day${d}`} tabIndex={-1} className={`day ${d === hot ? "hot" : ""}`}><label className="sw"><span>{name}</span><input type="checkbox" role="switch" name={`on${d}`} aria-label={`${name} open`} checked={Boolean(h)} onChange={(e) => day(d, e.target.checked ? saved.settings.hours[d] ?? s.hours[1] ?? { open: "09:00", close: "17:00" } : null)} /></label>
              {h ? <><Time label={`${name} opens`} name={`open${d}`} value={h.open} set={(open) => day(d, { ...h, open })} /><p>to</p><Time label={`${name} closes`} name={`close${d}`} value={h.close} bad={!ok(h)} set={(close) => day(d, { ...h, close })} />{!ok(h) ? <p className="bad2" role="alert">Opening and closing need to be different times.</p> : late(h) && <p className="next">Closes the next morning.</p>}</> : <p className="shut">Closed</p>}</div>; })}</section>
          <section className="box"><h2>Automatic texts</h2><div style={{ marginTop: 6 }}><Switch label="Text people you miss" help="One text after a missed call." on={s.textBack.on} disabled={!may || (!limits?.textBack && !s.textBack.on)} set={(on) => { lose("tb"); set({ textBack: { ...s.textBack, on } }); }} /></div>
            {!limits?.textBack && <p className="note tight">{limits ? "Your plan does not include this, so no text is sent." : "This needs a plan that includes missed-call texts."} {upgrade}</p>}
            {s.textBack.on && <Field label={<span className="hid">Missed-call text</span>} error={bad.tb}><textarea name="tb" maxLength={300} style={{ minHeight: 84 }} value={s.textBack.body} aria-invalid={Boolean(bad.tb)} onChange={(e) => { lose("tb"); set({ textBack: { ...s.textBack, body: e.target.value } }); }} /></Field>}
            <div style={{ borderTop: "1px solid var(--rule)", marginTop: 20, paddingTop: 16 }}><p style={{ fontWeight: 600 }}>Reply to incoming texts</p><p style={{ color: "var(--ink-2)", marginBottom: 10, fontSize: 16 }}>{{ off: "Nobody gets an automatic reply.", after_hours: "Sent when someone texts while you are closed.", always: "Sent to everyone who texts, day or night." }[s.autoReply.when]}</p>
              <div className="seg" role="group" aria-label="Reply to incoming texts">{([["off", "Off"], ["after_hours", "After hours"], ["always", "Always"]] as const).map(([v, w]) => <button key={v} type="button" aria-pressed={s.autoReply.when === v} onClick={() => { lose("ar"); set({ autoReply: { ...s.autoReply, when: v } }); }}>{w}</button>)}</div>
              {s.autoReply.when !== "off" && <div style={{ marginTop: 12 }}><Field label={<span className="hid">Automatic reply</span>} error={bad.ar}><textarea name="ar" maxLength={300} style={{ minHeight: 84 }} value={s.autoReply.body} aria-invalid={Boolean(bad.ar)} onChange={(e) => { lose("ar"); set({ autoReply: { ...s.autoReply, body: e.target.value } }); }} /></Field></div>}</div>
            <p className="note" style={{ fontSize: 16 }}>One person gets each text at most once every 12 hours.{me.business.texting !== "approved" && " Texts may not deliver until the phone carriers approve your business."}</p></section></div>
        <div className="stack">
          <section className="box"><h2>Business</h2><div className="fg"><Field label="Business name" error={bad.name}><input name="name" maxLength={80} autoComplete="organization" value={now.name} aria-invalid={Boolean(bad.name)} onChange={(e) => { lose("name"); setDraft({ ...now, name: e.target.value }); }} /></Field>
            <Field label="Time zone"><select name="timezone" value={s.timezone} onChange={(e) => set({ timezone: e.target.value })}>{zone.map(([z, w]) => <option key={z} value={z}>{w}</option>)}</select></Field></div></section>
          <section className="box"><h2>Voicemail greeting</h2><div className="fg"><Field label="What callers hear before the tone" help="We read it aloud. A number can have its own greeting under Phone Numbers."><textarea name="greeting" maxLength={500} placeholder={`You’ve reached ${now.name}. Leave a message after the tone.`} value={s.greeting} onChange={(e) => set({ greeting: e.target.value })} /></Field></div></section>
          <section className="box" id="recording" style={{ scrollMarginTop: 20 }}><h2>Call recording</h2><div style={{ marginTop: 6 }}><Switch label="Record calls your receptionist answers" help={s.recordCalls ? "On. Play them back under Calls." : "Off. These calls are not recorded."} on={s.recordCalls} disabled={!may} set={(recordCalls) => set({ recordCalls })} /></div>
            <div className="quote" style={{ marginTop: 12 }}><small>{s.recordCalls ? "Callers hear this first" : "When it is on, callers hear this first"}</small>“This call may be recorded.”</div>
            <p className="note" style={{ fontSize: 16 }}>Many states require that everyone on a call knows it is recorded, so the notice plays whenever recording is on. Calls that people on your team answer are not recorded. Voicemails are always saved.{!limits?.ai && <> The receptionist is on the AI Receptionist plan. {upgrade}</>}</p><Link className="btn quiet small" href={to("dashboard/calls")} style={{ margin: "8px 0 0 -14px" }}>See your calls</Link></section></div>
      </div>
      <section className="box" id="alerts" style={{ scrollMarginTop: 20 }}><div className="bh" style={{ margin: "0 0 6px" }}><h2>Who gets alerts</h2>{s.alerts.length < 20 && <button type="button" onClick={() => setAdding(true)}>Add someone</button>}</div>
        {(byMail && !me.connected.email || byText && !me.connected.phone) && <p className="note tight" style={{ marginBottom: 10 }}>{byMail && !me.connected.email && byText && !me.connected.phone ? "Alerts start once email and phone service are connected." : byMail && !me.connected.email ? "Alerts by email start once email is connected." : "Alerts by text start once phone service is connected."}</p>}
        <table className="tbl fold al"><thead><tr><th>Person</th>{EVENTS.map(([k, w]) => <th key={k}>{w}</th>)}<th><span className="hid">Remove</span></th></tr></thead><tbody>
          {s.alerts.map((p, i) => <tr key={p.to}><td><span><b style={{ fontWeight: 600 }}>{p.name}</b><small>{p.to.includes("@") ? p.to : pretty(p.to)}</small></span></td>{EVENTS.map(([k, w]) => <td key={k} data-l={w}><label><input type="checkbox" aria-label={`${p.name}, ${w.toLowerCase()}`} checked={p.on[k]} onChange={(e) => set({ alerts: s.alerts.map((a, j) => (j === i ? { ...a, on: { ...a.on, [k]: e.target.checked } } : a)) })} /></label></td>)}<td className="r"><button type="button" className="btn quiet small" aria-label={`Remove ${p.name}`} onClick={() => drop(i)}>Remove</button></td></tr>)}
          {!s.alerts.length && <tr><td colSpan={6}>Nobody gets alerts. Add someone so calls and requests are not missed.</td></tr>}</tbody></table></section>
      {n > 0 && <div className="savebar"><b>{n} change{n === 1 ? "" : "s"} not saved</b><button type="button" className="btn line small" disabled={busy === "save"} onClick={undo}>Undo changes</button><Go type="button" className="btn teal small" busy={busy === "save"} onClick={save}>Save changes</Go></div>}
    </div></fieldset><Mine /></div>
    {adding && <AddAlert taken={s.alerts} onClose={() => setAdding(false)} add={(a) => set({ alerts: [...s.alerts, a] })} />}{guard}</div>;
}

function Time({ label, name, value, bad, set }: { label: string; name: string; value: string; bad?: boolean; set: (v: string) => void }) {
  return <select className="in-f" name={name} aria-label={label} aria-invalid={bad || undefined} style={bad ? { borderColor: "var(--coral-ink)" } : undefined} value={value} onChange={(e) => set(e.target.value)}>{(SLOTS.includes(value) ? SLOTS : [...SLOTS, value].sort()).map((t) => <option key={t} value={t}>{hour(t)}</option>)}</select>;
}

// ----- the week as one line ------------------------------------------------------

function Week({ s, hot, pick, hours, noPlan }: { s: TenantSettings; hot: D | null; pick: (d: D) => void; hours: boolean; noPlan: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  // Open stretches in minutes from Monday midnight. A late close runs on into the next day, and Sunday’s into Monday.
  const open = useMemo(() => DAYS.flatMap(([d], i) => { const h = s.hours[d]; if (!h || !ok(h)) return []; const a = i * 1440 + mins(h.open), b = a + long(h); return b > 10080 ? [[a, 10080], [0, b - 10080]] : [[a, b]]; }), [s.hours]);
  const wrong = DAYS.map(([d]) => !ok(s.hours[d])), at = now ? localTime(now, s.timezone) : null, u = at ? ((at.day + 6) % 7) / 7 + at.minute / 10080 : -1;
  const { ref } = useTrace({ lw: 3.4, k: 0.2,
    at: (x) => { if (wrong[Math.min(6, Math.floor(x * 7))]) return { a: 0, c: CORAL }; const m = x * 10080, o = open.find(([a, b]) => m >= a && m <= b); return { a: o ? ends((m - o[0]) / (o[1] - o[0])) : 0, c: o ? TEAL : INK }; },
    over: (g, w, h) => { if (u < 0) return; const x = u * w; g.fillStyle = CORAL; g.beginPath(); g.arc(x, h / 2, w < 600 ? 6 : 8, 0, 7); g.fill(); g.fillStyle = INK; g.fillRect(x - 1, 24, 2, h / 2 - 34); g.font = '600 16px "Host Grotesk"'; g.textAlign = x < 30 ? "left" : x > w - 30 ? "right" : "center"; g.fillText("Now", x, 17); } });
  const total = open.reduce((a, [x, y]) => a + y - x, 0) / 60;
  let line = "Closed all week.";
  if (at && total) {
    const m = ((at.day + 6) % 7) * 1440 + at.minute;
    if (isOpen(s.hours, s.timezone, now!)) { const o = open.find(([a, b]) => m >= a && m < b), end = o ? o[1] % 1440 : 0; line = total >= 168 ? "Open all week." : `Open now until ${o && end ? hour(`${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`) : "midnight"}.`; }
    else for (let i = 0; i < 8; i++) { const j = (((at.day + 6) % 7) + i) % 7, h = s.hours[DAYS[j][0]]; if (!h || !ok(h) || (i === 0 && at.minute >= mins(h.open))) continue; line = `Closed now. Opens ${i === 0 ? "today" : i === 1 ? "tomorrow" : DAYS[j][1]} at ${hour(h.open)}.`; break; }
  }
  return <section className="week" id="hours" aria-label="Your week"><h2>{now ? line : "Your week"}</h2><p>Open {Number(total.toFixed(1))} hours a week. {hours || noPlan ? <>Choose who answers when you’re closed under <Link href={to("dashboard/numbers")}>Phone Numbers</Link>.</> : <>On your plan calls are handled the same way day and night. <Link href={to("dashboard/billing#plans")}>See plans with business hours</Link></>}</p>
    <div className="wl" data-standout="week-line" data-component="tracing-beam"><span className="ln"><canvas ref={ref} aria-hidden="true" /></span><div role="group" aria-label="Go to a day">{DAYS.map(([d, name]) => { const h = s.hours[d]; return <button key={d} type="button" aria-current={d === hot || undefined} aria-label={`${name}, ${h ? `${hour(h.open)} to ${hour(h.close)}` : "closed"}`} onClick={() => pick(d)}><b>{name.slice(0, 3)}</b><span>{!h ? "Closed" : !ok(h) ? "Check times" : `${hour(h.open).replace(/ [AP]M/, "")} to ${hour(h.close)}`}</span></button>; })}</div></div></section>;
}

// ----- the phone that rings for you ----------------------------------------------

function Mine() {
  const { me, reloadMe } = useDash(), { busy, run } = useDo(), { toast } = useSay();
  const was = me.ringPhone ? pretty(me.ringPhone) : "", [v, setV] = useState<string | null>(null), [bad, setBad] = useState(""), now = v ?? was;
  const put = async (ringPhone: string) => { await ask("me", "PATCH", { ringPhone }); await reloadMe(); setV(null); };
  const save = (e: FormEvent) => {
    e.preventDefault(); const typed = now.trim(), e164 = typed ? toE164(typed) : "";
    if (typed && !safeToDial(e164)) return setBad("Type a 10 digit phone number.");
    const old = me.ringPhone;
    void run(async () => { await put(e164 ?? ""); toast(e164 ? "Saved. We ring this phone when you make a call." : "Your phone number is removed.", () => void run(() => put(old))); }, "save", (x) => { if (x.status === 400 || x.status === 409) { setBad(x.message); return true; } });
  };
  return <section className="box mine" id="my-phone" style={{ scrollMarginTop: 20 }}><h2>Your phone</h2><form className="fg" noValidate onSubmit={save}><Field label="The phone we ring when you make a call" help="Press Call on this website and this phone rings first. Then we connect the other person, who sees your business number. Each person on the account sets their own." error={bad}><input name="ringPhone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(937) 555-0100" value={now} aria-invalid={Boolean(bad)} onChange={(e) => { setBad(""); setV(e.target.value); }} /></Field>
    <div className="acts"><Go busy={Boolean(busy)} disabled={now.trim() === was}>Save my phone</Go></div></form></section>;
}

function AddAlert({ taken, onClose, add }: { taken: Alert[]; onClose: () => void; add: (a: Alert) => void }) {
  const [name, setName] = useState(""), [dest, setDest] = useState(""), [bad, setBad] = useState<{ name?: string; dest?: string }>({}), form = useRef<HTMLFormElement>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault(); const v = dest.trim(), phone = toE164(v), where = /^\S+@\S+\.\S+$/.test(v) ? v.toLowerCase() : safeToDial(phone) ? phone! : "";
    const w = { name: name.trim() ? "" : "Type a name.", dest: !where ? "Type an email address or a 10 digit number." : taken.some((a) => a.to === where) ? "They are already on the list." : "" };
    if (w.name || w.dest) { setBad(w); requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()); return; }
    add({ name: name.trim(), to: where, on: { missed: true, voicemail: true, ai: false, appointment: true } }); onClose();
  };
  return <Sheet title="Add someone to alerts" onClose={onClose}><form className="fg" ref={form} noValidate onSubmit={submit}><Field label="Name" error={bad.name}><input name="who" maxLength={60} autoComplete="off" value={name} aria-invalid={Boolean(bad.name)} onChange={(e) => { setName(e.target.value); setBad({ ...bad, name: "" }); }} /></Field>
    <Field label="Email or mobile number" help="Alerts go here." error={bad.dest}><input name="where" maxLength={120} autoComplete="off" value={dest} aria-invalid={Boolean(bad.dest)} onChange={(e) => { setDest(e.target.value); setBad({ ...bad, dest: "" }); }} /></Field><p className="note" style={{ margin: 0, fontSize: 16 }}>Save your changes after adding them.</p><div className="acts"><Go>Add to alerts</Go></div></form></Sheet>;
}
