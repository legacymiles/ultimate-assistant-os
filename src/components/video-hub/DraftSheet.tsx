"use client";

// ---------------------------------------------------------------------------
// One planned video, end to end: its words, its video, when it goes out and
// where. The planner and the library both open it. Words save as you type;
// anything that touches the posting queue goes through planMoves.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { blocker } from "@/components/social-personas/schedule";
import { useBoardState } from "@/components/social-personas/useBoard";
import { localDay } from "@/lib/social-personas/logic";
import { bestHour, captionFor, nextBestSlot, parseHashtags } from "@/lib/social-personas/studio";
import { CAPTION_LIMIT, PLATFORM_NAME, UPLOAD_URL, type Account, type Draft, type Persona } from "@/lib/social-personas/types";
import { itemById } from "@/lib/video-hub/catalog";
import { loadDeck, useHub } from "@/lib/video-hub/client";
import { localIso } from "@/lib/video-hub/jarvis";
import { videoViews } from "@/lib/video-hub/library";
import { deckPrompt, duplicatesOf, PLAN_STATUSES, planStatusOf, type PlanStatus } from "@/lib/video-hub/plan";
import type { Recipe, VideoRecord } from "@/lib/video-hub/types";
import { Icon } from "../icons";
import { deleteDraft, dropVideo, editDraft, entryState, isSent, liveDraft, markPosted, moveChannel, putVideo, refreshQueue, schedule, setAccount, setStatus, tell, undoPosted, unschedule, type Said } from "./planMoves";
import { Btn, Empty, Field, hueStyle, Poster, Sheet, clock, dayText, type Flash, type PageProps } from "./ui";
import "./planner.css";

export interface DraftSheetProps {
  personaId: string;
  draftId: string;
  flash: Flash;
  go: PageProps["go"];
  onClose: () => void;
  /** What it was opened to answer: a time, or "I posted this myself". */
  ask?: "time" | "posted";
}

interface Words {
  title: string;
  hook: string;
  caption: string;
  notes: string;
  tags: string;
}

const wordsOf = (d: Draft): Words => ({ title: d.title, hook: d.hook, caption: d.caption, notes: d.notes, tags: d.hashtags.map((t) => `#${t}`).join(" ") });
const patchOf = (w: Words): Partial<Draft> => ({ title: w.title, hook: w.hook, caption: w.caption, notes: w.notes, hashtags: parseHashtags(w.tags) });
/** The part of the words that the posting queue already holds a copy of. */
const queuedText = (d: Draft) => JSON.stringify([d.title, d.caption, d.hashtags]);
const isQueued = (d: Draft) => d.results.some((r) => r.status === "queued");

const pad = (n: number) => String(n).padStart(2, "0");
const dateOf = (iso: string) => localDay(new Date(iso));
const timeOf = (iso: string) => `${pad(new Date(iso).getHours())}:${pad(new Date(iso).getMinutes())}`;

export function DraftSheet(props: DraftSheetProps) {
  const { board, loaded } = useBoardState();
  const hit = useMemo(() => {
    const p = board.personas.find((x) => x.id === props.personaId && x.drafts.some((d) => d.id === props.draftId)) ?? board.personas.find((x) => x.drafts.some((d) => d.id === props.draftId));
    const draft = p?.drafts.find((d) => d.id === props.draftId);
    return p && draft ? { persona: p, draft } : null;
  }, [board, props.personaId, props.draftId]);
  if (!hit) {
    return (
      <Sheet title="Planned video" onClose={props.onClose}>
        {loaded ? <Empty title="This video isn't in the planner any more">It was deleted, here or on another device.</Empty> : <span className="vh-skel pl-skel-line" />}
      </Sheet>
    );
  }
  return <Editor key={props.draftId} {...props} persona={hit.persona} draft={hit.draft} personas={board.personas} />;
}

function Editor({ persona, draft, personas, draftId, flash, go, onClose, ask }: DraftSheetProps & { persona: Persona; draft: Draft; personas: Persona[] }) {
  const { board } = useBoardState();
  const imported = useHub((s) => s.registry.imported);
  const videos = useHub((s) => s.videos);
  const storage = useHub((s) => s.storage);
  const [w, setW] = useState<Words>(() => wordsOf(draft));
  const [busy, setBusy] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [sure, setSure] = useState<"delete" | "move" | null>(null);
  const [target, setTarget] = useState("");
  const [posted, setPosted] = useState(ask === "posted");
  const when = useRef<HTMLInputElement>(null);
  const postedAt = useRef<HTMLDivElement>(null);

  // --- words: saved as you type, and re-sent to the queue once on the way out ---
  const words = useRef(w);
  words.current = w;
  const dirty = useRef(false);
  const touched = useRef(false);
  const sentText = useRef(queuedText(draft));
  const flashRef = useRef(flash);
  flashRef.current = flash;

  const flush = () => {
    if (!dirty.current) return;
    dirty.current = false;
    editDraft(draftId, patchOf(words.current));
  };
  const type = (patch: Partial<Words>) => {
    dirty.current = true;
    touched.current = true;
    setW((x) => ({ ...x, ...patch }));
  };
  useEffect(() => {
    if (!dirty.current) return;
    const t = window.setTimeout(flush, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w]);
  // Changed somewhere else (Jarvis, another device) while this is open and untouched.
  useEffect(() => {
    if (!touched.current) setW(wordsOf(draft));
  }, [draft]);
  useEffect(
    () => () => {
      flush();
      const now = liveDraft(draftId)?.draft;
      if (now && isQueued(now) && queuedText(now) !== sentText.current) {
        sentText.current = queuedText(now);
        void refreshQueue(draftId).then((r) => r && !r.ok && flashRef.current(`The new wording didn't reach the posting queue. ${r.text}`, true));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** Run a change that may go to the server, with the words saved before it and kept after it. */
  const run = async <T extends Said | null>(key: string, fn: () => Promise<T>): Promise<T | null> => {
    if (busy) return null;
    flush();
    setBusy(key);
    const r = await fn().catch((e: unknown) => ({ ok: false, text: e instanceof Error ? e.message : "That didn't go through. Try again." }) as NonNullable<T>);
    // The queue hands back a copy of the draft from when it was asked; anything typed since wins.
    if (touched.current) editDraft(draftId, patchOf(words.current));
    setBusy(null);
    tell(flashRef.current, r);
    return r;
  };

  // --- when ---------------------------------------------------------------------
  const [date, setDate] = useState(draft.scheduledAt ? dateOf(draft.scheduledAt) : "");
  const [time, setTime] = useState(draft.scheduledAt ? timeOf(draft.scheduledAt) : `${pad(bestHour(persona.posts) ?? 18)}:00`);
  useEffect(() => {
    if (!draft.scheduledAt) return setDate("");
    setDate(dateOf(draft.scheduledAt));
    setTime(timeOf(draft.scheduledAt));
  }, [draft.scheduledAt]);
  useEffect(() => {
    if (ask === "time") when.current?.focus();
    if (ask === "posted") postedAt.current?.scrollIntoView({ block: "center" });
  }, [ask]);

  const chosen = date && time ? localIso(date, time) : null;
  const same = Boolean(chosen && draft.scheduledAt && Date.parse(chosen) === Date.parse(draft.scheduledAt));
  const past = Boolean(chosen && Date.parse(chosen) < Date.now() - 60_000);
  const done = draft.stage === "posted";
  const status = planStatusOf(draft);
  const state = entryState(persona, draft);

  const dups = useMemo(() => (done ? [] : duplicatesOf(board, persona.id, { ...draft, title: w.title })), [board, persona.id, draft, w.title, done]);
  const video = draft.videoId ? videos.find((v) => v.id === draft.videoId) : undefined;
  const others = personas.filter((p) => p.id !== persona.id);
  const stuck = isSent(draft) || done;
  const waiting = isQueued(draft);

  const pickStatus = async (s: PlanStatus) => {
    const r = await run("status", () => setStatus(draftId, s));
    if (r?.ask === "time") when.current?.focus();
    if (r?.ask === "posted") {
      setPosted(true);
      window.setTimeout(() => postedAt.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 40);
    }
  };

  const openDeck = () => {
    flush();
    const recipe: Recipe = draft.recipe ?? { skills: [] };
    loadDeck({ recipe, prompt: deckPrompt({ title: w.title, hook: w.hook, notes: w.notes, beats: draft.outline }), channelId: persona.id, draftId, ...(draft.hubIdeaId ? { ideaId: draft.hubIdeaId } : {}) });
    onClose();
    go("home");
  };

  const names = (ids: (string | undefined)[]) => ids.filter((x): x is string => Boolean(x)).map((id) => itemById(id, imported)?.name ?? "Something no longer in the registry");
  const recipeRows = [
    { k: "Workflow", v: names([draft.recipe?.workflow]) },
    { k: "Style", v: names([draft.recipe?.style]) },
    { k: "Skills", v: names(draft.recipe?.skills ?? []) },
  ].filter((r) => r.v.length);

  return (
    <Sheet
      title={w.title || "Untitled video"}
      onClose={onClose}
      wide
      footer={
        sure === "delete" ? (
          <div className="pl-sure" role="alert">
            <p>{`Delete this planned video${waiting ? " and cancel its scheduled posts" : ""}? ${video ? "The video itself stays in the library." : ""}`}</p>
            <Btn
              tone="bad"
              disabled={Boolean(busy)}
              onClick={() =>
                void run("delete", async () => {
                  const r = await deleteDraft(draftId);
                  if (r.ok) onClose();
                  return r;
                })
              }
            >
              {busy === "delete" ? "Deleting" : "Delete it"}
            </Btn>
            <Btn onClick={() => setSure(null)}>Keep it</Btn>
          </div>
        ) : (
          <>
            <Btn tone="ghost" onClick={() => setSure("delete")}>
              <Icon.Trash width={14} height={14} /> Delete
            </Btn>
            <span className="pl-grow" />
            <Btn onClick={openDeck}>
              <Icon.Sparkles width={14} height={14} /> Open in the deck
            </Btn>
            <Btn tone="hot" onClick={onClose}>
              Done
            </Btn>
          </>
        )
      }
    >
      <div className="pl-strip" style={hueStyle(persona.hue)}>
        <span className="pl-strip-ch">
          <i aria-hidden />
          {persona.name}
        </span>
        <span className={`pl-tone is-${state.tone || "plain"}`} aria-live="polite">
          {state.text}
        </span>
        <label className="pl-strip-st">
          <span>Status</span>
          <select className="vh-input" value={status} disabled={done || Boolean(busy)} onChange={(e) => void pickStatus(e.target.value as PlanStatus)}>
            {PLAN_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {dups.map((d) => (
        <p key={`${d.draftId}${d.level}`} className={`vh-note ${d.level === "block" ? "is-bad" : ""}`} role={d.level === "block" ? "alert" : undefined}>
          {d.text}
          {d.level === "block" && " It can't be scheduled while that one stands."}
        </p>
      ))}

      <div className="pl-ed">
        <div className="pl-col">
          <Field label="Title">
            <input className="vh-input" value={w.title} maxLength={120} placeholder="What is this video?" onChange={(e) => type({ title: e.target.value })} />
          </Field>
          <Field label="Hook" hint="The first second, word for word.">
            <input className="vh-input" value={w.hook} maxLength={240} onChange={(e) => type({ hook: e.target.value })} />
          </Field>
          <Field label="Caption">
            <textarea className="vh-input" rows={4} value={w.caption} placeholder="The words under the video. Left empty, the title is used." onChange={(e) => type({ caption: e.target.value })} />
          </Field>
          <Limits draft={{ ...draft, ...patchOf(w) }} persona={persona} />
          <Field label="Hashtags">
            <input className="vh-input" value={w.tags} placeholder="#shortfilm #drama" onChange={(e) => type({ tags: e.target.value })} />
          </Field>
          <Field label="Notes" hint="Only you see these. They go to the deck with the title.">
            <textarea className="vh-input" rows={4} value={w.notes} onChange={(e) => type({ notes: e.target.value })} />
          </Field>

          <section className="pl-part">
            <h3>Made with</h3>
            {recipeRows.length ? (
              <dl className="pl-dl">
                {recipeRows.map((r) => (
                  <div key={r.k}>
                    <dt>{r.k}</dt>
                    <dd>{r.v.join(", ")}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="vh-mut">Nothing chosen yet. Open it in the deck to pick a workflow and a style.</p>
            )}
          </section>
        </div>

        <div className="pl-col">
          <section className="pl-part">
            <h3>Video</h3>
            {video || draft.media ? (
              <div className="pl-vid">
                {video ? <Poster video={video} className="pl-vid-p" /> : <span className="vh-poster pl-vid-p" aria-hidden><Icon.Film width={20} height={20} /></span>}
                <span className="pl-vid-t">
                  <b>{video?.title ?? draft.media?.name}</b>
                  {!video && <small>{draft.videoId ? "No longer in the library" : "Added in Content Creator Studio"}</small>}
                  {video && (
                    <button type="button" className="pl-link" onClick={() => { onClose(); go("library", video.id); }}>
                      Open in the library
                    </button>
                  )}
                </span>
              </div>
            ) : (
              <p className="vh-mut">No video yet.</p>
            )}
            {!done && (
              <div className="vh-row">
                <Btn size="sm" aria-expanded={picking} disabled={Boolean(busy)} onClick={() => setPicking((x) => !x)}>
                  {picking ? "Close the list" : video || draft.media ? "Use another" : "Pick from the library"}
                </Btn>
                {(video || draft.media) && (
                  <Btn size="sm" tone="ghost" disabled={Boolean(busy)} onClick={() => void run("video", () => dropVideo(draftId))}>
                    Take it off
                  </Btn>
                )}
              </div>
            )}
            {picking && !done && (
              <VideoPicker
                current={draft.videoId}
                busy={busy === "video"}
                onPick={async (v) => {
                  const r = await run("video", () => putVideo(v, draftId));
                  if (r?.ok) setPicking(false);
                }}
              />
            )}
          </section>

          <section className="pl-part">
            <h3>When</h3>
            {done ? (
              <p className="vh-mut">{draft.scheduledAt ? `Planned for ${dayText(draft.scheduledAt)}, ${clock(draft.scheduledAt)}. It's published.` : "It's published."}</p>
            ) : (
              <>
                <div className="pl-when">
                  <label>
                    <span className="vh-field-l">Day</span>
                    <input ref={when} type="date" className="vh-input" min={localDay()} value={date} onChange={(e) => setDate(e.target.value)} />
                  </label>
                  <label>
                    <span className="vh-field-l">Time</span>
                    <input type="time" className="vh-input" value={time} onChange={(e) => setTime(e.target.value)} />
                  </label>
                </div>
                {past && !same && <p className="pl-err">That time has already passed. Pick a later one.</p>}
                <div className="vh-row">
                  <Btn size="sm" tone={chosen && !same && !past ? "hot" : "plain"} disabled={!chosen || same || past || Boolean(busy)} onClick={() => chosen && void run("time", () => schedule(draftId, chosen))}>
                    {busy === "time" ? "Saving" : draft.scheduledAt ? "Move it" : "Put it on the calendar"}
                  </Btn>
                  <Btn
                    size="sm"
                    disabled={Boolean(busy)}
                    onClick={() => {
                      const at = nextBestSlot({ ...persona, drafts: persona.drafts.filter((d) => d.id !== draftId) });
                      setDate(dateOf(at));
                      setTime(timeOf(at));
                    }}
                  >
                    <Icon.Clock width={13} height={13} /> Next good time
                  </Btn>
                  {draft.scheduledAt && (
                    <Btn size="sm" tone="ghost" disabled={Boolean(busy)} onClick={() => void run("time", () => unschedule(draftId))}>
                      Take it off the calendar
                    </Btn>
                  )}
                </div>
              </>
            )}
          </section>

          <section className="pl-part">
            <h3>Where it posts</h3>
            {persona.accounts.length === 0 ? (
              <p className="vh-mut">
                {persona.name} has no accounts yet. <a href="/apps/personas-studio">Add one in Content Creator Studio</a>.
              </p>
            ) : (
              <ul className="pl-accts">
                {persona.accounts.map((a) => (
                  <AccountRow key={a.id} a={a} persona={persona} draft={{ ...draft, ...patchOf(w) }} busy={busy} flash={flash} onToggle={(on) => void run(`acc:${a.id}`, () => setAccount(draftId, a.id, on))} onUndo={() => undoPosted(draftId, a.id)} />
                ))}
              </ul>
            )}
            {!storage && draft.media && persona.accounts.some((a) => draft.accountIds.includes(a.id) && !blocker(persona, draft, a.id)) && (
              <p className="vh-note">This site has no cloud storage for videos, so auto-post can't hand this one over. Set SUPABASE_SERVICE_ROLE_KEY to turn it on.</p>
            )}
            {!done && persona.accounts.length > 0 && (
              <div ref={postedAt}>
                {posted ? (
                  <PostedPanel draft={draft} persona={persona} busy={busy === "posted"} onCancel={() => setPosted(false)} onDone={async (links) => {
                    const r = await run("posted", () => markPosted(draftId, links));
                    if (r?.ok) setPosted(false);
                  }} />
                ) : (
                  <Btn size="sm" onClick={() => setPosted(true)}>
                    <Icon.Check width={13} height={13} /> I posted this myself
                  </Btn>
                )}
              </div>
            )}
          </section>

          {others.length > 0 && !stuck && (
            <section className="pl-part">
              <h3>Move to another channel</h3>
              {sure === "move" && target ? (
                <div className="pl-sure" role="alert">
                  <p>{`${waiting ? "Its scheduled posts here are cancelled, and it" : "It"} goes to ${others.find((p) => p.id === target)?.name ?? "that channel"} with that channel's own accounts.`}</p>
                  <Btn
                    size="sm"
                    tone="hot"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      void run("move", async () => {
                        const r = await moveChannel(draftId, target);
                        setSure(null);
                        if (r.ok) setTarget("");
                        return r;
                      })
                    }
                  >
                    {busy === "move" ? "Moving" : "Move it"}
                  </Btn>
                  <Btn size="sm" onClick={() => setSure(null)}>
                    Leave it here
                  </Btn>
                </div>
              ) : (
                <div className="pl-move">
                  <select className="vh-input" aria-label="Channel to move it to" value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">Pick a channel</option>
                    {others.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <Btn size="sm" disabled={!target || Boolean(busy)} onClick={() => setSure("move")}>
                    Move
                  </Btn>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** Caption length against each platform it goes to. */
function Limits({ draft, persona }: { draft: Draft; persona: Persona }) {
  const platforms = [...new Set(draft.accountIds.map((id) => persona.accounts.find((a) => a.id === id)?.platform).filter((x): x is Account["platform"] => Boolean(x)))];
  if (!platforms.length) return null;
  return (
    <p className="pl-limits">
      {platforms.map((pl) => {
        const over = (draft.caption || draft.title).trim().length > CAPTION_LIMIT[pl];
        return (
          <span key={pl} className={over ? "is-over" : ""}>
            {PLATFORM_NAME[pl]} <b className="vh-num">{captionFor(draft, pl).length}</b> of {CAPTION_LIMIT[pl].toLocaleString()}
            {over ? ", cut short" : ""}
          </span>
        );
      })}
    </p>
  );
}

const RESULT: Record<Draft["results"][number]["status"], { text: string; tone: string }> = {
  queued: { text: "Waiting to post", tone: "ok" },
  publishing: { text: "Posting now", tone: "live" },
  posted: { text: "Posted", tone: "ok" },
  inbox: { text: "In your TikTok inbox, post it with one tap", tone: "ok" },
  manual: { text: "You posted this yourself", tone: "ok" },
  failed: { text: "Didn't post", tone: "bad" },
};

function AccountRow({ a, persona, draft, busy, flash, onToggle, onUndo }: { a: Account; persona: Persona; draft: Draft; busy: string | null; flash: Flash; onToggle: (on: boolean) => void; onUndo: () => void }) {
  const on = draft.accountIds.includes(a.id);
  const res = draft.results.find((r) => r.accountId === a.id);
  const sent = res && (res.status === "posted" || res.status === "inbox" || res.status === "manual" || res.status === "publishing");
  const why = blocker(persona, draft, a.id);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(captionFor(draft, a.platform));
      flash(`Caption copied. Paste it into ${PLATFORM_NAME[a.platform]}, then press "I posted this myself".`);
    } catch {
      flash("The clipboard is blocked here. Copy the caption from the box instead.", true);
    }
    window.open(UPLOAD_URL[a.platform], "_blank", "noopener");
  };
  return (
    <li className={on ? "is-on" : ""}>
      <label className="pl-acct">
        <input type="checkbox" checked={on} disabled={Boolean(busy) || Boolean(sent) || draft.stage === "posted"} onChange={(e) => onToggle(e.target.checked)} />
        <span className="pl-acct-n">
          <b>{PLATFORM_NAME[a.platform]}</b>
          <span>{a.handle ? `@${a.handle.replace(/^@/, "")}` : "No username saved"}</span>
        </span>
        {busy === `acc:${a.id}` && <span className="vh-spin" aria-label="Saving" />}
      </label>
      <div className="pl-acct-s">
        {res ? (
          <span className={`pl-tone is-${RESULT[res.status].tone}`}>{RESULT[res.status].text}</span>
        ) : why === null ? (
          <span className="pl-tone is-ok">{a.platform === "tiktok" ? "TikTok: lands in your TikTok inbox to post with one tap" : "Posts by itself"}</span>
        ) : why === "reminder" ? (
          <span className="pl-tone is-plain">Reminder only</span>
        ) : why === "add a video" ? (
          <span className="pl-tone is-warn">Add a video</span>
        ) : (
          <a className="pl-tone is-warn" href="/apps/personas-studio">
            {why === "reconnect for auto-post" ? "Reconnect to auto-post" : "Connect to auto-post"}
          </a>
        )}
        {res?.url && (
          <a href={res.url} target="_blank" rel="noreferrer" className="pl-link">
            View post
          </a>
        )}
        {res?.status === "manual" && (
          <button type="button" className="pl-link" onClick={onUndo}>
            Undo
          </button>
        )}
        {on && !sent && why !== null && (
          <button type="button" className="pl-link" onClick={() => void copy()}>
            Copy caption and open {PLATFORM_NAME[a.platform]}
          </button>
        )}
      </div>
      {res?.error && <p className={res.status === "failed" ? "pl-err" : "vh-mut"}>{res.status === "failed" ? `${res.error} Pick a new time to try again.` : res.error}</p>}
    </li>
  );
}

function PostedPanel({ draft, persona, busy, onCancel, onDone }: { draft: Draft; persona: Persona; busy: boolean; onCancel: () => void; onDone: (links: Record<string, string>) => void }) {
  const open = persona.accounts.filter((a) => !draft.results.some((r) => r.accountId === a.id && (r.status === "posted" || r.status === "inbox" || r.status === "manual" || r.status === "publishing")));
  const [on, setOn] = useState<string[]>(() => open.filter((a) => draft.accountIds.includes(a.id)).map((a) => a.id));
  const [links, setLinks] = useState<Record<string, string>>({});
  if (!open.length) return <p className="vh-mut">Every account already has a result.</p>;
  return (
    <div className="pl-posted">
      <p>Where did you post it? A link makes it count in Analytics. Anything still waiting for these accounts is cancelled, so it never goes out twice.</p>
      {open.map((a) => {
        const picked = on.includes(a.id);
        return (
          <div key={a.id} className="pl-posted-r">
            <label>
              <input type="checkbox" checked={picked} onChange={(e) => setOn((x) => (e.target.checked ? [...x, a.id] : x.filter((i) => i !== a.id)))} /> {PLATFORM_NAME[a.platform]}
            </label>
            <input className="vh-input" type="url" inputMode="url" disabled={!picked} placeholder="Post link (optional)" aria-label={`${PLATFORM_NAME[a.platform]} post link`} value={links[a.id] ?? ""} onChange={(e) => setLinks((x) => ({ ...x, [a.id]: e.target.value }))} />
          </div>
        );
      })}
      <div className="vh-row">
        <Btn size="sm" tone="hot" disabled={busy || !on.length} onClick={() => onDone(Object.fromEntries(on.filter((id) => open.some((a) => a.id === id)).map((id) => [id, links[id] ?? ""])))}>
          {busy ? "Saving" : "Mark as posted"}
        </Btn>
        <Btn size="sm" tone="ghost" onClick={onCancel}>
          Cancel
        </Btn>
      </div>
    </div>
  );
}

const PICK_LIMIT = 30;

/** Library videos that can go out with a post. */
export function VideoPicker({ current, busy, onPick }: { current?: string; busy: boolean; onPick: (v: VideoRecord) => void }) {
  const { board } = useBoardState();
  const videos = useHub((s) => s.videos);
  const loaded = useHub((s) => s.loaded);
  const [q, setQ] = useState("");
  const views = useMemo(() => videoViews(videos.filter((v) => v.source !== "test"), board), [videos, board]);
  const usable = views.filter((v) => v.video.mediaKey);
  const needle = q.trim().toLowerCase();
  const hits = usable.filter((v) => !needle || `${v.video.title} ${v.video.contentType} ${v.persona?.name ?? ""} ${v.video.prompt} ${v.video.tags.join(" ")}`.toLowerCase().includes(needle));
  const away = views.length - usable.length;
  if (!loaded) return <span className="vh-skel pl-skel-line" aria-label="Loading the library" />;
  return (
    <div className="pl-pick">
      <label className="vh-search">
        <Icon.Search width={14} height={14} />
        <input value={q} placeholder="Search the library" aria-label="Search the library" onChange={(e) => setQ(e.target.value)} />
      </label>
      {hits.length ? (
        <ul className="pl-pick-l">
          {hits.slice(0, PICK_LIMIT).map((v) => (
            <li key={v.video.id}>
              <button type="button" disabled={busy || v.video.id === current} onClick={() => onPick(v.video)}>
                <Poster video={v.video} />
                <span>
                  <b>{v.video.title}</b>
                  <small>{v.video.id === current ? "Using this one" : [v.persona?.name, v.stateLabel].filter(Boolean).join(", ")}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="vh-mut">{needle ? "Nothing in the library matches that." : "There's no video in the library that can be posted yet. Make one in Create, or add one in the library."}</p>
      )}
      {hits.length > PICK_LIMIT && <p className="vh-mut">{`Showing ${PICK_LIMIT} of ${hits.length}. Search to narrow it down.`}</p>}
      {away > 0 && <p className="vh-mut">{`${away} more ${away === 1 ? "is" : "are"} only on the device that made ${away === 1 ? "it" : "them"}. Open Video Studio there once to use ${away === 1 ? "it" : "them"}.`}</p>}
    </div>
  );
}

/** A quiet way out of a sheet-sized list: kept here so the library uses the same one. */
export function DraftRow({ persona, draft, onClick, disabled }: { persona: Persona; draft: Draft; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="pl-drow" style={hueStyle(persona.hue)} onClick={onClick} disabled={disabled}>
      <i aria-hidden />
      <b>{draft.title || "Untitled"}</b>
      <small>{[persona.name, draft.scheduledAt ? `${dayText(draft.scheduledAt)}, ${clock(draft.scheduledAt)}` : entryState(persona, draft).text].join(" · ")}</small>
    </button>
  );
}
