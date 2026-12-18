"use client";

// One production: the director chat beside its board. Everything here is the
// production's own — its chat, cast, references, clips and notes are saved
// together and reopen exactly as they were left.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Clapperboard, Download, Film, FlaskConical, ImagePlus, Loader2, MessageSquareText, Play, RefreshCw, Trash2, UserPlus } from "lucide-react";
import { bridgeStatus } from "@/lib/studio/render";
import { reportCaught } from "@/lib/site-errors/client";
import { useCharacters } from "@/lib/studio/useCharacters";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { replaceCast, setRefRole, skillText, stageFor, tokenFor } from "@/lib/video-director/director";
import { patchShot, shotByLabel } from "@/lib/video-director/protocol";
import { api, looksOf, mediaUrl, newId, renderShots, shrinkImage, storeFile } from "@/lib/video-director/client";
import type { CastMember, DirectorWorkflow, Production, ProductionShot, RefRole } from "@/lib/video-director/types";
import { sendClipToPost } from "@/lib/social-personas/toDirector";
import { DirectorChat, type ChatHandle } from "./DirectorChat";
import { FeatureRail, scoreColor } from "./parts";

const STAGES: { id: Production["stage"]; label: string }[] = [
  { id: "concept", label: "Concept" },
  { id: "cast", label: "Cast" },
  { id: "storyboard", label: "Storyboard" },
  { id: "shots", label: "Shots" },
  { id: "review", label: "Review" },
  { id: "final", label: "Final" },
];
const ROLES: { id: RefRole; label: string }[] = [
  { id: "ask", label: "Not set — ask me" },
  { id: "character", label: "Character" },
  { id: "location", label: "Location" },
  { id: "object", label: "Object / product" },
  { id: "style", label: "Style / look" },
  { id: "inspiration", label: "Inspiration only" },
  { id: "music", label: "Music" },
  { id: "footage", label: "Footage to modify" },
];
type Tab = "board" | "cast" | "refs" | "clips" | "notes" | "skill";

export function Workspace({ id, workflows, autoStart, onBack, onLab, onSaved }: { id: string; workflows: DirectorWorkflow[]; autoStart: boolean; onBack: () => void; onLab: (wf: string) => void; onSaved: () => void }) {
  const [p, setP] = useState<Production | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("board");
  const [more, setMore] = useState(false);
  const [gpu, setGpu] = useState<boolean | null>(null);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const pRef = useRef<Production | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chat = useRef<ChatHandle | null>(null);
  const wake = useWake();

  useEffect(() => {
    let live = true;
    api.production(id).then(
      (r) => {
        if (!live) return;
        pRef.current = r.production;
        setP(r.production);
      },
      (e) => live && setErr(e instanceof Error ? e.message : "This production couldn't be opened."),
    );
    bridgeStatus().then((st) => live && setGpu(st.ok)).catch(() => live && setGpu(false));
    return () => {
      live = false;
    };
  }, [id]);

  const save = useCallback(async () => {
    const cur = pRef.current;
    if (!cur) return;
    setSaving("saving");
    try {
      await api.save(cur);
      setSaving("saved");
      onSaved();
    } catch {
      setSaving("error");
    }
  }, [onSaved]);

  const update = useCallback(
    (fn: (x: Production) => Production): Production => {
      const next = fn(pRef.current!);
      pRef.current = next;
      setP(next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), 900);
      return next;
    },
    [save],
  );

  // A shot left on "Rendering" by a closed tab, or by a renderer that died mid-job,
  // would spin for ever with nothing to press. With the renderer known to be down,
  // free it and say why. Measured live 2026-12-18.
  useEffect(() => {
    if (gpu !== false || !pRef.current) return;
    update((x) =>
      x.scenes.some((sc) => sc.shots.some((sh) => sh.status === "rendering"))
        ? {
            ...x,
            scenes: x.scenes.map((sc) => ({
              ...sc,
              shots: sc.shots.map((sh) =>
                sh.status === "rendering"
                  ? { ...sh, status: sh.clipKey ? ("done" as const) : ("error" as const), note: "The renderer on your PC wasn't running, so this shot never started. Start it, then press Render again." }
                  : sh,
              ),
            })),
          }
        : x,
    );
  }, [gpu, update]);

  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current);
      void save();
    }
  }, [save]);

  const w = useMemo(() => workflows.find((x) => x.id === p?.workflowId), [workflows, p?.workflowId]);

  const renderLabels = useCallback(
    async (labels: string[]) => {
      const cur = pRef.current!;
      const wf = workflows.find((x) => x.id === cur.workflowId)!;
      const shots = labels.map((l) => shotByLabel(cur, l)).filter((s): s is ProductionShot => Boolean(s));
      setTab("board");
      // Ask the renderer first: one clear sentence beats five identical failures.
      const up = await bridgeStatus().catch(() => ({ ok: false }));
      setGpu(up.ok);
      if (!up.ok) {
        const why = "The free renderer on your PC isn't running, so nothing was rendered. Double-click tools/studio-bridge/install-autostart.cmd once (it starts now and at every sign-in), then press Render again.";
        reportCaught("renderer not running when Render was pressed", "video-director/render");
        for (const s of shots) update((x) => patchShot(x, s.id, { status: s.clipKey ? "done" : "error", note: why }));
        return;
      }
      for (const s of shots) update((x) => patchShot(x, s.id, { status: "rendering", note: undefined }));
      setTab("board");
      const jobs = shots.map((s) => {
        const castOf = cur.cast.filter((c) => s.cast.includes(c.token));
        return {
          id: s.id,
          title: `Shot ${s.label}`,
          prompt: s.prompt,
          durationSec: s.durationSec,
          aspect: wf.skill.h3.aspect,
          refs: {
            characters: castOf.filter((c) => c.images.length || cur.refs.some((r) => r.castToken === c.token)).map((c) => ({ token: c.token, name: c.name, images: [...c.images, ...cur.refs.filter((r) => r.castToken === c.token && r.thumb).map((r) => r.thumb!)].slice(0, 3) })),
            subjects: cur.refs.filter((r) => r.thumb && (r.role === "location" || r.role === "object" || r.role === "style")).map((r) => r.thumb!).slice(0, 3),
          },
        };
      });
      const results = await renderShots(jobs, () => {});
      const retry: string[] = [];
      for (const r of results) {
        const s = shots.find((x) => x.id === r.id)!;
        if (!r.ok || !r.blob || !r.url) {
          update((x) => patchShot(x, s.id, { status: "error", note: r.error }));
          continue;
        }
        try {
          const key = await storeFile("prod", cur.id, `shot-${s.label.replace(".", "-")}-${Date.now().toString(36)}.mp4`, r.blob);
          const { poster, frames } = await looksOf(r.url);
          update((x) => {
            const next = patchShot(x, s.id, { status: "done", clipKey: key, poster, score: undefined, note: "Checking it against the prompt…" });
            return { ...next, cover: next.cover === wf.image || !next.cover ? poster : next.cover };
          });
          // Autopilot: a vision model checks the clip against its prompt and the scorecard.
          // Under the bar → the prompt gets the fixes and the shot renders once more by itself.
          const check = await api.labAction<{ overall: number | null; problems: string[]; unseen?: string; pass: number }>({ action: "check-shot", wf: wf.id, prompt: s.prompt, frames }).catch((e) => {
            reportCaught(e, "video-director/check-shot");
            return null;
          });
          if (!check || check.overall == null) {
            update((x) => patchShot(x, s.id, { note: check?.unseen ?? "The automatic check couldn't run — press Review to check it." }));
          } else if (check.overall >= check.pass) {
            update((x) => patchShot(x, s.id, { score: check.overall!, note: `Checked: ${check.overall}/10 — passes.` }));
          } else if (!s.autoFixed && check.problems.length) {
            const fixed = `${s.prompt.replace(/\s*MUST FIX:[\s\S]*$/, "")} MUST FIX: ${check.problems.slice(0, 3).join("; ")}.`.slice(0, 1800);
            update((x) => patchShot(x, s.id, { score: check.overall!, status: "fix", autoFixed: true, prompt: fixed, note: `Checked: ${check.overall}/10 — ${check.problems[0]}. Re-rendering it with the fix…` }));
            retry.push(s.label);
          } else {
            update((x) => patchShot(x, s.id, { score: check.overall!, status: "fix", note: `Checked: ${check.overall}/10 — ${check.problems[0] ?? "below the bar"}. Ask the director to fix it.` }));
          }
        } catch (e) {
          reportCaught(e, "video-director/save clip");
          update((x) => patchShot(x, s.id, { status: "error", note: `Rendered, but it couldn't be saved: ${e instanceof Error ? e.message : "storage failed"}` }));
        }
      }
      if (retry.length) {
        // Let the state settle so the re-render reads the fixed prompts.
        await new Promise((r) => setTimeout(r, 300));
        await renderRef.current?.(retry);
      }
    },
    [update, workflows],
  );

  const renderRef = useRef(renderLabels);
  renderRef.current = renderLabels;

  const review = async (s: ProductionShot) => {
    if (!s.clipKey) return;
    try {
      const { frames } = await looksOf(mediaUrl(s.clipKey));
      chat.current?.send(`Review shot ${s.label} against the ${w?.name} scorecard. Score it and say exactly what to fix.`, frames);
    } catch {
      setErr("The clip's frames couldn't be read for the review.");
    }
  };

  if (err && !p) return <div className="vd-lab"><div className="vd-empty"><div><b>Couldn&apos;t open it</b>{err}</div><button type="button" className="vd-btn" onClick={onBack}>Back to home</button></div></div>;
  if (!p || !w) return <div className="vd-lab"><span className="vd-thinking"><i /><i /><i /> Opening your production…</span></div>;

  const stage = stageFor(p);
  const at = STAGES.findIndex((s) => s.id === stage);
  const shots = p.scenes.flatMap((s) => s.shots);
  const tall = w.skill.h3.aspect === "9:16";

  return (
    <div className="vd-ws">
      <header className="vd-ws-top">
        <button type="button" className="vd-btn" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden /> Home
        </button>
        <label htmlFor="vd-title" className="sr-only">Production title</label>
        <input id="vd-title" className="vd-title" value={p.title} onChange={(e) => update((x) => ({ ...x, title: e.target.value.slice(0, 120) }))} />
        <span className="vd-chip" aria-label={`Workflow: ${w.name}`}>
          <img src={w.image} alt="" /> {w.name}
          {p.mode ? ` · ${w.modes?.find((m) => m.id === p.mode)?.name ?? p.mode}` : ""}
        </span>
        <ol className="vd-steps" aria-label="Production stage">
          {STAGES.map((s, i) => (
            <li key={s.id} className={`vd-step${i < at ? " done" : i === at ? " now" : ""}`} aria-current={i === at ? "step" : undefined}>
              {i < at ? <Check size={14} aria-hidden /> : null}
              {s.label}
            </li>
          ))}
        </ol>
        <span className="vd-status" aria-live="polite">{saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : saving === "error" ? "Not saved — retrying on next change" : ""}</span>
      </header>

      {p.sourceDraft && <SendToPost p={p} />}

      <FeatureRail
        page="production"
        className="vd-ws-rail"
        items={[
          { icon: MessageSquareText, label: "Direct in chat", line: "Plan, change and approve shots" },
          { icon: Clapperboard, label: "Storyboard", line: `${shots.length} shots`, onClick: () => setTab("board") },
          { icon: Film, label: "The video", line: `${shots.filter((s) => s.clipKey).length} of ${shots.length} shots made`, onClick: () => setTab("clips") },
        ]}
      />

      <div className="vd-ws-body">
        <DirectorChat production={p} workflow={w} planReachable={wake.plan} gpuReady={gpu} autoStart={autoStart} update={update} onRender={(l) => void renderLabels(l)} handle={chat} />

        <section className="vd-panel" aria-label="Production board">
          <div className="vd-panel-tabs" role="tablist">
            {(
              [
                ["board", "Storyboard"],
                ["clips", "The video"],
                ...(more || !MAIN_TABS.includes(tab)
                  ? ([
                      ["cast", "Cast"],
                      ["refs", "References"],
                      ["notes", "Notes"],
                      ["skill", "Director's skill"],
                    ] as [Tab, string][])
                  : []),
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button key={k} type="button" role="tab" className="vd-tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
            {/* Cast, references, notes and the skill are there when wanted — never in the way. */}
            <button type="button" className="vd-tab vd-tab-more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
              {more ? "Fewer options" : "More options"}
            </button>
          </div>
          <div className="vd-panel-body">
            {err && <p className="vd-warnbox">{err}</p>}
            {tab === "board" && (
              <Board p={p} tall={tall} onRender={(l) => void renderLabels(l)} onReview={(s) => void review(s)} onAsk={(t) => chat.current?.send(t)} gpu={gpu} />
            )}
            {tab === "cast" && <CastTab p={p} update={update} />}
            {tab === "refs" && <RefsTab p={p} update={update} />}
            {tab === "clips" && <ClipsTab p={p} tall={tall} toBoard={() => setTab("board")} />}
            {tab === "notes" && (
              <>
                <label htmlFor="vd-notes" className="vd-field-label">Production notes — the director reads these every turn</label>
                <textarea id="vd-notes" className="vd-notes" value={p.notes} onChange={(e) => update((x) => ({ ...x, notes: e.target.value.slice(0, 8000) }))} placeholder="Wardrobe decisions, the colour palette, lines to keep, what the client said…" />
              </>
            )}
            {tab === "skill" && (
              <div>
                <div className="vd-act-row" style={{ marginBottom: 14 }}>
                  <span className="vd-badge">Skill v{w.skill.version}</span>
                  <button type="button" className="vd-btn" onClick={() => onLab(w.id)}>
                    <FlaskConical size={16} aria-hidden /> Open in the Skill Lab
                  </button>
                </div>
                <div className="vd-skill-text">{skillText(w, w.skill, p.mode)}</div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * This production was started from a post in Content Creator Studio, so the
 * finished clip has somewhere to go. Shown as a banner rather than hidden in
 * the Clips tab: the whole point of the hand-off is that the owner does not
 * have to remember to carry the file back.
 *
 * Sending is a press, not automatic. A production usually renders several
 * shots and only the owner knows which one is the post; auto-attaching the
 * newest would quietly put a test render on a scheduled post.
 */
function SendToPost({ p }: { p: Production }) {
  const done = p.scenes.flatMap((s) => s.shots).filter((s) => s.clipKey);
  const [pick, setPick] = useState("");
  const [state, setState] = useState<"" | "sending" | "sent" | string>("");
  const source = p.sourceDraft!;
  const chosen = done.find((s) => s.id === pick) ?? done[done.length - 1];

  return (
    <section className="vd-source-post" aria-label="The post this is for">
      <p>
        Made for <strong>{source.title}</strong> in Content Creator Studio.
        {done.length === 0 ? " Render a shot and you can send it straight to the post." : ""}
      </p>
      {done.length > 1 && (
        <label>
          Which clip
          <select value={chosen?.id ?? ""} onChange={(e) => setPick(e.target.value)}>
            {done.map((s) => (
              <option key={s.id} value={s.id}>
                Shot {s.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {chosen && state !== "sent" && (
        <button
          type="button"
          className="vd-btn solid"
          disabled={state === "sending"}
          onClick={() => {
            setState("sending");
            void sendClipToPost(source, p.id, chosen.clipKey!)
              .then(() => setState("sent"))
              .catch((e) => setState(e instanceof Error ? e.message : "It could not be sent."));
          }}
        >
          {state === "sending" ? "Sending…" : "Send this clip to the post"}
        </button>
      )}
      {state === "sent" && <strong>On the post — it shows on the calendar slot.</strong>}
      {state && state !== "sending" && state !== "sent" && <span className="vd-warn">{state}</span>}
    </section>
  );
}

function Board({ p, tall, onRender, onReview, onAsk, gpu }: { p: Production; tall: boolean; onRender: (labels: string[]) => void; onReview: (s: ProductionShot) => void; onAsk: (t: string) => void; gpu: boolean | null }) {
  const shots = p.scenes.flatMap((s) => s.shots);
  if (!shots.length)
    return (
      <div className="vd-empty">
        <div>
          <b>No storyboard yet</b>
          The director writes it with you: scenes, then shots with framing, move, cast and the exact H3 prompt.
        </div>
        <button type="button" className="vd-btn solid" onClick={() => onAsk("Write the storyboard now.")}>
          <Clapperboard size={16} aria-hidden /> Write the storyboard
        </button>
      </div>
    );
  const planned = shots.filter((s) => s.status === "planned" || s.status === "error" || s.status === "fix").map((s) => s.label);
  return (
    <>
      {planned.length > 0 && (
        <div className="vd-act" style={{ marginTop: 0, marginBottom: 18 }}>
          <b>{planned.length} shot{planned.length === 1 ? "" : "s"} to render</b>
          <p>Renders on your GPU with the free local H3 — about {planned.length * 6} min. Each clip is saved to this production.</p>
          <button type="button" className="vd-btn solid" disabled={gpu === false} onClick={() => onRender(planned)}>
            <Play size={16} aria-hidden /> Render {planned.length === shots.length ? "all" : "the rest"}
          </button>
          {gpu === false && <span className="vd-note" style={{ marginLeft: 10 }}>The local renderer isn&apos;t running on this PC.</span>}
        </div>
      )}
      {p.scenes.map((sc) => (
        <div key={sc.id} className="vd-scene">
          <div className="vd-scene-head">
            <b>{sc.title}</b>
            <span>
              {sc.place} · {sc.durationSec}s
            </span>
          </div>
          <div className="vd-shots">
            {sc.shots.map((s) => (
              <article key={s.id} className="vd-shot">
                <div className={`vd-shot-media${tall ? " tall" : ""}`}>
                  {s.clipKey ? <video src={mediaUrl(s.clipKey)} poster={s.poster} controls preload="none" playsInline /> : s.status === "rendering" ? <span className="vd-thinking"><i /><i /><i /> Rendering</span> : <span>{s.framing}</span>}
                  <span className="vd-shot-tag">{s.label}</span>
                  {s.score != null && (
                    <span className="vd-shot-score" style={{ color: scoreColor(s.score) }}>
                      {s.score}/10
                    </span>
                  )}
                </div>
                <div className="vd-shot-body">
                  <b>
                    {s.framing} · {s.move} · {s.durationSec}s
                  </b>
                  <p>{s.action}</p>
                  {s.cast.length > 0 && <span className="vd-status">Cast: {s.cast.map((t) => p.cast.find((c) => c.token === t)?.name ?? t).join(", ")}</span>}
                  {s.note && <span className="vd-note">{s.note}</span>}
                  <details>
                    <summary>H3 prompt</summary>
                    {s.prompt}
                  </details>
                  <div className="vd-shot-foot">
                    {s.status === "rendering" ? (
                      <span className="vd-status"><Loader2 size={15} className="vd-spin" aria-hidden /> On your GPU</span>
                    ) : (
                      <button type="button" className="vd-btn" aria-label={`Render shot ${s.label}`} disabled={gpu === false} onClick={() => onRender([s.label])}>
                        {s.clipKey ? <RefreshCw size={15} aria-hidden /> : <Play size={15} aria-hidden />} {s.clipKey ? "Re-render" : "Render"}
                      </button>
                    )}
                    {s.clipKey && s.status !== "rendering" && (
                      <button type="button" className="vd-btn" aria-label={`Review shot ${s.label}`} onClick={() => onReview(s)}>
                        Review it
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

function CastTab({ p, update }: { p: Production; update: (fn: (x: Production) => Production) => Production }) {
  const { characters } = useCharacters();
  const [swap, setSwap] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);

  const put = (m: Omit<CastMember, "token" | "replaced">) => {
    if (target.current) {
      const old = target.current;
      update((x) => replaceCast(x, old, m));
    } else {
      update((x) => ({ ...x, cast: [...x.cast, { ...m, token: tokenFor(m.name, x.cast.map((c) => c.token)) }] }));
    }
    setSwap(null);
    setAdding(false);
    target.current = null;
  };
  const choosing = swap !== null || adding;

  return (
    <div>
      <div className="vd-act-row" style={{ marginBottom: 16 }}>
        <button type="button" className="vd-btn solid" onClick={() => { target.current = null; setAdding(true); }}>
          <UserPlus size={16} aria-hidden /> Add someone
        </button>
        <span className="vd-status">Replacing someone updates every shot they are in and marks rendered shots for a re-render.</span>
      </div>
      {choosing && (
        <div className="vd-block" style={{ marginTop: 0, marginBottom: 16 }}>
          <h3>
            {swap ? `Replace ${p.cast.find((c) => c.token === swap)?.name}` : "Add to the cast"}
            <button type="button" className="vd-btn" onClick={() => { setSwap(null); setAdding(false); target.current = null; }}>Cancel</button>
          </h3>
          <div className="vd-act-row" style={{ marginBottom: 12 }}>
            <button type="button" className="vd-btn" onClick={() => file.current?.click()}>
              <ImagePlus size={16} aria-hidden /> Upload a face
            </button>
          </div>
          {characters.length ? (
            <div className="vd-pop-list" style={{ padding: 0 }}>
              {characters.map((c) => (
                <button key={c.token} type="button" onClick={() => put({ name: c.name, role: c.role || "", images: c.images.slice(0, 3), source: "library", description: c.appearance })}>
                  {c.images[0] ? <img src={c.images[0]} alt="" /> : <div style={{ aspectRatio: 1 }} />}
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="vd-sub">Nobody in Jarvis › Photos yet — upload a face instead.</p>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const thumb = await shrinkImage(f, 768);
              put({ name: f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").slice(0, 30) || "New person", role: "", images: [thumb], source: "upload" });
              e.target.value = "";
            }}
          />
        </div>
      )}
      {p.cast.length === 0 && !choosing ? (
        <div className="vd-empty">
          <div>
            <b>No cast yet</b>
            Add people from your Photos, upload a face, or let the director describe them.
          </div>
        </div>
      ) : (
        <div className="vd-list">
          {p.cast.map((c) => (
            <div key={c.token} className="vd-row">
              {c.images[0] ? <img src={c.images[0]} alt="" /> : <div className="vd-ph">{c.name[0]}</div>}
              <div className="vd-row-main">
                <b>
                  {c.name} <span>@{c.token}</span>
                </b>
                <span>
                  {c.role || "Role not set"}
                  {c.replaced ? ` · replaced ${c.replaced}` : ""} · in {p.scenes.flatMap((s) => s.shots).filter((s) => s.cast.includes(c.token)).length} shots
                </span>
              </div>
              <input className="vd-select" style={{ width: 180 }} placeholder="Role, e.g. the lead" aria-label={`${c.name}'s role`} value={c.role} onChange={(e) => update((x) => ({ ...x, cast: x.cast.map((m) => (m.token === c.token ? { ...m, role: e.target.value.slice(0, 60) } : m)) }))} />
              <button type="button" className="vd-btn" onClick={() => { target.current = c.token; setSwap(c.token); }}>
                <RefreshCw size={15} aria-hidden /> Replace
              </button>
              <button type="button" className="vd-btn danger" onClick={() => update((x) => ({ ...x, cast: x.cast.filter((m) => m.token !== c.token) }))}>
                <Trash2 size={15} aria-hidden /> Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RefsTab({ p, update }: { p: Production; update: (fn: (x: Production) => Production) => Production }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const add = async (files: FileList | null) => {
    for (const f of [...(files ?? [])].slice(0, 8)) {
      try {
        setBusy(`Adding ${f.name}…`);
        const id = newId("ref");
        const img = f.type.startsWith("image/");
        const thumb = img ? await shrinkImage(f, 768) : undefined;
        const key = img ? undefined : await storeFile("prod", p.id, `${id}.${(f.name.split(".").pop() || "bin").toLowerCase()}`, f);
        update((x) => ({ ...x, refs: [...x.refs, { id, name: f.name, kind: img ? "image" : f.type.startsWith("audio/") ? "audio" : "video", role: "ask", thumb, key }] }));
      } catch {
        setBusy(`${f.name} couldn't be added.`);
      }
    }
    setBusy("");
    if (file.current) file.current.value = "";
  };
  return (
    <div>
      <div className="vd-act-row" style={{ marginBottom: 16 }}>
        <button type="button" className="vd-btn solid" onClick={() => file.current?.click()}>
          <ImagePlus size={16} aria-hidden /> Add references
        </button>
        <span className="vd-status">{busy || "Every upload starts as “not set” — say what it is for so it's never mistaken for a character."}</span>
        <input ref={file} type="file" multiple accept="image/*,video/*,audio/*" hidden onChange={(e) => void add(e.target.files)} />
      </div>
      {p.refs.length === 0 ? (
        <div className="vd-empty">
          <div>
            <b>No references yet</b>
            Add places, products, looks, songs or footage. Tag each one so the director uses it the right way.
          </div>
        </div>
      ) : (
        <div className="vd-list">
          {p.refs.map((r, i) => (
            <div key={r.id} className="vd-row" style={r.role === "ask" ? { borderColor: "rgba(255,181,71,.5)" } : undefined}>
              {r.thumb ? <img src={r.thumb} alt="" /> : <div className="vd-ph">{r.kind === "audio" ? "♪" : "▶"}</div>}
              <div className="vd-row-main">
                <b>Ref {i + 1}</b>
                <span>{r.name}</span>
              </div>
              <label className="sr-only" htmlFor={`vd-role-${r.id}`}>What Ref {i + 1} is for</label>
              <select id={`vd-role-${r.id}`} className="vd-select" value={r.role} onChange={(e) => update((x) => setRefRole(x, r.id, e.target.value as RefRole, x.cast[0]?.token))}>
                {ROLES.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
              {r.role === "character" && (
                <select className="vd-select" aria-label={`Who Ref ${i + 1} shows`} value={r.castToken ?? ""} onChange={(e) => update((x) => setRefRole(x, r.id, "character", e.target.value || undefined))}>
                  <option value="">Who is it?</option>
                  {p.cast.map((c) => (
                    <option key={c.token} value={c.token}>{c.name}</option>
                  ))}
                </select>
              )}
              <button type="button" className="vd-btn danger" onClick={() => update((x) => ({ ...x, refs: x.refs.filter((y) => y.id !== r.id) }))}>
                <Trash2 size={15} aria-hidden /> Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const MAIN_TABS: string[] = ["board", "clips"];

/** Every finished shot, played back to back as one video. */
function WholeVideo({ p, tall }: { p: Production; tall: boolean }) {
  const all = p.scenes.flatMap((s) => s.shots);
  const done = all.filter((s) => s.clipKey);
  const [i, setI] = useState(0);
  const ref = useRef<HTMLVideoElement>(null);
  const at = Math.min(i, done.length - 1);
  const cur = done[at];
  if (!cur) return null;
  return (
    <div className="vd-whole" data-standout>
      <div className={`vd-whole-media${tall ? " tall" : ""}`}>
        <video
          ref={ref}
          key={cur.id}
          src={mediaUrl(cur.clipKey!)}
          poster={cur.poster}
          controls
          autoPlay={i > 0}
          playsInline
          onEnded={() => setI((n) => (n + 1 < done.length ? n + 1 : n))}
        />
      </div>
      <div className="vd-whole-side">
        <b>The whole video</b>
        <p>
          Shot {cur.label} · {at + 1} of {done.length} made{done.length < all.length ? ` (${all.length - done.length} still to render)` : ""}. It plays every shot back to back.
        </p>
        <button type="button" className="vd-btn solid" onClick={() => { setI(0); setTimeout(() => void ref.current?.play().catch(() => {}), 50); }}>
          <Play size={16} aria-hidden /> Play from the start
        </button>
      </div>
    </div>
  );
}

function ClipsTab({ p, tall, toBoard }: { p: Production; tall: boolean; toBoard: () => void }) {
  const done = p.scenes.flatMap((s) => s.shots).filter((s) => s.clipKey);
  if (!done.length)
    return (
      <div className="vd-empty">
        <div>
          <b>No clips yet</b>
          Approve a render in the chat or press Render on the storyboard. Finished clips land here and stay with this production.
          {/* An empty screen that only points somewhere else is a dead end: the way out is a button. */}
          <button type="button" className="vd-btn solid" onClick={toBoard}>
            <Clapperboard size={16} aria-hidden /> Open the storyboard
          </button>
        </div>
      </div>
    );
  return (
    <>
    <WholeVideo p={p} tall={tall} />
    <div className="vd-shots">
      {done.map((s) => (
        <article key={s.id} className="vd-shot">
          <div className={`vd-shot-media${tall ? " tall" : ""}`}>
            <video src={mediaUrl(s.clipKey!)} poster={s.poster} controls preload="none" playsInline />
            <span className="vd-shot-tag">{s.label}</span>
          </div>
          <div className="vd-shot-body">
            <b>{s.action.slice(0, 80)}</b>
            <a className="vd-btn" href={mediaUrl(s.clipKey!)} download={`${p.title}-${s.label}.mp4`}>
              <Download size={15} aria-hidden /> Download
            </a>
          </div>
        </article>
      ))}
    </div>
    </>
  );
}
