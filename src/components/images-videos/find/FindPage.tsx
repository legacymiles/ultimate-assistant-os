"use client";

// Ask by typing or talking. The question lives in the address, so Back works
// and a result can be sent to yourself. The same reader that runs the ask bar
// decides first whether this was a question or a job ("free up my phone").

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { understand } from "@/lib/images-videos/agent/understand";
import { api } from "@/lib/images-videos/client";
import { clock } from "@/lib/images-videos/format";
import type { AlbumView, FindResult } from "@/lib/images-videos/types";
import { useDictation } from "@/lib/images-videos/voice";
import { useKitchen } from "../shell/Kitchen";
import { Blanks, Head, HOME, Oops, Print, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import "./find.css";

const FIND = `${HOME}/find`;
const FIRST = 60;

function Find() {
  const { me, say, oops, sure } = useKitchen();
  const router = useRouter();
  const params = useSearchParams();
  const q = (params.get("q") ?? "").trim();
  const drop = useMemo(() => (params.get("drop") ?? "").split(",").filter(Boolean), [params]);
  const [text, setText] = useState(q);
  const [reply, setReply] = useState("");
  const [all, setAll] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const sug = useRef<HTMLDivElement>(null);
  const typed = useRef(q);
  const write = (v: string) => { typed.current = v; setText(v); };

  const path = q ? `find?q=${encodeURIComponent(q)}${drop.length ? `&drop=${encodeURIComponent(drop.join(","))}` : ""}&tz=${new Date().getTimezoneOffset()}` : null;
  const { data, error, loading, reload } = useLoad<FindResult & { total?: number }>(path);
  const albums = useLoad<AlbumView[]>("albums");
  // The last answer stays on the cloth, faded, while the next one is fetched.
  const [held, setHeld] = useState<typeof data>(null);
  useEffect(() => { if (data) setHeld(data); }, [data]);
  useEffect(() => { if (!q) setHeld(null); typed.current = q; setText(q); setAll(false); }, [q]);
  const result = data ?? (q ? held : null);

  const look = (query: string, without: string[] = []) => router.push(`${FIND}?q=${encodeURIComponent(query)}${without.length ? `&drop=${encodeURIComponent(without.join(","))}` : ""}`);

  const ask = async (raw: string) => {
    const words = raw.trim();
    setReply("");
    if (!words) { say("Ask me something first."); box.current?.focus(); return; }
    const c = understand(words, { albums: albums.data ?? [], piles: [] });
    if (c.do === "go" && !c.href.startsWith(FIND)) { say(c.say); router.push(c.href); return; }
    if (c.do === "say") { setReply(c.say); return; }
    if (c.do === "confirm") {
      if (!(await sure({ title: "Just checking", text: c.say, yes: c.yes }))) return;
      try { await api[c.call.method](c.call.path, c.call.body); say("Done."); } catch (e) { oops(e, () => void ask(raw)); }
      return;
    }
    const next = c.do === "go" ? new URL(c.href, window.location.origin).searchParams.get("q") ?? words : words;
    if (next === q && !drop.length) void reload(); else look(next);
  };
  const asking = useRef(ask);
  asking.current = ask;

  const hear = useDictation(() => "", write);
  // When they stop talking, that was the question.
  const was = useRef(false);
  useEffect(() => { if (was.current && !hear.on && typed.current.trim() && !hear.error) void asking.current(typed.current); was.current = hear.on; }, [hear.on, hear.error]);
  const talk = () => { if (!hear.on) write(""); hear.toggle(); };

  const names = (albums.data ?? []).filter((a) => a.count > 0).slice(0, 5).map((a) => a.name);
  const arrows = (e: React.KeyboardEvent) => {
    const all = [...(sug.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])], i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" && i < 0 && all.length) { e.preventDefault(); all[0].focus(); }
    else if (i >= 0 && (e.key === "ArrowRight" || e.key === "ArrowDown")) { e.preventDefault(); all[Math.min(i + 1, all.length - 1)].focus(); }
    else if (i >= 0 && (e.key === "ArrowLeft" || e.key === "ArrowUp")) { e.preventDefault(); (i ? all[i - 1] : box.current)?.focus(); }
  };
  /** The part nobody has heard of: maybe one of the unnamed faces on the table. */
  const stranger = result?.nearest.find((n) => n.count === 0)?.label;
  const total = result?.total ?? result?.hits.length ?? 0;
  const shown = all ? result?.hits ?? [] : (result?.hits ?? []).slice(0, FIRST);
  const answer = reply || (!q ? "" : error ? "" : !data && loading ? `Looking for "${q}"…` : total ? `${total.toLocaleString()} for "${q}". Here you go.` : result ? `Nothing for "${q}".` : "");

  return (
    <>
      <Head title="Ask me anything" lead="Say it how you'd say it to your auntie. Names, holidays, food, places, even words inside a video." />
      <Rail page="find" items={[
        { title: hear.on ? "Listening…" : "Just talk", line: "Press Talk and ask out loud", onClick: talk },
        { title: "Search inside videos", line: "Finish the line: a video that says…", onClick: () => { write("video "); box.current?.focus(); } },
        { title: "Add missing words", line: "Open a photo and write on it", href: to("drawer") },
      ]} />
      <div data-standout="talk, and prints land on the cloth" data-component="ask bar, cmdk pattern">
        <form className="ask" role="search" noValidate onKeyDown={arrows} onSubmit={(e) => { e.preventDefault(); if (hear.on) hear.stop(); else void ask(text); }}>
          <input ref={box} aria-label="What are you looking for?" placeholder={hear.on ? "Go ahead, I'm listening" : "Who, when, where, or what was said"} maxLength={200} autoComplete="off" value={text} onChange={(e) => write(e.target.value)} />
          <button type="button" className={`btn${hear.on ? " on" : ""}`} aria-pressed={hear.on} onClick={talk}>{hear.on ? "Listening…" : "Talk"}</button>
          <button className="btn" data-primary>Find it</button>
        </form>
        {hear.error && <p className="heard" role="alert">{hear.error} You can always type it.</p>}

        {result && result.chips.length > 0 && (
          <div className="sug chips" aria-label="What I understood">
            <b>I heard</b>
            {result.chips.map((c) => <button key={c.id} type="button" aria-label={`Drop ${c.label}, ${c.count} on its own`} onClick={() => look(q, [...drop, c.id])}>{c.label} <u>Drop it</u></button>)}
          </div>
        )}
        {q && drop.length > 0 && <div className="sug"><button type="button" className="btn line" onClick={() => look(q)}>Put back what I dropped</button></div>}
        {!q && names.length > 0 && (
          <div className="sug" ref={sug} onKeyDown={arrows} aria-label="Things to try">
            <b>Try one of yours</b>
            {names.map((n) => <button key={n} type="button" className="btn line" onClick={() => look(n)}>{n}</button>)}
          </div>
        )}

        {answer && <p className="ans" role="status">{answer}</p>}
        {error ? <Oops error={error} retry={() => void reload()} /> : !result ? q && <Blanks /> : (
          result.hits.length ? (
            <ul className={`res${data ? "" : " busy"}`}>
              {shown.map((h, i) => (
                <li key={`${q}|${h.file.id}`} style={{ "--i": i } as CSSProperties}>
                  <Print file={h.file} i={i} href={`${to("photo", h.file.id)}&q=${encodeURIComponent(q)}${h.atMs !== null ? `&t=${h.atMs}` : ""}`} />
                  <p>{h.why}{h.atMs !== null && <> <b>Opens at {clock(h.atMs)}.</b></>}</p>
                </li>
              ))}
            </ul>
          ) : data && (
            <section className="note" style={{ maxWidth: 720 }}>
              {result.nearest.some((n) => n.count > 0) ? (
                <>
                  <h3>The nearest I have</h3>
                  <div className="tags" style={{ margin: "12px 0 16px" }}>{result.nearest.map((n) => n.count > 0 ? <button key={n.label} type="button" onClick={() => look(n.label)}>{n.label}: {n.count.toLocaleString()}</button> : <span key={n.label} style={{ alignSelf: "center", fontWeight: 700 }}>{n.label}: 0</span>)}</div>
                </>
              ) : <p>Try a name, a holiday, or something in the picture.</p>}
              <p>If you know it&apos;s in there, open the photo and add the word. Then I&apos;ll know it too.</p>
              <div className="row" style={{ marginTop: 16 }}>
                <Link className="btn" href={to("drawer")}>Add the word to photos</Link>
                {(me?.counts.piles ?? 0) > 0 && <Link className="btn line" href={to("who")}>{stranger ? `Who is ${stranger}?` : "Show me the faces"}</Link>}
              </div>
              {names.length > 0 && <div className="tags" style={{ marginTop: 18 }}>{names.map((n) => <button key={n} type="button" onClick={() => look(n)}>{n}</button>)}</div>}
            </section>
          )
        )}
        {result && !all && result.hits.length > FIRST && <p className="more"><button type="button" className="btn line" onClick={() => setAll(true)}>Show {(result.hits.length - FIRST).toLocaleString()} more</button></p>}
        {result && all && total > result.hits.length && <p className="more">These are the newest {result.hits.length.toLocaleString()}. Add a name or a year to narrow it down.</p>}
        {!q && !names.length && albums.data && <section className="note" style={{ maxWidth: 720 }}><h3>Nothing to look through yet</h3><p>Keep a pile first. Then ask me for anybody in it.</p><Link className="btn" style={{ marginTop: 14 }} href={to("table")}>Go to the table</Link></section>}
      </div>
    </>
  );
}

export function FindPage() { return <Shell cloth="lime"><Find /></Shell>; }
