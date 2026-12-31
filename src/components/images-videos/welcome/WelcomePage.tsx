"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useKitchen } from "../shell/Kitchen";
import { Blanks, Oops, Rail, to } from "../shell/parts";
import { Shell } from "../shell/Shell";
import { SignIn } from "../shell/SignIn";
import { FaceConsent } from "../who/FaceConsent";
import "./welcome.css";

const TOSS: [string, number, number, number][] = [["grandpa-3", 2, 4, -8], ["kid-5", 50, 0, 7], ["brandy-6", 27, 30, -3], ["lake", 0, 48, 5], ["kid-2", 54, 46, -6]];
const CONNECT = "/api/images-videos/drive/connect?back=welcome";
/** What Google (or our own sign-in step) came back with. */
const DRIVE_SAID: Record<string, string> = {
  ok: "Your Drive is connected.",
  cancelled: "Google didn't give us a place to save. Nothing was changed, so try again when you're ready.",
  no_permission: "Google didn't give us a place to save. On Google's page, leave the Drive box ticked.",
  no_refresh: "Google only let us in for an hour, so we said no. Try again and approve it once more.",
  expired: "That took a while, so we started over to be safe. Try again.",
  not_set_up: "Google Drive isn't switched on for this site yet.",
  google_error: "Google had a hiccup. Try again in a minute.",
};
const NO_FACES = "iv-faces-asked:v1", LATER_DRIVE = "iv-drive-later:v1";
const noted = (k: string) => { try { return localStorage.getItem(k) === "1"; } catch { return false; /* storage is blocked: just ask again */ } };
const note = (k: string) => { try { localStorage.setItem(k, "1"); } catch { /* storage is blocked: it is asked again next time */ } };

/** Signed in with the wrong Google account: sign out, then come back to the first step. */
function OtherAccount() {
  const { oops } = useKitchen();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const out = await getSupabaseBrowserClient()?.auth.signOut();
      if (out?.error) throw out.error;
      window.location.assign(to("welcome"));
    } catch (e) { setBusy(false); oops(e, () => void go()); }
  };
  return <div className="row"><button type="button" className="btn" data-primary disabled={busy} onClick={() => void go()}>{busy ? "Signing you out…" : "Use a different account"}</button></div>;
}

export function WelcomePage() {
  return <Shell cloth="gingham" open><Welcome /></Shell>;
}

function Welcome() {
  const { me, meError, refreshMe, say } = useKitchen();
  const router = useRouter();
  const back = useSearchParams()?.get("drive") ?? null;
  const [asked, setAsked] = useState(false);
  const [later, setLater] = useState(false);
  useEffect(() => { setAsked(noted(NO_FACES)); setLater(noted(LATER_DRIVE)); }, []);

  const holder = me?.role === "holder";
  const drive = holder && me.counts.drives > 0;
  const faces = holder && (!!me.settings?.faceGrouping || asked);
  const photos = holder && me.counts.files > 0;
  const skipDrive = holder && !drive && (later || !me.ready.drive);
  const at = !holder ? 0 : !drive && !skipDrive ? 1 : !faces ? 2 : 3;
  const steps = [
    { t: "Sign in with Google", ok: holder },
    { t: "Connect your Drive", ok: drive, skip: holder && !me.ready.drive ? "not switched on yet" : skipDrive ? "later" : "" },
    { t: "Decide about faces", ok: faces },
    { t: "Bring in your photos", ok: photos },
  ];

  let act: React.ReactNode;
  if (meError && !me) act = <Oops error={meError} retry={() => void refreshMe()} />;
  else if (!me) act = <Blanks n={1} />;
  else if (me.role === "stranger") act = (
    <section className="note"><h2>Invite only</h2><p>You&apos;re signed in as {me.email ?? "somebody we don't know yet"}, and this shoebox is private. Ask the person who sent you for a link, and check they used this email.</p><OtherAccount /></section>
  );
  else if (me.role === "guest") act = (
    <section className="note"><h2>Your room is ready</h2><p>{me.rooms.length ? "Your videos and notes are waiting." : "You had a room here, and it has been closed. Ask the person who invited you."}</p>
      {me.rooms.length > 0 && <div className="row">{me.rooms.map((r, i) => <Link key={r.id} className="btn" data-primary={i ? undefined : true} href={to("guest", r.id)}>Open {r.name}</Link>)}</div>}
    </section>
  );
  else if (at === 0) act = <div className="row"><SignIn next={to("welcome")} /><Link className="btn line" href={to("table")}>Look at the table first</Link></div>;
  else if (at === 1) act = (
    <>
      <p className="why">Google will ask you to say yes. We can only see the files we put there, nothing else in your Drive.</p>
      <div className="row"><a className="btn" data-primary href={CONNECT}>Connect my Drive</a><button type="button" className="btn line" onClick={() => { note(LATER_DRIVE); setLater(true); }}>Do this later</button><Link className="back" href={to("table")}>Look at the table first</Link></div>
    </>
  );
  else if (at === 2) act = null;
  else act = <div className="row"><Link className="btn" data-primary href={to("add")}>Bring in my photos</Link><Link className="btn line" href={to("table")}>Look at the table first</Link>{!drive && me.ready.drive && <a className="btn line" href={CONNECT}>Connect my Drive</a>}</div>;

  return (
    <>
      <div className="w">
        <div>
          <h1>Tip out the shoebox</h1>
          <p className="lead">A thousand photos off your phone, sorted into piles by who&apos;s in them. Keep the good ones. They live safe in your own Google Drive.</p>
          {back && <p className="told" role="status">{DRIVE_SAID[back] ?? "The Drive didn't connect this time. Nothing was lost, so try again."}</p>}
          {me?.role !== "stranger" && me?.role !== "guest" && (
            <ol className="stepsw">
              {steps.map((s, i) => <li key={s.t} className={`step${s.ok ? " ok" : ""}`} aria-current={me && i === at ? "step" : undefined}><i>{i + 1}</i>{s.t}{s.ok ? ", done" : s.skip ? `, ${s.skip}` : ""}</li>)}
            </ol>
          )}
          {holder && !me.ready.drive && !drive && <p className="why">Google Drive isn&apos;t switched on for this site yet. You can sort everything now, and your originals wait on this device until it is.</p>}
          {act}
          {at === 2 && holder && <Link className="back" href={to("table")}>Look at the table first</Link>}
        </div>
        {at === 2 && holder ? (
          <div data-standout data-component="port of @aceternity/draggable-card"><FaceConsent onAnswer={(yes) => { note(NO_FACES); setAsked(true); say(yes ? "Faces are on. New photos will sort by who's in them." : "Okay. By kind and date it is. Settings can change that."); if (drive) router.push(to("add")); }} /></div>
        ) : <Mess />}
      </div>
      <Rail page="welcome" items={[
        { title: "It learns names", line: "Tell it once: that's Brandy", href: to("who") },
        { title: "It never fills up", line: "One Drive full, on to the next", href: to("storage") },
        { title: "Clients get rooms", line: "Private, with notes on the film", href: to("clients") },
      ]} />
    </>
  );
}

/** Prints tossed on the table. They are only decoration, and they can be pushed around. */
function Mess() {
  return (
    <div className="mess" data-standout data-component="port of @aceternity/draggable-card" aria-hidden="true">
      {TOSS.map(([p, x, y, a], i) => <Loose key={p} style={{ "--a": `${a}deg`, "--i": i, left: `${x}%`, top: `${y}%` } as CSSProperties} src={`/images-videos/sample/${p}.jpg`} />)}
    </div>
  );
}
let front = 5;
function Loose({ src, style }: { src: string; style: CSSProperties }) {
  const [at, setAt] = useState({ x: 0, y: 0, z: 0 });
  const [grip, setGrip] = useState<{ x: number; y: number } | null>(null);
  return (
    <div className={`print${grip ? " held" : ""}`} style={{ ...style, translate: `${at.x}px ${at.y}px`, zIndex: at.z || undefined }}
      onPointerDown={(e) => { if (e.pointerType === "touch") return; e.currentTarget.setPointerCapture(e.pointerId); setGrip({ x: e.clientX - at.x, y: e.clientY - at.y }); setAt((v) => ({ ...v, z: ++front })); }}
      onPointerMove={(e) => { if (grip) setAt((v) => ({ ...v, x: e.clientX - grip.x, y: e.clientY - grip.y })); }}
      onPointerUp={() => setGrip(null)} onPointerCancel={() => setGrip(null)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- invented family, only here for the look */}
      <img src={src} alt="" draggable={false} />
    </div>
  );
}
