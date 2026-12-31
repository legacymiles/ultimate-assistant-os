"use client";

import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { to } from "@/lib/business-phone/brand";
import { areaCode } from "@/lib/business-phone/phone";
import type { NumberType } from "@/lib/business-phone/types";
import { useApi, type Load } from "./api";
import { pretty } from "./format";
import { Trouble, Waiting } from "./ui";
import "./css/site-numbers.css";

export interface OpenNumber { e164: string; type: NumberType; place: string; sms: boolean; voice: boolean }
export const TOLL = /^8(00|33|44|55|66|77|88)$/;
export const startWith = (n: { e164: string; type: NumberType }) => to(`get-started?number=${encodeURIComponent(n.e164)}&type=${n.type}`);
/** Get Started with only an area code, for when numbers cannot be searched yet. */
export const startIn = (area = "", toll = TOLL.test(area)) => { const q = [areaCode(area) && `area=${area}`, toll && "type=toll_free"].filter(Boolean).join("&"); return to(`get-started${q && `?${q}`}`); };
export const placeOf = (n: Pick<OpenNumber, "place" | "type">) => (n.type === "toll_free" ? "Toll-free" : n.place || "Local number");

/** What was typed becomes one search, a moment after typing stops. `hint` says what is still missing. */
export function useNumbers(typed: string, toll: boolean, on = true): { load: Load<{ numbers: OpenNumber[] }>; hint: string; waiting: boolean; soon: boolean } {
  const q = typed.trim(), kind = `public/numbers?type=${toll ? "toll_free" : "local"}`;
  let path: string | null = kind, hint = "";
  if (/^\d+$/.test(q)) {
    if (q.length < 3) { path = null; hint = "Type all three digits."; }
    else if (!areaCode(q)) { path = null; hint = `${q} is not an area code.`; }
    else if (toll && !TOLL.test(q)) { path = null; hint = "Toll-free numbers start with 800, 833, 844, 855, 866, 877 or 888."; }
    else path += `&area=${q}`;
  } else if (q) {
    const [, city, state] = /^(.*?)(?:,\s*([a-z]{2}))?$/i.exec(q)!;
    if (toll) { path = null; hint = "Type a toll-free start such as 800 or 888."; }
    else if (city.length < 3) { path = null; hint = "Keep typing the city."; }
    else path += `&city=${encodeURIComponent(city)}${state ? `&state=${state.toUpperCase()}` : ""}`;
  }
  // Once the server says search is not connected, more typing will not change that.
  const [down, setDown] = useState(!on), [asked, setAsked] = useState<string | null>(on ? path : null);
  useEffect(() => { const t = setTimeout(() => setAsked(down ? null : path), 350); return () => clearTimeout(t); }, [path, down]);
  const load = useApi<{ numbers: OpenNumber[] }>(asked), off = Boolean(load.error?.notConnected);
  useEffect(() => { if (off) setDown(true); }, [off]);
  return { load, hint, waiting: Boolean(path) && !down && (asked !== path || load.loading), soon: down || off };
}

const CHIPS: [string, string][] = [["937", "Dayton 937"], ["614", "Columbus 614"], ["513", "Cincinnati 513"], ["toll", "Toll-free"]];

/** Search the numbers that are really open. `head` sits beside the search box; `soon` replaces the way on when search is not connected. */
export function NumberSearch({ onChoose, start = "", head, soon, canSearch }: { onChoose?: (n: { e164: string; type: NumberType; place: string }) => void; start?: string; head?: ReactNode; soon?: ReactNode; /** From the storefront, so a page that already knows does not have to ask. */ canSearch?: boolean }) {
  const [area, setArea] = useState(start.replace(/\D/g, "").slice(0, 3)), [free, setFree] = useState(TOLL.test(start)), [shown, setShown] = useState(5), id = useId();
  const toll = free || TOLL.test(area), { load, hint, waiting, soon: later } = useNumbers(area, toll, canSearch);
  const type = (v: string) => { setArea(v); setFree(false); setShown(5); }, any = () => { type(""); document.getElementById(id)?.focus(); };
  const all = load.data?.numbers ?? [], none = area ? `No open numbers start with ${area} right now.` : "No open numbers came back just now.";
  const controls = <div><label className="area">Type an area code<input id={id} name="area" className="num" inputMode="numeric" maxLength={3} placeholder="937" autoComplete="off" value={area} onChange={(e) => type(e.target.value.replace(/\D/g, ""))} /></label>
    <div className="chips" role="group" aria-label="Quick choices">{CHIPS.map(([v, n]) => { const on = v === "toll" ? toll : !toll && area === v; return <button key={v} type="button" className="chip" aria-pressed={on} onClick={() => { type(v === "toll" || on ? "" : v); setFree(v === "toll" && !on); }}>{n}</button>; })}</div></div>;
  return <div className="nums">{head ? <div className="num-head">{head}{controls}</div> : controls}
    <ul className="rows" data-component="animated-list" aria-live="polite" aria-busy={waiting} style={later || hint || (!waiting && all.length < 5) ? { minHeight: 0 } : undefined}>
      {later ? <Say words="Number search opens soon.">{soon ?? <><span>{areaCode(area) ? `Choose a plan now and we keep area code ${area} for you.` : "Choose a plan now, or type the area code you want and we keep it for you."}</span><span className="acts"><Link className="btn fill small" href={startIn(area, toll)}>{areaCode(area) ? `Get started with ${area}` : "Get started"}</Link><Link className="btn line small" href={to("pricing")}>Compare plans</Link></span></>}</Say>
        : hint ? <Say words={hint}><button type="button" className="btn line small" onClick={any}>Show any area</button></Say>
        : load.error && !waiting ? <li className="none" style={{ gridTemplateColumns: "1fr" }}><Trouble error={load.error} retry={() => void load.reload()} /></li>
        : waiting || !load.data ? <li className="none" style={{ gridTemplateColumns: "1fr", justifyItems: "stretch" }}><Waiting rows={3} /></li>
        : !all.length ? <Say words={none}><span className="acts"><button type="button" className="btn line small" onClick={any}>Show any area</button>{!toll && <button type="button" className="btn line small" onClick={() => { type(""); setFree(true); }}>Show toll-free numbers</button>}</span></Say>
        : all.slice(0, shown).map((n) => <li key={n.e164}><span className="n num">{area && pretty(n.e164).startsWith(`(${area})`) ? <>(<mark>{area}</mark>{pretty(n.e164).slice(4)}</> : pretty(n.e164)}</span>
          <span className="w">{placeOf(n)}<span>{n.type === "toll_free" ? "Free for the caller" : "Local number"}{n.sms ? "" : ", calls only"}</span></span>
          {onChoose ? <button type="button" className="btn line small" aria-label={`Choose ${pretty(n.e164)}`} onClick={() => onChoose(n)}>Choose</button> : <Link className="btn line small" aria-label={`Choose ${pretty(n.e164)}`} href={startWith(n)}>Choose</Link>}</li>)}
    </ul>
    {!later && !hint && !waiting && all.length > shown && <button type="button" className="btn line small" style={{ marginTop: 20 }} onClick={() => setShown(shown + 10)}>Show more numbers</button>}
  </div>;
}
const Say = ({ words, children }: { words: string; children: ReactNode }) => <li className="none" style={{ gridTemplateColumns: "1fr" }}><span>{words}</span>{children}</li>;
