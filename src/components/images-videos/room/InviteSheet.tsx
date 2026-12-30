"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/images-videos/client";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Sheet } from "./Sheet";

/** Make a private link. It is shown once, and nobody is emailed: you send it. */
export function InviteSheet({ open, roomId, name, onClose, made }: { open: boolean; roomId: string; name: string; onClose: () => void; made: () => void }) {
  const { say } = useKitchen();
  const [email, setEmail] = useState(""), [role, setRole] = useState("reviewer");
  const [link, setLink] = useState<string | null>(null), [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!open) { setEmail(""); setLink(null); setWrong(null); } }, [open]);

  const make = async () => {
    const to = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(to)) return setWrong("Type the email they use to sign in with Google.");
    setBusy(true); setWrong(null);
    try { const r = await api.post<{ link: string }>(`rooms/${roomId}/invites`, { email: to, role }); setLink(new URL(r.link, window.location.origin).href); made(); }
    catch (e) { setWrong(asFailure(e, "images-videos/rooms/invite").message); } finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link!); say("Link copied. Now paste it in a text or an email to them."); }
    catch { box.current?.focus(); box.current?.select(); say("Your browser wouldn't copy it. It's selected, so copy it yourself."); } // refused clipboard: the link is right there
  };
  const share = async () => {
    try { await navigator.share({ title: `${name}'s video room`, url: link! }); }
    catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) await copy(); } // closing the share sheet is a choice
  };
  return (
    <Sheet open={open} title={link ? "Here's their private link" : `Invite somebody to ${name}'s room`} onClose={onClose}>
      {link ? (
        <>
          <p>This is the only time you&apos;ll see it. Nothing has been emailed, so copy it now and send it to {email.trim()} yourself. It works for 14 days, once, and only for that Google account.</p>
          <textarea ref={box} className="link" readOnly rows={4} value={link} aria-label="Their private link" onFocus={(e) => e.target.select()} />
          <div className="row" style={{ marginTop: 18 }}><button className="btn" autoFocus onClick={() => void copy()}>Copy the link</button>{"share" in navigator && <button className="btn line" onClick={() => void share()}>Share it</button>}<button className="btn line" onClick={onClose}>I&apos;ve got it</button></div>
        </>
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); void make(); }}>
          <p><label htmlFor="ie">Their Google email</label><input id="ie" className="field" type="email" inputMode="email" autoComplete="off" autoFocus placeholder="nova@example.com" value={email} aria-invalid={!!wrong} onChange={(e) => { setEmail(e.target.value); setWrong(null); }} />{wrong && <span className="wrong" role="alert">{wrong}</span>}</p>
          <p><label htmlFor="ir">They can</label><select id="ir" className="field" value={role} onChange={(e) => setRole(e.target.value)}><option value="reviewer">Watch, write notes and approve</option><option value="viewer">Only watch</option></select></p>
          <p>You get a link to send them yourself. A new link for the same email switches the old one off.</p>
          <div className="row"><button className="btn" disabled={busy}>{busy ? "Making it…" : "Make the link"}</button><button type="button" className="btn line" onClick={onClose}>Never mind</button></div>
        </form>
      )}
    </Sheet>
  );
}
