"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, type ApiFailure } from "@/lib/images-videos/client";
import { forget, people, type PersonSummary } from "@/lib/images-videos/people";
import type { AlbumView } from "@/lib/images-videos/types";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { Pic, to } from "../shell/parts";
import { renamePerson } from "./rename";

const KEPT = { everywhere: "Their face is remembered, locked in your account.", this_device: "Their face is remembered on this device only.", no: "Only the name is kept. No face is saved." };

export function People({ faces }: { faces: boolean }) {
  const { say, oops, sure } = useKitchen();
  const [list, setList] = useState<{ who: PersonSummary[]; albums: AlbumView[] } | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [who, albums] = await Promise.all([people(), api.get<AlbumView[]>("albums")]);
      const pictured = new Set(albums.map((a) => a.identityId));
      setList({ albums, who: who.filter((p) => p.consent || p.remembered !== "no" || pictured.has(p.identityId)) });
    } catch (e) { setError(asFailure(e, "images-videos/settings/people")); }
  }, []);
  // Asked again when faces go on or off: off wipes what was remembered.
  useEffect(() => { void load(); }, [load, faces]);

  const save = async (p: PersonSummary) => {
    const name = (names[p.identityId] ?? p.name).trim();
    if (!name) return say("Type a name first.");
    if (name === p.name) return say(`It already says ${p.name}.`);
    setBusy(p.identityId);
    try { await renamePerson(p.identityId, p.name, name, list!.albums); await load(); say(`${p.name} is ${name} now, everywhere.`); }
    catch (e) { oops(e, () => void save(p)); } finally { setBusy(null); }
  };
  const drop = async (p: PersonSummary) => {
    if (!(await sure({ title: `Forget ${p.name}'s face?`, text: `Everything Shoebox learned about how ${p.name} looks is wiped, here and in your account. Their photos, albums and name stay. To have it know them again you'd name them again.`, yes: "Forget this face" }))) return;
    setBusy(p.identityId);
    try { await forget(p.identityId); await load(); say(`Forgotten. It won't know ${p.name} next time.`); }
    catch (e) { oops(e, () => void drop(p)); } finally { setBusy(null); }
  };

  if (error) return <><p role="alert">{error.message}</p><div className="row gap"><button className="btn" onClick={() => void load()}>{error.button.label}</button></div></>;
  if (!list) return <p role="status">Getting everybody together…</p>;
  if (!list.who.length) return <><p>Nobody yet. When you tell Shoebox who somebody is, they show up here and you can fix the name or have it forget them.</p><div className="row gap"><Link className="btn line" href={to("who")}>Who is this?</Link></div></>;
  return (
    <MotionConfig reducedMotion="user">
      <ul className="lines ppl">
        <AnimatePresence initial>
          {list.who.map((p, i) => {
            const cover = list.albums.find((a) => a.identityId === p.identityId)?.cover ?? null, v = names[p.identityId] ?? p.name;
            return (
              <motion.li key={p.identityId} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ type: "spring", stiffness: 350, damping: 40, delay: i * 0.08 }}>
                {cover ? <Pic file={cover} alt="" /> : <span className="noprev" aria-hidden="true">{p.name[0]}</span>}
                <form onSubmit={(e) => { e.preventDefault(); void save(p); }}>
                  <input className="field" aria-label={`Name for ${p.name}`} value={v} maxLength={80} onChange={(e) => setNames((n) => ({ ...n, [p.identityId]: e.target.value }))} />
                  <button className="btn line" disabled={busy === p.identityId}>Save</button>
                </form>
                <div className="kept">{KEPT[p.remembered]}{(p.remembered !== "no" || p.consent) && <button className="btn line" disabled={busy === p.identityId} aria-label={`Forget ${p.name}'s face`} onClick={() => void drop(p)}>Forget this face</button>}</div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </MotionConfig>
  );
}
