"use client";

// Free up the phone. Only originals checked in Drive this week are offered, the
// iPhone's own Shortcut does the deleting, and nothing counts as gone until the
// person says so.

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { api } from "@/lib/images-videos/client";
import { plural, size } from "@/lib/images-videos/format";
import type { FileView, PhoneView } from "@/lib/images-videos/types";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Blanks, Head, Oops, Print, Rail, to, useLoad } from "../shell/parts";
import { Shell } from "../shell/Shell";
import "./phone.css";

const KEPT = "images-videos:phone-keep";
/** The name the server's link opens (PHONE_SHORTCUT in server/care.ts). */
const SHORTCUT = "Shoebox Clean Up";
const SHOWN = 24;
const sum = (a: FileView[]) => a.reduce((n, f) => n + f.bytes, 0);

function Steps() {
  return (
    <ol className="steps">
      <li>On your iPhone, open the Shortcuts app and tap the plus sign.</li>
      <li>Name it exactly <b>{SHORTCUT}</b>.</li>
      <li>Add <b>Split Text</b>, with Shortcut Input, by New Lines.</li>
      <li>Add <b>Repeat with Each</b>. Inside it, add <b>Find Photos</b> where Name is Repeat Item.</li>
      <li>After the repeat, add <b>Delete Photos</b> with Repeat Results. Then come back here.</li>
    </ol>
  );
}

function Phone() {
  const { say, oops, refreshMe } = useKitchen();
  const { data, error, reload, setData } = useLoad<PhoneView>("phone");
  const [keep, setKeep] = useState<string[]>([]);
  const [onPhone, setOnPhone] = useState(false);
  const [busy, setBusy] = useState("");
  const [more, setMore] = useState(false);
  const [unset, setUnset] = useState(false);
  const [freed, setFreed] = useState<number | null>(null);
  const [link, setLink] = useState("");

  useEffect(() => {
    setOnPhone(/iPhone|iPad|iPod/.test(navigator.userAgent));
    setLink(`${window.location.origin}${to("phone")}`);
    try { setKeep(JSON.parse(localStorage.getItem(KEPT) ?? "[]") as string[]); } catch (e) { asFailure(e, "images-videos/phone/keep"); }
  }, []);
  const remember = (ids: string[]) => {
    setKeep(ids);
    try { localStorage.setItem(KEPT, JSON.stringify(ids)); } catch (e) { asFailure(e, "images-videos/phone/keep"); }
  };
  const going = useMemo(() => (data?.safe ?? []).filter((f) => !keep.includes(f.id)), [data, keep]);

  if (error && !data) return <><Head title="Room for more" lead="Only what's checked in your Drive." /><Oops error={error} retry={() => void reload()} /></>;
  if (!data) return <><Head title="Room for more" lead="Checking every one against your Drive…" /><Blanks n={3} /></>;

  const bytes = sum(going), videos = going.filter((f) => f.kind === "video"), photos = going.filter((f) => f.kind === "photo");
  const waitingOnPhone = !!data.shortcutUrl;

  const send = async () => {
    if (!going.length) return say("Leave at least one ticked first.");
    setBusy("send");
    try {
      const now = await api.post<PhoneView>("phone", { asked: going.map((f) => f.id) });
      setData(now); setFreed(null);
      if (!now.shortcutUrl) return setUnset(true);
      if (onPhone) window.location.assign(now.shortcutUrl);
      else say("The list is ready. Open this page on your iPhone.");
    } catch (e) { oops(e, () => void reload()); } finally { setBusy(""); }
  };
  const gone = async () => {
    const n = bytes, ids = going.map((f) => f.id);
    if (!ids.length) return say("Tick the ones you deleted first.");
    setBusy("gone");
    try { setData(await api.post<PhoneView>("phone", { gone: ids })); setFreed(n); void refreshMe(); say(`${plural(ids.length, "original")} off your phone, and safe in Drive.`); } catch (e) { oops(e, () => void gone()); } finally { setBusy(""); }
  };
  const forget = async () => {
    setBusy("forget");
    try { setData(await api.post<PhoneView>("phone", { asked: [] })); say("List put away. Nothing was deleted."); } catch (e) { oops(e, () => void forget()); } finally { setBusy(""); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); say("Copied. Send it to yourself and open it on your iPhone."); }
    catch { say("This browser won't copy for us. Press and hold the address to copy it."); }
  };

  const none = !data.safe.length;
  const title = freed !== null ? "Your phone can breathe" : none ? "Nothing to clear yet" : "Room for more";
  const fill = freed !== null || none ? 8 : 12 + Math.round((bytes / Math.max(1, data.bytes)) * 78);

  return (
    <>
      <Head title={title} lead="Every one of these was opened in your Drive and matched to the original. If it isn't checked, it isn't on this list." />
      <Rail page="phone" items={[
        { title: "What's safe", line: plural(data.safe.length, "photo or video", "photos and videos"), href: "#iv-list" },
        { title: "What stays", line: data.waiting ? `${data.waiting.toLocaleString()} ${data.waiting === 1 ? "isn't" : "aren't"} checked yet` : "Everything is checked", href: "#iv-stays" },
        { title: "See storage", line: "Check the jars", href: to("storage") },
      ]} />
      <div className="two">
        <div className="ip" data-standout="the phone empties as you clear it" data-component="port of @magicui/iphone" style={{ "--v": `${fill}%` } as CSSProperties}>
          <div><i /><b>{size(freed ?? bytes)}</b><span>{freed !== null ? "lifted off your iPhone" : "ready to come off your iPhone"}</span></div>
        </div>
        <div className="side">
          <section className="note" id="iv-list">
            <h2>{freed !== null && none ? "All done" : none ? "Nothing is ready" : `Safe to delete: ${size(bytes)}`}</h2>
            <ul className="lines">
              {photos.length > 0 && <li><div><b>{plural(photos.length, "photo")}</b>{size(sum(photos))}, checked in Drive</div></li>}
              {videos.length > 0 && <li><div><b>{plural(videos.length, "video")}</b>{size(sum(videos))}, checked in Drive</div></li>}
              {data.safe.length > going.length && <li><div><b>{(data.safe.length - going.length).toLocaleString()} staying because you said so</b>Safe in Drive too, whenever you change your mind</div></li>}
              <li id="iv-stays"><div><b>{data.waiting ? `${data.waiting.toLocaleString()} left alone` : "Nothing left behind"}</b>{data.waiting ? "Not kept yet, or not checked this week. They stay on your phone." : "Everything your phone sent is checked"}</div></li>
              {data.byHand > 0 && <li><div><b>{plural(data.byHand, "photo")} to delete by hand</b>Safe in Drive, but they came in through a browser, so your iPhone can&apos;t match them for us. Find them in Photos yourself.</div></li>}
            </ul>
            <p>Your iPhone asks you once before it deletes, then keeps them in Recently Deleted for 30 days. This list only covers photos you sent with the Shortcut.</p>
            <div className="row">
              {none ? <Link className="btn" data-primary href={to("table")}>Back to the table</Link>
                : waitingOnPhone && onPhone ? (
                  <><a className="btn" data-primary href={data.shortcutUrl!}>Delete on my iPhone</a><button type="button" className="btn line" disabled={!!busy} onClick={() => void gone()}>{busy === "gone" ? "Writing it down…" : "I deleted them"}</button></>
                ) : waitingOnPhone ? (
                  <><button type="button" className="btn" data-primary onClick={() => void copy()}>Copy the link for my iPhone</button><button type="button" className="btn line" disabled={!!busy} onClick={() => void gone()}>{busy === "gone" ? "Writing it down…" : "I deleted them"}</button></>
                ) : <button type="button" className="btn" data-primary disabled={!!busy} onClick={() => void send()}>{busy === "send" ? "Making the list…" : onPhone ? "Delete on my iPhone" : "Send the list to my iPhone"}</button>}
              {!none && waitingOnPhone && <button type="button" className="btn line" disabled={!!busy} onClick={() => void forget()}>Change the list</button>}
              {!none && !waitingOnPhone && <Link className="btn line" href={to("table")}>Not now</Link>}
            </div>
          </section>
          {!none && waitingOnPhone && !onPhone && (
            <section className="note">
              <h3>Now open this on your iPhone</h3>
              <p>Only your iPhone can delete its own photos. Open this address on it, signed in as you, and tap Delete on my iPhone.</p>
              <div className="link"><div style={{ flex: 1 }}><label htmlFor="iv-link">The address</label><input id="iv-link" className="field" readOnly value={link} onFocus={(e) => e.target.select()} /></div></div>
            </section>
          )}
          {!none && (unset ? (
            <section className="note" role="alert"><h3>The Shortcut isn&apos;t set up yet</h3><p>Your iPhone needs one small Shortcut to do the deleting. It takes two minutes, once.</p><Steps /></section>
          ) : (
            <details className="note"><summary style={{ minHeight: 44, cursor: "pointer", fontWeight: 800 }}>First time? Set up the Shortcut</summary><p>If tapping Delete says the Shortcut can&apos;t be found, make it once like this.</p><Steps /></details>
          ))}
        </div>
      </div>
      {!none && (
        <section className="keep" aria-labelledby="iv-keep-h">
          <h2 id="iv-keep-h">Anything you want to keep on it?</h2>
          <p>{waitingOnPhone ? "The list is already made. Press Change the list to pick again." : "Untick the ones you like having in your pocket. They stay on the phone and in Drive."}</p>
          <ul className="bl">
            {(more ? data.safe : data.safe.slice(0, SHOWN)).map((f, i) => {
              const off = keep.includes(f.id);
              return <li key={f.id} className={off ? "stay" : undefined}><Print file={f} i={i} /><label><input type="checkbox" checked={!off} disabled={waitingOnPhone} onChange={(e) => remember(e.target.checked ? keep.filter((x) => x !== f.id) : [...keep, f.id])} />{off ? "Stays on my phone" : "Can come off"}</label></li>;
            })}
          </ul>
          <div className="row">
            {!more && data.safe.length > SHOWN && <button type="button" className="btn line" onClick={() => setMore(true)}>Show all {data.safe.length.toLocaleString()}</button>}
            {keep.length > 0 && !waitingOnPhone && <button type="button" className="btn line" onClick={() => remember([])}>Tick them all again</button>}
          </div>
        </section>
      )}
    </>
  );
}

export function PhonePage() { return <Shell><Phone /></Shell>; }
