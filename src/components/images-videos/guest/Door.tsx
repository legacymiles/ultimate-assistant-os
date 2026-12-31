"use client";

import { useState, type ReactNode } from "react";
import { signInWithGoogle } from "@/lib/auth/google";
import type { ApiFailure } from "@/lib/images-videos/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useKitchen } from "../shell/Kitchen";
import { to } from "../shell/parts";
import Link from "next/link";

export function Door({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  return <section className="note door" role="alert"><h2>{title}</h2>{children}<div className="row">{action}</div></section>;
}

/** Out of this account and straight to Google's chooser, then back to the same link. */
export function SwitchAccount({ next, primary = true }: { next: string; primary?: boolean }) {
  const { oops } = useKitchen();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const sb = getSupabaseBrowserClient();
    if (!sb) return window.location.assign(next); // sample mode has no accounts
    setBusy(true);
    try { const { error } = await sb.auth.signOut(); if (error) throw error; await signInWithGoogle(sb, next); } catch (e) { setBusy(false); oops(e, () => void go()); }
  };
  return <button className={`btn${primary ? "" : " line"}`} data-primary={primary || undefined} disabled={busy} onClick={() => void go()}>{busy ? "Opening Google…" : "Switch Google account"}</button>;
}

/** We can't write to the owner for them, so hand over the words to send. */
export function AskAgain({ primary = false }: { primary?: boolean }) {
  const { say } = useKitchen();
  const words = "Hi! The link to my video room doesn't open for me any more. Can you make me a new one?";
  const go = async () => {
    try {
      if (navigator.share) await navigator.share({ text: words });
      else { await navigator.clipboard.writeText(words); say("Message copied. Paste it to whoever sent you the link."); }
    } catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) say(`Send them this: ${words}`); } // no sharing here: show the words instead
  };
  return <button className={`btn${primary ? "" : " line"}`} data-primary={primary || undefined} onClick={() => void go()}>Ask for a new link</button>;
}

const Start = () => <Link className="btn line" href={to("welcome")}>Back to the start</Link>;

/** One plain page per way a link can fail. */
export function BadLink({ error, next, retry }: { error: ApiFailure; next: string; retry: () => void }) {
  const room = error.code === "own_invite" ? /[0-9a-f]{8}-[0-9a-f-]{27}/i.exec(error.button.href ?? "")?.[0] : undefined;
  const does = error.button.action;
  switch (error.code) {
    case "wrong_account": return <Door title="Right link, wrong account" action={<><SwitchAccount next={next} /><AskAgain /></>}><p>{error.message}</p><p>Sign in with that Google account and the room opens.</p></Door>;
    case "own_invite": return <Door title="This one's for your client" action={<Link className="btn" data-primary href={room ? to("room", room) : to("clients")}>Open the room</Link>}><p>You made this link, so it won&apos;t open for you. Copy it from the address bar and send it to them.</p></Door>;
    case "email_unproven": return <Door title="Who are you, though?" action={<SwitchAccount next={next} />}><p>{error.message}</p></Door>;
    case "invite_expired": return <Door title="This link has run out" action={<><AskAgain primary /><Start /></>}><p>Links work for 14 days. Ask whoever sent it for a fresh one.</p></Door>;
    case "invite_used": return <Door title="This link was already used" action={<><SwitchAccount next={to("guest")} /><AskAgain /></>}><p>A link opens a room once. If that was you, sign in with the same Google account and you&apos;re back in.</p></Door>;
    case "invite_revoked": return <Door title="This link was switched off" action={<><AskAgain primary /><Start /></>}><p>Whoever sent it closed it. Ask them if that was a mistake.</p></Door>;
    case "invite_gone": return <Door title="This link doesn't open any more" action={<><AskAgain primary /><SwitchAccount primary={false} next={to("guest")} /><Start /></>}><p>It ran out, was used already, or was switched off. Links work once and for 14 days.</p><p>Ask whoever sent it for a fresh one. Been in before? Sign in with the same Google account and your room is still there.</p></Door>;
    case "not_found": return <Door title="This room isn't open to you" action={<><AskAgain primary /><SwitchAccount primary={false} next={next} /></>}><p>Either the person who runs it took you off the list, or you&apos;re signed in with a different Google account than last time.</p></Door>;
    default:
      if (does === "switch_account") return <Door title="Wrong Google account" action={<><SwitchAccount next={next} /><Start /></>}><p>{error.message}</p></Door>;
      if (does === "ask_new_invite") return <Door title="You need a new link" action={<><AskAgain primary /><Start /></>}><p>{error.message}</p><p>Ask whoever sent it to make you another one.</p></Door>;
      if (does === "dismiss") return <Door title="That can't be done here" action={<Link className="btn" data-primary href={to("welcome")}>{error.button.label}</Link>}><p>{error.message}</p></Door>;
      if (error.button.href) return <Door title="Well, that didn't work" action={<Link className="btn" data-primary href={error.button.href}>{error.button.label}</Link>}><p>{error.message}</p></Door>;
      return <Door title="Well, that didn't work" action={<button className="btn" data-primary onClick={retry}>{error.button.label}</button>}><p>{error.message}</p></Door>;
  }
}
