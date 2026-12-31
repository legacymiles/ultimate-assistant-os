"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useState, type FormEvent } from "react";
import { clock, plural } from "@/lib/images-videos/format";
import type { CommentView, VersionView } from "@/lib/images-videos/types";
import { asFailure } from "../shell/Kitchen";

/** The notes that get a number on the film, in the order they come up. */
export const pinned = (v: VersionView | null) => (v?.comments ?? []).filter((c) => !c.parentId);

const POP = { initial: { scale: 0.6, opacity: 0 }, animate: { scale: 1, opacity: 1 }, exit: { scale: 0.6, opacity: 0 }, transition: { type: "spring", stiffness: 350, damping: 40 } } as const;

/**
 * Notes on the film, for both sides. Each saves for real before it shows up;
 * what was typed stays in the box when a save fails.
 */
export function Notes({ title, version, at, jump, add, done, them, closed }: {
  title: string; version: VersionView | null; at: number; jump: (ms: number) => void;
  add: (body: string, atMs: number, parentId: string | null) => Promise<void>;
  /** Only the owner marks things fixed. */
  done?: (c: CommentView, v: boolean) => Promise<void>;
  /** What to call people: the client's name, or "your editor". */
  them: string;
  /** Why nobody can write here, in plain words. */
  closed?: string | null;
}) {
  const [text, setText] = useState(""), [answer, setAnswer] = useState("");
  const [to, setTo] = useState<string | null>(null);
  const [wrong, setWrong] = useState<{ where: string; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const list = pinned(version);

  const send = async (e: FormEvent, parent: CommentView | null) => {
    e.preventDefault();
    const where = parent?.id ?? "new", body = (parent ? answer : text).trim();
    if (!body) return setWrong({ where, text: "Write something first." });
    setBusy(where); setWrong(null);
    try { await add(body, parent?.atMs ?? at, parent?.id ?? null); if (parent) { setAnswer(""); setTo(null); } else setText(""); }
    catch (err) { setWrong({ where, text: asFailure(err, "images-videos/notes").message }); } finally { setBusy(""); }
  };
  const flip = async (c: CommentView) => { setBusy(c.id); try { await done!(c, !c.done); } finally { setBusy(""); } };
  const by = (c: CommentView) => (c.mine ? "You" : c.by);

  return (
    <section className="note">
      <h2>{title}</h2>
      {!list.length && <p>{version ? "No notes on this version yet." : "Notes land here once there's a version to watch."}</p>}
      <MotionConfig reducedMotion="user">
        <ul className="cm">
          <AnimatePresence>
            {list.map((c, i) => (
              <motion.li layout key={c.id} className={c.done ? "done" : ""} {...POP}>
                <button type="button" className="at" onClick={() => jump(c.atMs)} aria-label={`Note ${i + 1}, ${by(c)} at ${clock(c.atMs)}. Go there in the video`}><i>{i + 1}</i>{by(c)} at {clock(c.atMs)}{c.done ? ", fixed" : ""}</button>
                <span>{c.body}</span>
                {version!.comments.some((r) => r.parentId === c.id) && <ul>{version!.comments.filter((r) => r.parentId === c.id).map((r) => <li key={r.id}><span><b>{by(r)}:</b> {r.body}</span></li>)}</ul>}
                {to === c.id ? (
                  <form className="write" noValidate onSubmit={(e) => void send(e, c)}>
                    <input className="field" autoFocus aria-label={`Answer note ${i + 1}`} placeholder={`Write back to ${c.mine ? them : c.by}`} maxLength={2000} value={answer} aria-invalid={wrong?.where === c.id} onChange={(e) => setAnswer(e.target.value)} />
                    {wrong?.where === c.id && <span className="wrong" role="alert">{wrong.text}</span>}
                    <div className="row"><button className="btn" disabled={busy === c.id}>{busy === c.id ? "Sending…" : "Send it"}</button><button type="button" className="btn line" onClick={() => setTo(null)}>Never mind</button></div>
                  </form>
                ) : (
                  <div className="row">
                    {done && <button type="button" className="btn line" disabled={busy === c.id} aria-label={`${c.done ? "Open note" : "Mark note"} ${i + 1} ${c.done ? "again" : "as fixed"}`} onClick={() => void flip(c)}>{c.done ? "Open it again" : "Mark as fixed"}</button>}
                    {!closed && <button type="button" className="btn line" aria-label={`Write back on note ${i + 1}`} onClick={() => { setTo(c.id); setAnswer(""); setWrong(null); }}>Write back</button>}
                  </div>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </MotionConfig>
      {version && (closed ? <p>{closed}</p> : (
        <form className="write" noValidate onSubmit={(e) => void send(e, null)}>
          <label htmlFor="nn">Pin a note where it&apos;s paused, at {clock(at)}</label>
          <input id="nn" className="field" placeholder="Hold this shot longer" maxLength={2000} value={text} aria-invalid={wrong?.where === "new"} onChange={(e) => setText(e.target.value)} />
          {wrong?.where === "new" && <span className="wrong" role="alert">{wrong.text}</span>}
          <div className="row"><button className="btn" disabled={busy === "new"}>{busy === "new" ? "Pinning…" : "Pin it"}</button>{list.length > 0 && <span>{plural(list.filter((c) => !c.done).length, "note")} still open</span>}</div>
        </form>
      ))}
    </section>
  );
}
