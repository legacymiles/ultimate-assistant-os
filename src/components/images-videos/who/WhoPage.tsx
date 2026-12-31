"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { api, type ApiFailure } from "@/lib/images-videos/client";
import { plural, tilt } from "@/lib/images-videos/format";
import { answer, questions } from "@/lib/images-videos/people";
import type { Question } from "@/lib/images-videos/sort/types";
import type { FileView, PileView } from "@/lib/images-videos/types";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Blanks, Head, Oops, Pic, Print, Rail, to } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { FaceConsent } from "./FaceConsent";
import { NameSteps, type Named } from "./NameSteps";
import "./who.css";

export function WhoPage() {
  return <Shell cloth="red"><Who /></Shell>;
}

type Q = { key: string; pile: PileView; ask?: undefined } | { key: string; ask: Question; pile?: undefined };

// "I don't know" is not asked again for 30 days. Yes-or-no questions keep their own list.
const LATER = "iv-who-later:v1", MONTH = 30 * 24 * 3600_000;
function later(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(LATER) ?? "{}") as Record<string, number>;
    return Object.fromEntries(Object.entries(v).filter(([, t]) => t > Date.now()));
  } catch {
    return {}; // unreadable: at worst somebody is asked about twice
  }
}

function Who() {
  const { me, say, oops } = useKitchen();
  const wanted = useSearchParams()?.get("pile") ?? null;
  const [piles, setPiles] = useState<PileView[] | null>(null);
  const [close, setClose] = useState<Question[]>([]);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [passed, setPassed] = useState<Set<string>>(new Set());
  const [done, setDone] = useState(0);
  const [met, setMet] = useState<FileView[]>([]);
  const [name, setName] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [stamp, setStamp] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null), yes = useRef<HTMLButtonElement>(null);
  const faces = !!me?.settings?.faceGrouping;

  const load = useCallback(async () => {
    try {
      const [p, q] = await Promise.all([api.get<PileView[]>("piles"), faces ? questions() : Promise.resolve([])]);
      setPiles(p);
      setClose(q);
      setError(null);
    } catch (e) {
      setError(asFailure(e, "images-videos/who/load"));
    }
  }, [faces]);
  useEffect(() => { void load(); }, [load]);

  const queue = useMemo<Q[]>(() => {
    if (!piles) return [];
    const wait = later();
    const nameless = piles.filter((p) => p.kind === "person" && !p.named && !passed.has(p.id) && (p.id === wanted || !wait[p.id])).sort((a, b) => Number(b.id === wanted) - Number(a.id === wanted) || b.count - a.count);
    const open = close.filter((q) => !passed.has(q.id));
    // A close match to somebody just named comes first, while the face is fresh.
    return [
      ...(wanted && nameless[0]?.id === wanted ? [{ key: wanted, pile: nameless.shift()! }] : []),
      ...open.filter((q) => q.kind === "is_person").map((ask) => ({ key: ask.id, ask })),
      ...nameless.map((pile) => ({ key: pile.id, pile })),
      ...open.filter((q) => q.kind === "same_group").map((ask) => ({ key: ask.id, ask })),
    ];
  }, [piles, close, passed, wanted]);
  const q = queue[0];
  const total = done + queue.length;

  /** The answered print leaves, then the next one is dealt. */
  const next = async (key: string, reload: boolean, wait = 0) => {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    setAway(true);
    const fresh = reload ? load() : Promise.resolve();
    await new Promise((r) => setTimeout(r, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 380));
    await fresh;
    setPassed((s) => new Set(s).add(key));
    setDone((n) => n + 1);
    setAway(false);
    setStamp(null);
    setAsking(null);
    setName("");
  };

  if (error && !piles) return <Oops error={error} retry={() => void load()} />;
  if (!piles) return <Blanks n={2} />;

  if (!q) {
    const off = !faces && !done;
    return (
      <>
        <Head
          title={off ? "Faces are switched off" : done ? "That's everybody!" : "Nobody to name"}
          lead={off ? "So I can't tell who's who yet. Have a read, and turn it on if you like it." : done ? `${plural(done, "answer")}, and next time I'll know them.` : "Every face on the table has a name. I'll ask when somebody new turns up."}
        />
        <Rail page="who" items={[
          { title: "See everyone", line: "They're in the drawer", href: to("drawer") },
          { title: "Back to the table", line: "Keep the piles you named", href: to("table") },
          { title: "Add photos", line: "New faces get a question", href: to("add") },
        ]} />
        <div data-standout data-component="port of @react-bits/Stack">
          {off ? <FaceConsent no="Not now" onAnswer={(on) => say(on ? "Faces are on. New photos you add will sort by who's in them." : "Okay, they stay off.")} /> : (
            <>
              {met.length > 0 && <div className="fan">{met.slice(-3).map((f, i) => <Print key={f.id} file={f} i={i} />)}</div>}
              <p className="row" style={{ marginTop: 26 }}><Link className="btn" data-primary href={to("table")}>Back to the table</Link></p>
            </>
          )}
        </div>
      </>
    );
  }

  const stampOn = (r: Named, pile: PileView) => {
    setStamp(r.name);
    if (pile.faces[0]) setMet((m) => [...m, pile.faces[0]]);
    say(`Nice to meet you, ${r.name}.${r.note ? ` ${r.note}` : ""}`);
    void next(pile.id, true, 1000);
  };
  const skip = () => {
    if (busy || away) return;
    if (q.ask) return void reply("unsure");
    try {
      localStorage.setItem(LATER, JSON.stringify({ ...later(), [q.pile.id]: Date.now() + MONTH }));
    } catch {
      // No room to remember it: they are asked again next time, nothing worse.
    }
    say("No bother. I'll leave that one alone for a month.");
    void next(q.pile.id, false);
  };
  const reply = async (r: "yes" | "no" | "unsure") => {
    const ask = q.ask;
    if (!ask || busy) return;
    setBusy(true);
    try {
      if (r === "yes") await settle(ask);
      await answer(ask.id, r);
      if (r === "yes") { setStamp(ask.kind === "is_person" ? ask.name : "Same"); say("Got it."); } else say(r === "no" ? "Okay, I'll keep them apart." : "No bother. I'll ask again in a month.");
      await next(ask.id, true, r === "yes" ? 700 : 0);
    } catch (e) {
      oops(e, () => void reply(r));
    } finally {
      setBusy(false);
    }
  };

  const know = q.ask;
  const single = know?.kind === "is_person";
  return (
    <>
      <Rail page="who" items={[
        { title: "Say who it is", line: "Name once, never again", onClick: () => (field.current ?? yes.current)?.focus() },
        { title: "See everyone", line: "The people you've named", href: to("drawer") },
        { title: "Skip anyone", line: "Nobody has to be named", onClick: skip },
      ]} />
      <div className="game" data-standout data-component="port of @react-bits/Stack">
        <Deal key={q.key} q={q} away={away} stamp={stamp} />
        <div className="q">
          <div className="dots" role="img" aria-label={`Question ${done + 1} of ${total}`}>{total <= 8 ? Array.from({ length: total }, (_, i) => <i key={i} className={i <= done ? "d" : ""} />) : `${done + 1} of ${total}`}</div>
          <h1>{know ? (single ? `Is this ${know.name}?` : "Same person?") : "Who is this?"}</h1>
          {know ? (
            <>
              <p className="lead">{single ? "One answer and I'll know this look too." : "Say yes and these two piles become one."}</p>
              <div className="row">
                <button ref={yes} type="button" className="btn" data-primary disabled={busy} onClick={() => void reply("yes")}>{single ? `Yes, that's ${know.name}` : "Yes, same person"}</button>
                <button type="button" className="btn line" disabled={busy} onClick={() => void reply("no")}>{single ? "No, someone else" : "No, two people"}</button>
              </div>
            </>
          ) : asking ? (
            <NameSteps key={asking} primary pileId={q.pile.id} name={asking} onDone={(r) => stampOn(r, q.pile)} onCancel={() => { setAsking(null); setTimeout(() => field.current?.focus()); }} />
          ) : (
            <>
              <p className="lead">{plural(q.pile.count, "photo")} {q.pile.count === 1 ? "looks" : "look"} like this person.</p>
              <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (!name.trim()) { say("Type a name first, or skip."); field.current?.focus(); } else setAsking(name.trim()); }}>
                <input ref={field} className="field" aria-label="Their name" placeholder="Type their name" autoComplete="off" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
                <div className="row"><button className="btn" data-primary>That&apos;s them</button></div>
              </form>
            </>
          )}
          <div className="row">
            <button type="button" className="btn line" disabled={busy || away} onClick={skip}>I don&apos;t know</button>
            {q.pile && q.pile.count > 1 && <Link className="btn line" href={`${to("pile", q.pile.id)}&split=1`}>These are two people</Link>}
            <Link className="back" href={to("table")}>Back to the table</Link>
          </div>
        </div>
      </div>
    </>
  );
}

/** Tell the server too: the piles there follow the yes. */
async function settle(ask: Question) {
  if (ask.kind === "same_group") {
    if (ask.pileId && ask.otherPileId && ask.pileId !== ask.otherPileId) await api.patch(`piles/${ask.otherPileId}`, { mergeInto: ask.pileId });
  } else if (ask.pileId) await api.patch(`piles/${ask.pileId}`, { label: ask.name, identityId: ask.identityId });
  // One face in no pile: the name goes on that photo.
  else for (const media of new Set(ask.faceIds.map((f) => f.split(":")[0]))) await api.post(`files/${media}/words`, { label: ask.name, kind: "person", source: "typed" });
}

/** The prints for one question. A pile's clearest faces can be flicked through. */
function Deal({ q, away, stamp }: { q: Q; away: boolean; stamp: string | null }) {
  const [top, setTop] = useState(0);
  const mark = stamp && <b className="stamp">{stamp}</b>;
  if (q.ask) {
    const two = q.ask.kind === "same_group" && q.ask.otherFaces[0];
    const sides = two ? [q.ask.faces[0], q.ask.otherFaces[0]] : [q.ask.faces[0]];
    return (
      <div className={`deal crop${two ? " pair" : ""}`}>
        {sides.map((src, i) => (
          <div key={i} className="print" data-top={away ? undefined : ""} data-away={away ? "" : undefined} style={{ "--a": `${i ? 3 : -3}deg` } as CSSProperties}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a face cut out on this device, never uploaded */}
            {src ? <img src={src} alt={two ? `Face ${i + 1}` : "The face I'm asking about"} /> : <span className="noprev">No picture of this face</span>}
            <span>{two ? (i ? q.ask!.name : "This one") : "Seen in your photos"}</span>
            {!i && mark}
          </div>
        ))}
      </div>
    );
  }
  const faces = q.pile.faces.slice(0, 3), n = faces.length;
  return (
    <div>
      <div className="deal">
        {faces.map((f, i) => {
          const at = (i - top + n) % n;
          return (
            <div key={f.id} className="print" data-top={!at && !away ? "" : undefined} data-away={!at && away ? "" : undefined} aria-hidden={at ? true : undefined} style={{ "--a": `${[-3, 5, -8][at] ?? tilt(i)}deg`, zIndex: n - at } as CSSProperties}>
              <Pic file={f} /><span>{f.takenAt ? new Date(f.takenAt).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : f.name}</span>
              {!at && mark}
            </div>
          );
        })}
        {!n && <div className="print" style={{ "--a": "-3deg" } as CSSProperties}><Pic file={null} />{mark}</div>}
      </div>
      {n > 1 && <button type="button" className="back plain another" onClick={() => setTop((t) => (t + 1) % n)}>Show me another of them</button>}
    </div>
  );
}
