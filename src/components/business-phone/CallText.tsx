"use client";

import { useId, useState, type FormEvent } from "react";
import { safeToDial, toE164 } from "@/lib/business-phone/phone";
import { to as page } from "@/lib/business-phone/brand";
import Link from "next/link";
import { api } from "./api";
import { useDash } from "./Dash";
import { pretty, textCount } from "./format";
import { Field, Go, Sheet, Trouble, useDo, useSay, Waiting } from "./ui";

/** Which of your numbers the other person sees. */
export function FromSelect({ value, set, label = "They see this number" }: { value: string; set: (id: string) => void; label?: string }) {
  const { numbers } = useDash();
  return <Field label={label}><select name="from" value={value} onChange={(e) => set(e.target.value)}>{numbers.data?.numbers.map((n) => <option key={n.id} value={n.id}>{n.label ? `${n.label}, ` : ""}{pretty(n.e164)}</option>)}</select></Field>;
}
/** What to say when there is nothing to call or text from. */
function NoNumber({ onClose }: { onClose: () => void }) {
  const { numbers } = useDash();
  if (numbers.error) return <Trouble error={numbers.error} retry={() => void numbers.reload()} />;
  if (!numbers.data) return <Waiting rows={1} />;
  return <><p>You need a business number first.</p><div className="acts"><Link className="btn teal" href={page("dashboard/numbers")} onClick={onClose}>Get a number</Link></div></>;
}
const People = ({ id }: { id: string }) => { const { contacts } = useDash(); return <datalist id={id}>{contacts.data?.contacts.filter((c) => c.name).map((c) => <option key={c.id} value={pretty(c.e164)}>{c.name}</option>)}</datalist>; };

export function CallSheet({ to = "", from, onClose }: { to?: string; from?: string; onClose: () => void }) {
  const { me, numbers, nameOf, reloadMe } = useDash(), list = numbers.data?.numbers ?? [], people = useId();
  const [who, setWho] = useState(to && pretty(to)), [line, setLine] = useState(from ?? ""), [mine, setMine] = useState(me.ringPhone && pretty(me.ringPhone));
  const [bad, setBad] = useState<{ who?: string; mine?: string }>({}), [rang, setRang] = useState<{ who: string; mine: string } | null>(null), { busy, run } = useDo();
  const n = list.find((x) => x.id === line) ?? list[0];
  if (!n) return <Sheet title="Make a call" onClose={onClose}><NoNumber onClose={onClose} /></Sheet>;
  if (rang) return <Sheet title="Your phone is ringing" onClose={onClose}><p style={{ fontSize: 20 }}>Pick up <b className="num">{pretty(rang.mine)}</b> and we will connect you to <b>{nameOf(rang.who)}</b>.</p><p className="note">They will see {pretty(n.e164)}. If you do not pick up, we do not call them. The call shows in Calls when it ends.</p><div className="acts"><button type="button" className="btn fill" onClick={onClose}>Done</button></div></Sheet>;
  const go = (e: FormEvent) => {
    e.preventDefault();
    const a = toE164(who), b = toE164(mine);
    const wrong = { who: !safeToDial(a) ? "Enter a 10 digit phone number." : list.some((x) => x.e164 === a) ? "That is one of your own numbers. Enter a customer’s number." : "", mine: !safeToDial(b) ? "Enter the phone we should ring, 10 digits." : b === a ? "This is the same number you are calling." : b === n.e164 ? "Enter your own phone, not your business number." : "" };
    setBad(wrong);
    if (wrong.who || wrong.mine) return;
    void run(async () => { await api("me/calls", "POST", { numberId: n.id, to: a, myPhone: b }); setRang({ who: a!, mine: b! }); void reloadMe(); });
  };
  return <Sheet title={to ? `Call ${nameOf(to)}` : "Make a call"} onClose={onClose}><form noValidate onSubmit={go}><div className="fg">
    <Field label="Who to call" error={bad.who}><input name="to" type="tel" inputMode="tel" placeholder="(937) 555-0100" list={people} value={who} aria-invalid={Boolean(bad.who)} onChange={(e) => { setWho(e.target.value); setBad({ ...bad, who: "" }); }} /></Field><People id={people} />
    <FromSelect value={n.id} set={setLine} />
    <Field label="Ring my phone at" error={bad.mine}><input name="ring" type="tel" inputMode="tel" autoComplete="tel" placeholder="Your cell" value={mine} aria-invalid={Boolean(bad.mine)} onChange={(e) => { setMine(e.target.value); setBad({ ...bad, mine: "" }); }} /></Field></div>
    <ol className="how"><li>We ring your phone first.</li><li>You pick up, and we connect the customer.</li><li><span>They see <b className="num">{pretty(n.e164)}</b>, not your own phone.</span></li></ol>
    <div className="acts"><Go busy={Boolean(busy)}>Call now</Go><button type="button" className="btn line" onClick={onClose}>Not now</button></div></form></Sheet>;
}

export function TextSheet({ to = "", from, onClose, onSent }: { to?: string; from?: string; onClose: () => void; onSent?: () => void }) {
  const { numbers, nameOf, stopped, call, contacts } = useDash(), { toast } = useSay(), list = numbers.data?.numbers ?? [], people = useId();
  const [who, setWho] = useState(to && pretty(to)), [line, setLine] = useState(from ?? ""), [words, setWords] = useState(""), [bad, setBad] = useState<{ who?: string; words?: string }>({}), { busy, run } = useDo();
  const n = list.find((x) => x.id === line) ?? list[0];
  if (to && stopped(to)) return <Sheet title={`You cannot text ${nameOf(to)}`} onClose={onClose}><p>They replied STOP, so texts to them are blocked. If they text START to your number, you can text them again. You can still call.</p><div className="acts"><button type="button" className="btn teal" onClick={() => call(to)}>Call them</button><button type="button" className="btn line" onClick={onClose}>Close</button></div></Sheet>;
  if (!n) return <Sheet title="New message" onClose={onClose}><NoNumber onClose={onClose} /></Sheet>;
  const go = (e: FormEvent) => {
    e.preventDefault();
    const a = toE164(who), wrong = { who: !safeToDial(a) ? "Enter a 10 digit phone number." : stopped(a) ? "This person replied STOP, so you cannot text them." : "", words: words.trim() ? "" : "Write a message first." };
    setBad(wrong);
    if (wrong.who || wrong.words) return;
    void run(async () => { await api("me/messages", "POST", { numberId: n.id, to: a, text: words }); toast(`Text sent to ${nameOf(a!)}.`); void contacts.reload(); onSent?.(); onClose(); });
  };
  return <Sheet title={to ? `Text ${nameOf(to)}` : "New message"} onClose={onClose}><form noValidate onSubmit={go}><div className="fg">
    <Field label="Send to" error={bad.who}><input name="to" type="tel" inputMode="tel" placeholder="(937) 555-0100" list={people} value={who} aria-invalid={Boolean(bad.who)} onChange={(e) => { setWho(e.target.value); setBad({ ...bad, who: "" }); }} /></Field><People id={people} />
    <FromSelect label="Send from" value={n.id} set={setLine} />
    <Field label="Message" error={bad.words}><textarea name="body" maxLength={1600} autoFocus={Boolean(to)} value={words} aria-invalid={Boolean(bad.words)} onChange={(e) => { setWords(e.target.value); setBad({ ...bad, words: "" }); }} /><span className="num">{textCount(words)}</span></Field></div>
    <div className="acts"><Go busy={Boolean(busy)}>Send text</Go><button type="button" className="btn line" onClick={onClose}>Not now</button></div></form></Sheet>;
}
