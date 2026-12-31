"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import { safeToDial, toE164 } from "@/lib/business-phone/phone";
import { useApi, type ApiError, asError } from "./api";
import { FromSelect } from "./CallText";
import { useDash, type Contact } from "./Dash";
import { ask, callKind, callWords, Seek, theirs, useParam, useStill, useWide, type CallPage, type CallRow } from "./DeskParts";
import { asked, clock, day, hour, length, many, pretty, textCount, when } from "./format";
import { Mini, type Kind } from "./icons";
import { CORAL, ends, fit, INK, osc, syll, TEAL } from "./line";
import { Empty, Field, Go, Loaded, Sheet, St, Tabs, Trouble, useDo, useSay } from "./ui";
import "./css/contacts.css";

type Status = "new" | "confirmed" | "done";
interface Request { id: string; kind: "lead" | "message" | "appointment"; from: string; data: Record<string, string>; status: Status; at: string }
interface Detail { contact: Contact; calls: { id: string; direction: CallRow["direction"]; status: string; at: string; secs: number; summary: string }[]; texts: { id: string; direction: CallRow["direction"]; kind?: string; body: string; at: string }[]; requests: (Omit<Request, "from" | "at"> & { created_at: string })[] }
interface Texted { with: string; last: { direction: string; body: string; at: string; media: unknown[] | null } }
/** One thing that happened with a person, whichever list it came from. */
interface Item { key: string; at: string; kind: Kind | "request"; title: string; note: string; text?: "me" | "them"; secs?: number; call?: string; request?: Request }

const first = (name: string) => name.split(" ")[0];
const timeOf = (r: Request) => [r.data.date && asked(r.data.date).split(",")[0], r.data.time && hour(r.data.time)].filter(Boolean).join(" at ");
const saying = (r: Request) => (r.kind === "appointment" ? `${r.status === "confirmed" ? "Confirmed for" : "Asked for"} ${timeOf(r) || "a visit"}` : r.kind === "message" ? `Left a message: ${r.data.message ?? ""}` : r.data.reason || "Left their details");

/** Calls from the last seven days, a page at a time until the week is covered. */
function useWeek() {
  const [state, put] = useState<{ calls: CallRow[]; whole: boolean; error: ApiError | null } | null>(null);
  const load = useCallback(async (signal?: { off: boolean }) => {
    const out: CallRow[] = []; let more = true, before = "";
    try {
      for (let i = 0; more && i < 10; i++) {
        const p = await ask<CallPage>(`me/calls${before ? `?before=${encodeURIComponent(before)}` : ""}`);
        out.push(...p.calls); more = p.more; before = p.calls.at(-1)?.at ?? "";
        if (!before || Date.parse(before) < Date.now() - 7 * 864e5) break;
      }
      if (!signal?.off) put({ calls: out, whole: !more, error: null });
    } catch (e) { if (!signal?.off) put({ calls: out, whole: false, error: asError(e) }); }
  }, []);
  useEffect(() => { const s = { off: false }; void load(s); const t = setInterval(() => { if (!document.hidden) void load(s); }, 60_000); return () => { s.off = true; clearInterval(t); }; }, [load]);
  return { ...state, load };
}

type Show = "all" | "week" | "text" | "want" | "left" | "stop";

export function ContactsPage() {
  const { me, contacts, tz } = useDash(), wide = useWide(), [id, setId] = useParam("id"), [linkQ, setLinkQ] = useParam("q"), pushed = useRef(false);
  const [q, setQ] = useState(linkQ), [show, setShow] = useState<Show>("all"), [edit, setEdit] = useState<Contact | "new" | null>(null), [confirm, setConfirm] = useState<Request | null>(null);
  const week = useWeek(), threads = useApi<{ threads: Texted[] }>("me/messages", 60), requests = useApi<{ requests: Request[] }>("me/requests", 30);
  const base = contacts.data?.contacts ?? [], words = q.trim().toLowerCase(), num = q.replace(/\D/g, "").replace(/^1(?=\d{4})/, "");
  // The list holds the 500 most recent people. Past that, the server searches the rest.
  const far = useApi<{ contacts: Contact[] }>(base.length >= 500 && words ? `me/contacts?q=${encodeURIComponent(num.length > 2 && /^[\d\s()+.-]+$/.test(q) ? num : q.trim())}` : null);
  const halt = useApi<{ contacts: Contact[] }>(base.length >= 500 && show === "stop" ? "me/contacts?show=stopped" : null);
  useEffect(() => { const t = setTimeout(() => { if (new URLSearchParams(location.search).get("q") !== (q.trim() || null)) setLinkQ(q.trim(), true); }, 300); return () => clearTimeout(t); }, [q, setLinkQ]);

  const latest = useMemo(() => {
    const out = new Map<string, { at: string; kind: Kind; words: string }>(), calls = week.calls ?? [], floor = week.whole ? 0 : Date.parse(calls.at(-1)?.at ?? "") || Date.now();
    for (const c of calls) if (!out.has(theirs(c))) out.set(theirs(c), { at: c.at, kind: callKind(c), words: c.summary || `${callWords(c)}${c.secs ? `, ${length(c.secs)}` : ""}` });
    // An older text is left out when a newer call may exist that is not loaded.
    for (const t of threads.data?.threads ?? []) { const had = out.get(t.with), at = Date.parse(t.last.at); if (had ? at > Date.parse(had.at) : at >= floor) out.set(t.with, { at: t.last.at, kind: "text", words: t.last.body || "Sent a picture" }); }
    return out;
  }, [week.calls, week.whole, threads.data]);
  const called = useMemo(() => new Set((week.calls ?? []).filter((c) => Date.parse(c.at) > Date.now() - 7 * 864e5).map(theirs)), [week.calls]);
  const texted = useMemo(() => new Set(threads.data?.threads.map((t) => t.with)), [threads.data]);
  const waiting = (requests.data?.requests ?? []).filter((r) => r.status !== "done"), wants = waiting.filter((r) => r.kind === "appointment"), left = waiting.filter((r) => r.kind !== "appointment");
  const askOf = (c: Contact) => wants.find((r) => r.from === c.e164) ?? left.find((r) => r.from === c.e164);
  const TABS: [Show, string, (c: Contact) => boolean][] = [["all", "All", () => true], ["week", "Called this week", (c) => called.has(c.e164)], ["text", "Texted", (c) => texted.has(c.e164)],
    ["want", "Wants an appointment", (c) => wants.some((r) => r.from === c.e164)], ["left", "Left a message", (c) => left.some((r) => r.from === c.e164)], ["stop", "Replied STOP", (c) => c.opted_out]];
  const everyone = useMemo(() => { const seen = new Map<string, Contact>(); for (const c of [...base, ...(far.data?.contacts ?? []), ...(halt.data?.contacts ?? [])]) if (!seen.has(c.id)) seen.set(c.id, c); const at = (c: Contact) => Date.parse(latest.get(c.e164)?.at ?? c.updated_at); return [...seen.values()].sort((a, b) => at(b) - at(a)); }, [base, far.data, halt.data, latest]);
  const hit = (c: Contact) => !words || `${c.name} ${pretty(c.e164)} ${c.email} ${c.notes}`.toLowerCase().includes(words) || (num.length > 2 && c.e164.includes(num));
  const list = everyone.filter((c) => TABS.find((t) => t[0] === show)![2](c) && hit(c));
  const [stamp, setStamp] = useState(0), [auto, setAuto] = useState(""), top = list[0]?.id ?? "";
  useEffect(() => { if (wide && !auto && top) setAuto(top); }, [wide, auto, top]);
  const open = id || (wide ? auto : ""), refresh = () => { void contacts.reload(); void requests.reload(); setStamp((n) => n + 1); };
  const go = (next: string) => { pushed.current = !id; setId(next, Boolean(id)); if (!wide) scrollTo(0, 0); };
  const back = () => { if (pushed.current) { pushed.current = false; history.back(); } else setId("", true); };
  const goTo = (e164: string) => { const c = everyone.find((x) => x.e164 === e164); if (c) go(c.id); };
  const named = base.filter((c) => c.name).length, one = me.business.name;
  return <div className="pg-contacts">
    <div className="dbar"><h1>Contacts<small>{contacts.data && base.length ? `${named} saved, ${many(base.length - named, "caller")} without a name` : "People who call or text you"}</small></h1>{base.length > 0 && <Seek label="Find a contact" placeholder="Name, number or note" value={q} set={setQ} />}<button type="button" className="btn teal small" onClick={() => setEdit("new")}>Add a contact</button></div>
    <Requests from={requests} wants={wants} people={everyone} go={goTo} confirm={setConfirm} />
    <Loaded from={contacts} rows={3}>{() => !base.length ? <div className="box" style={{ padding: "10px 30px 20px" }}><Empty actions={<><button type="button" className="btn teal" onClick={() => setEdit("new")}>Add a contact</button><Link className="btn line" href={to("dashboard/numbers")}>See your numbers</Link></>}><h2 className="big">Nobody has called yet</h2><p style={{ maxWidth: "32em", fontSize: 18, letterSpacing: 0 }}>Everyone who calls or texts your numbers is added here, with their history. You can also add people yourself.</p></Empty></div>
      : <><div className="tools"><Tabs label="Show" now={show} pick={setShow} list={TABS.filter(([k]) => k !== "left" || left.length || show === "left").map(([k, n, f]) => [k, <>{n}<span className="num" style={{ fontWeight: 400 }}>{everyone.filter(f).length}</span></>])} /></div>
        {(week.error || threads.error) && <div style={{ marginBottom: 16 }}><Trouble error={(week.error ?? threads.error)!} retry={() => { void week.load(); void threads.reload(); }} /></div>}
        <div className={`bookc ${id ? "open" : ""}`}><section className="box left" aria-label="Everyone"><ul className="cl">{list.slice(0, 200).map((c) => { const l = latest.get(c.e164), r = askOf(c); return <li key={c.id}><button type="button" data-id={c.id} aria-current={c.id === open || undefined} onClick={() => go(c.id)}><Mini kind={l?.kind ?? "call"} /><span style={{ minWidth: 0 }}><b className="num">{c.name || pretty(c.e164)}</b><span className={r ? "want" : ""}>{c.opted_out ? "Replied STOP" : r ? saying(r) : l?.words || (c.name ? pretty(c.e164) : c.notes || "New caller")}</span></span><time dateTime={l?.at}>{l && when(l.at, tz)}</time></button></li>; })}
            {!list.length && <li className="empty"><span>{words ? `Nobody matches “${q.trim()}”.` : show === "stop" ? "Nobody has replied STOP." : "Nobody here right now."}</span><button type="button" className="btn line small" onClick={() => { setQ(""); setShow("all"); }}>Show everyone</button></li>}
            {list.length > 200 && <li className="note" style={{ padding: "14px 0" }}>Showing 200 of {list.length}. Search to find someone else.</li>}</ul></section>
          <section className="box one" aria-label="Contact" data-standout="history-line" data-component="timeline">{open ? <One key={open} id={open} stamp={stamp} back={back} edit={setEdit} confirm={setConfirm} changed={refresh} seen={week.calls ?? []} /> : <Empty>Choose someone from the list.</Empty>}</section></div></>}</Loaded>
    {edit && <EditSheet who={edit === "new" ? null : edit} onClose={() => setEdit(null)} saved={(c) => { refresh(); setShow("all"); setQ(""); go(c.id); }} openOne={goTo} gone={() => { setAuto(""); setId("", true); refresh(); }} />}
    {confirm && <ConfirmSheet r={confirm} shop={one} name={everyone.find((c) => c.e164 === confirm.from)?.name || confirm.data.name || ""} onClose={() => setConfirm(null)} done={() => { refresh(); void threads.reload(); }} />}
  </div>;
}

/** Marks a request, with a real way back. */
function useMark(changed: () => void) {
  const { busy, run } = useDo(), { toast } = useSay();
  const put = (r: Pick<Request, "id">, status: Status) => ask("me/requests", "PATCH", { id: r.id, status });
  return { busy, done: (r: Pick<Request, "id" | "status">) => void run(async () => { await put(r, "done"); changed(); toast("Marked done.", () => void run(async () => { await put(r, r.status); changed(); })); }, r.id) };
}

function Requests({ from, wants, people, go, confirm }: { from: { data: unknown; error: ApiError | null; reload: () => Promise<void> }; wants: Request[]; people: Contact[]; go: (e164: string) => void; confirm: (r: Request) => void }) {
  const mark = useMark(() => void from.reload());
  if (!from.data) return from.error ? <div style={{ marginBottom: 22 }} id="requests"><Trouble error={from.error} retry={() => void from.reload()} /></div> : null;
  return <section className="reqs" id="requests" aria-label="Appointment requests"><h2>{wants.length ? "Appointment requests" : "No appointment requests waiting"}</h2>
    {wants.length ? <ul>{wants.map((r) => { const p = people.find((c) => c.e164 === r.from), name = p?.name || r.data.name || pretty(r.from) || "Hidden number"; return <li key={r.id}><p className="w num">{r.data.time ? hour(r.data.time) : "Any time"}<small>{asked(r.data.date)}</small></p>
      <div>{p ? <button type="button" className="who2" onClick={() => go(r.from)}>{name}</button> : <b>{name}</b>}<p>{r.data.reason || "No reason given"}</p>{r.data.address && <p>{r.data.address}</p>}{r.status === "confirmed" && <St>Confirmed</St>}</div>
      <div className="acts">{r.status === "new" && r.from && !p?.opted_out && <button type="button" className="btn fill small" onClick={() => confirm(r)}>Confirm by text</button>}<Go type="button" className="btn line small" busy={mark.busy === r.id} onClick={() => mark.done(r)}>Mark done</Go></div></li>; })}</ul> : <p style={{ marginTop: 4 }}>When your receptionist takes one, it waits here until you confirm it.</p>}</section>;
}

function One({ id, stamp, back, edit, confirm, changed, seen }: { id: string; stamp: number; back: () => void; edit: (c: Contact) => void; confirm: (r: Request) => void; changed: () => void; seen: CallRow[] }) {
  const { call, text } = useDash(), one = useApi<Detail>(`me/contacts?id=${encodeURIComponent(id)}`, 30), e164 = one.data?.contact.e164;
  // This list says who took each call, which the contact's own list does not.
  const took = useApi<CallPage>(e164 ? `me/calls?q=${e164.slice(2)}` : null), mark = useMark(() => { void one.reload(); changed(); });
  const again = one.reload; useEffect(() => { if (stamp) void again(); }, [stamp, again]);
  const { tz } = useDash(), wide = useWide(), [hot, setHot] = useState(""), [all, setAll] = useState(false);
  const items = useMemo<Item[]>(() => {
    const d = one.data; if (!d) return [];
    const full = new Map([...seen, ...(took.data?.calls ?? [])].map((c) => [c.id, c]));
    return [
      ...d.calls.map((c): Item => { const f = full.get(c.id) ?? { ...c, handledBy: "" as const, voicemail: c.status === "voicemail" }; return { key: c.id, at: c.at, kind: callKind(f), title: `${callWords(f)}${c.secs ? `, ${length(c.secs)}` : ""}`, note: c.summary, secs: c.secs, call: c.id }; }),
      ...d.texts.map((t): Item => ({ key: t.id, at: t.at, kind: "text", title: t.direction !== "outgoing" ? "They texted" : t.kind && t.kind !== "person" ? "Automatic text" : "You texted", note: t.body || "Sent a picture", text: t.direction === "outgoing" ? "me" : "them" })),
      ...d.requests.map((r): Item => { const x: Request = { ...r, from: d.contact.e164, at: r.created_at }; return { key: r.id, at: r.created_at, kind: "request", title: r.kind === "appointment" ? "Appointment request" : r.kind === "message" ? "Message for you" : "Left their details", note: r.kind === "appointment" ? [asked(r.data.date, r.data.time), r.data.reason, r.data.address].filter(Boolean).join(". ") : [r.data.message, r.data.reason, r.data.details, r.data.address, r.data.for_whom && `For ${r.data.for_whom}`].filter(Boolean).join(". "), request: x }; }),
    ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [one.data, took.data, seen]);
  return <><button type="button" className="btn quiet small back" style={{ margin: "-6px 0 6px -14px" }} onClick={back}>Back to contacts</button>
    {one.error?.status === 404 ? <Empty actions={<button type="button" className="btn line small" onClick={back}>See everyone</button>}><p>This contact is no longer here.</p></Empty> : <Loaded from={one} rows={2}>{({ contact: c }) => {
      const who = c.name ? first(c.name) : "back", strip = items.filter((i) => i.kind !== "request").slice(0, wide ? 6 : 4), shown = all ? items : items.slice(0, 8), on = hot || strip[0]?.key || "";
      return <><div className="rec-top"><div><h2>{c.name || "New caller"}</h2><p className="no num">{pretty(c.e164)}</p><p>{c.email || (c.name ? "No email saved" : "Not saved yet")}</p></div><button type="button" className="btn line small" onClick={() => edit(c)}>{c.name ? "Edit" : "Add a name"}</button></div>
        <div className="acts"><button type="button" className="btn teal small" onClick={() => call(c.e164)}>Call {who}</button>{!c.opted_out && <button type="button" className="btn line small" onClick={() => text(c.e164, undefined, () => { void one.reload(); changed(); })}>Text {who}</button>}</div>
        {c.opted_out && <p className="tell bad" style={{ marginTop: 16 }}><span>{c.name ? first(c.name) : "This caller"} texted STOP. You can call, but texts are off until they text START.</span></p>}
        {c.notes && <div className="notes"><b style={{ fontWeight: 600 }}>Notes</b><p style={{ whiteSpace: "pre-wrap" }}>{c.notes}</p></div>}
        {items.length ? <>{strip.length > 0 && <History items={[...strip].reverse()} on={on} pick={(k) => { setHot(k); if (items.findIndex((i) => i.key === k) > 7) setAll(true); }} tz={tz} />}
          <ul className="tl">{shown.map((i) => <li key={i.key} className={i.kind === "ai" ? "riley" : i.kind} aria-current={i.key === on || undefined}><p>{i.call ? <Link href={to(`dashboard/calls?call=${i.call}`)}>{i.title}</Link> : <span>{i.title}</span>}<time dateTime={i.at}>{day(i.at, tz)}, {clock(i.at, tz)}</time></p>{i.text ? <span className={`bub ${i.text}`}>{i.note}</span> : i.note && <small>{i.note}</small>}
            {i.request && (i.request.status === "done" ? <small>Done</small> : <div className="acts">{i.request.kind === "appointment" && i.request.status === "new" && !c.opted_out && <button type="button" className="btn fill small" onClick={() => confirm(i.request!)}>Confirm by text</button>}{i.request.status === "confirmed" && <St>Confirmed</St>}<Go type="button" className="btn line small" busy={mark.busy === i.request.id} onClick={() => mark.done(i.request!)}>Mark done</Go></div>)}</li>)}</ul>
          {items.length > 8 && !all && <button type="button" className="btn line small" style={{ marginTop: 10 }} onClick={() => setAll(true)}>Show all {items.length}</button>}
          <div className="wk"><Link className="btn quiet small" href={to("dashboard/calls")} style={{ marginLeft: -14 }}>All calls</Link><Link className="btn quiet small" href={to(`dashboard/messages?with=${encodeURIComponent(c.e164)}`)}>Open messages</Link></div></>
          : <Empty>No calls or texts with {c.name ? first(c.name) : "this caller"} yet.</Empty>}</>;
    }}</Loaded>}</>;
}

/** The latest calls and texts, oldest first, as one voice. */
function History({ items, on, pick, tz }: { items: Item[]; on: string; pick: (key: string) => void; tz: string }) {
  const cv = useStill((el) => {
    const w = el.clientWidth, h = el.clientHeight, g = fit(el, w, h, 2); if (!g) return;
    const n = items.length, mid = h * 0.42; let col = ""; g.lineWidth = 3.2;
    for (let x = 0; x <= w; x += 1.5) {
      const u = (x / w) * n, i = Math.min(n - 1, Math.floor(u)), e = items[i], half = e.text ? 0.13 : Math.min(0.42, 0.2 + (e.secs || 20) / 700) * (n === 1 ? 0.7 : 1), v = (u - i - (0.5 - half)) / (2 * half), live = v > 0 && v < 1;
      const y = mid + (live ? h * (e.text ? 0.1 : e.kind === "miss" ? 0.14 : 0.32) * ends(v) * (e.text ? 1 : syll(x * 1.9 + n * 40)) * osc(x, n, e.text ? 0.5 : 0.24) : 0), c = !live ? INK : e.kind === "ai" ? TEAL : e.text === "me" || e.title.startsWith("You") ? "#6d7550" : CORAL;
      if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
    }
    g.stroke();
  });
  return <div className="hl"><canvas ref={cv} aria-hidden="true" /><div role="group" aria-label="Latest calls and texts, oldest first">{items.map((h, i) => { const label = i && day(items[i - 1].at, tz) === day(h.at, tz) ? clock(h.at, tz) : day(h.at, tz).replace(/^(\w{3})\w+ (\d+)/, "$1 $2"); return <button key={h.key} type="button" aria-pressed={h.key === on} aria-label={`${day(h.at, tz)}, ${clock(h.at, tz)}, ${h.title}`} onClick={() => pick(h.key)}>{label}</button>; })}</div></div>;
}

function EditSheet({ who, onClose, saved, openOne, gone }: { who: Contact | null; onClose: () => void; saved: (c: Contact) => void; openOne: (e164: string) => void; gone: () => void }) {
  const { contacts } = useDash(), { busy, run } = useDo(), { toast } = useSay();
  const [v, setV] = useState({ name: who?.name ?? "", number: "", email: who?.email ?? "", notes: who?.notes ?? "" }), [bad, setBad] = useState<Partial<Record<"name" | "number" | "email" | "all", string>>>({}), [sure, setSure] = useState(false), form = useRef<HTMLFormElement>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => { setV({ ...v, [k]: e.target.value }); setBad({ ...bad, [k]: "", all: "" }); };
  const e164 = who?.e164 ?? toE164(v.number), twin = !who && e164 ? contacts.data?.contacts.find((c) => c.e164 === e164) : undefined;
  const wrong = (w: typeof bad) => { setBad(w); requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const w = { name: v.name.trim() ? "" : "Type a name.", number: who ? "" : !safeToDial(e164) ? "Type a 10 digit phone number." : twin ? `${twin.name || pretty(twin.e164)} already has this number.` : "", email: !v.email.trim() || /^\S+@\S+\.\S+$/.test(v.email.trim()) ? "" : "That email is missing something. Check it." };
    if (w.name || w.number || w.email) return wrong(w);
    void run(async () => { const { contact } = await ask<{ contact: Contact }>("me/contacts", who ? "PATCH" : "POST", who ? { id: who.id, name: v.name, email: v.email, notes: v.notes } : { number: e164, name: v.name, email: v.email, notes: v.notes }); toast(who ? "Contact saved." : `${contact.name} added.`); saved(contact); onClose(); }, "save",
      (x) => { if (x.status === 400) { setBad({ [/email/i.test(x.message) ? "email" : "number"]: x.message }); return true; } if (x.status === 409) { setBad({ number: x.message }); void contacts.reload(); return true; } });
  };
  const remove = () => void run(async () => {
    await ask("me/contacts", "DELETE", { id: who!.id }); onClose(); gone();
    toast(`${who!.name || pretty(who!.e164)} removed. Their calls and texts stay.`, () => void run(async () => { const { contact } = await ask<{ contact: Contact }>("me/contacts", "POST", { number: who!.e164, name: who!.name, email: who!.email, notes: who!.notes }); saved(contact); }));
  }, "remove", (x) => { if (x.status === 409 || x.status === 403) { setSure(false); setBad({ all: x.message }); return true; } });
  return <Sheet title={!who ? "Add a contact" : who.name ? "Edit contact" : "Save this caller"} onClose={onClose}><form className="fg" ref={form} noValidate onSubmit={submit}>
    <Field label="Name" error={bad.name}><input name="name" autoComplete="off" maxLength={80} value={v.name} aria-invalid={Boolean(bad.name)} onChange={set("name")} /></Field>
    {who ? <p className="num"><b style={{ fontWeight: 600 }}>Phone number</b><br />{pretty(who.e164)}</p> : <Field label="Phone number" error={bad.number}><input name="number" type="tel" inputMode="tel" autoComplete="off" placeholder="(937) 555-0100" value={v.number} aria-invalid={Boolean(bad.number)} onChange={set("number")} /></Field>}
    {twin && bad.number && <button type="button" className="btn line small" style={{ justifySelf: "start" }} onClick={() => { onClose(); openOne(twin.e164); }}>Open that contact</button>}
    <Field label="Email" help="Leave empty if you don’t have one." error={bad.email}><input name="email" type="email" autoComplete="off" maxLength={120} value={v.email} aria-invalid={Boolean(bad.email)} onChange={set("email")} /></Field>
    <Field label="Notes"><textarea name="notes" maxLength={4000} value={v.notes} onChange={set("notes")} /></Field>
    {bad.all && <p className="tell bad" role="alert"><span>{bad.all}</span></p>}
    {who?.opted_out && <p className="note" style={{ margin: 0 }}>They replied STOP, so this contact cannot be removed. Keeping it is what stops texts to them.</p>}
    <div className="acts"><Go busy={busy === "save"} disabled={Boolean(busy)}>Save contact</Go>{who && !who.opted_out && (sure ? <Go type="button" className="btn danger" busy={busy === "remove"} disabled={Boolean(busy)} onClick={remove}>Yes, remove</Go> : <button type="button" className="btn quiet" style={{ color: "var(--coral-ink)" }} onClick={() => setSure(true)}>Remove contact</button>)}</div>
  </form></Sheet>;
}

function ConfirmSheet({ r, shop, name, onClose, done }: { r: Request; shop: string; name: string; onClose: () => void; done: () => void }) {
  const { numbers } = useDash(), { busy, run } = useDo(), { toast } = useSay(), when2 = asked(r.data.date, r.data.time), list = numbers.data?.numbers ?? [];
  const [from, setFrom] = useState(""), [words, setWords] = useState(`Hi${name ? ` ${first(name)}` : ""}, this is ${shop}. We will see you ${when2}.`), [bad, setBad] = useState(""), n = list.find((x) => x.id === from) ?? list[0];
  const submit = (e: FormEvent) => {
    e.preventDefault(); if (!words.trim()) return setBad("Write a message first."); if (!n) return;
    void run(async () => { await ask("me/requests", "PATCH", { id: r.id, status: "confirmed", text: words, numberId: n.id }); toast(`Confirmed with ${name || pretty(r.from)}.`); done(); onClose(); }, "send", (x) => { setBad(x.message); return x.code !== "no_plan"; });
  };
  return <Sheet title={`Confirm ${r.data.time ? hour(r.data.time) : "the visit"} with ${name ? first(name) : pretty(r.from)}`} onClose={onClose}><form className="fg" noValidate onSubmit={submit}><p>{[r.data.reason, when2 && `They asked for ${when2}`].filter(Boolean).join(". ")}.</p>
    {n ? <><FromSelect label="Send from" value={n.id} set={setFrom} /><Field label="Message" error={bad}><textarea name="body" maxLength={1600} value={words} aria-invalid={Boolean(bad)} onChange={(e) => { setWords(e.target.value); setBad(""); }} /><span className="num">{textCount(words)}</span></Field><div className="acts"><Go busy={Boolean(busy)}>Send and confirm</Go><button type="button" className="btn line" onClick={onClose}>Not now</button></div></>
      : <><p>You need a business number to text from.</p><div className="acts"><Link className="btn teal" href={to("dashboard/numbers")} onClick={onClose}>Get a number</Link></div></>}</form></Sheet>;
}
