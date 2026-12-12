"use client";

// Recreate it until it matches: the original beside each H3 attempt, with the
// exact prompt and the exact skill that made every attempt.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Pause, Play, Repeat2, Square } from "lucide-react";
import { Chip, Empty, Panel, clipUrl, when } from "../ui";
import { grabWindow, type Brain } from "./useBrain";
import { ASPECTS, ASPECT_LABEL, DEFAULT_TARGET, DEFAULT_TRIES, ORIGINAL_FRAMES, type Attempt, type Recreation } from "@/lib/video-knowledge/recreate";
import type { Study } from "@/lib/video-knowledge/types";

type Render = { status: string; hasClip: boolean; renderSeconds: number | null; seed: number; error: string | null } | null;
interface Detail {
  recreation: Recreation;
  renders: Record<string, Render>;
  worker: { online: boolean; current: unknown };
}

export interface RecreateRequest {
  study: Study;
  scene: number;
}

const STATUS_TEXT: Record<Recreation["status"], string> = {
  running: "Working",
  matched: "Matched",
  "out-of-tries": "Out of tries",
  stopped: "Stopped",
  blocked: "Needs you",
};

const FROM_TEXT: Record<Attempt["skill"]["from"], string> = {
  owner: "your own edit in Skills Library",
  version: "a version you put live",
  repo: "the card file shipped with the app",
  none: "the Lab's Master Guide",
};

const originalUrl = (studyId: string) => `/api/video-knowledge/original?study=${encodeURIComponent(studyId)}`;
const scoreColor = (v: number) => (v >= 7.5 ? "var(--good)" : v >= 5 ? "var(--warn)" : "var(--bad)");

async function post(body: unknown): Promise<Detail> {
  const r = await fetch("/api/video-knowledge/recreation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as Detail & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}

export function RecreatePanel({ brain, request, localVideos, onClearRequest }: { brain: Brain; request: RecreateRequest | null; localVideos: Record<string, string>; onClearRequest: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!openId && !request && brain.recreations[0]) setOpenId(brain.recreations[0].id);
  }, [brain.recreations, openId, request]);

  const load = useCallback(async (id: string, advance: boolean) => {
    const r = await fetch(`/api/video-knowledge/recreation?id=${encodeURIComponent(id)}${advance ? "&advance=1" : ""}`, { cache: "no-store" });
    const j = (await r.json().catch(() => ({}))) as Detail & { error?: string };
    if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
    return j;
  }, []);

  useEffect(() => {
    if (!openId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const d = await load(openId, true);
        if (!alive) return;
        setDetail(d);
        setErr(null);
        if (d.recreation.status === "running") timer = setTimeout(tick, document.visibilityState === "visible" ? 10_000 : 30_000);
        else void brain.reload();
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "Could not load the recreation.");
      }
    };
    void tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, load]);

  const act = async (body: Record<string, unknown>) => {
    setErr(null);
    try {
      const d = await post(body);
      setDetail(d);
      setOpenId(d.recreation.id);
      await brain.reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That did not work.");
    }
  };

  return (
    <Panel
      className="rb-glass"
      title={<span className="serif" style={{ fontSize: 24 }}>Recreate it until it matches</span>}
      meta="the original beside every attempt · the prompt and skill behind each"
      actions={
        brain.recreations.length ? (
          <select className="in" aria-label="Open a recreation" value={openId ?? ""} onChange={(e) => { onClearRequest(); setOpenId(e.target.value || null); }} style={{ maxWidth: 280 }}>
            {brain.recreations.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} · {STATUS_TEXT[r.status]}{r.bestScore !== null ? ` · best ${r.bestScore.toFixed(1)}` : ""}
              </option>
            ))}
          </select>
        ) : null
      }
    >
      <div className="grid" style={{ gap: 14 }}>
        {err ? <div className="notice bad">{err}</div> : null}
        {request ? (
          <Setup key={`${request.study.id}:${request.scene}`} brain={brain} request={request} localUrl={localVideos[request.study.id]} onCancel={onClearRequest} onStart={async (body) => { await act({ action: "start", ...body }); onClearRequest(); }} />
        ) : null}
        {!request && detail ? <Run detail={detail} localUrl={localVideos[detail.recreation.studyId]} act={act} /> : null}
        {!request && !detail && !brain.recreations.length ? (
          <Empty title="No recreations yet."><span>Study a reference above, then press <b>Recreate</b> on one of its shots. H3 rebuilds it attempt after attempt — each one judged against the original, the next prompt written from what was wrong — until it matches.</span></Empty>
        ) : null}
      </div>
    </Panel>
  );
}

// ----- set up a new one ---------------------------------------------------------------------

function Setup({ brain, request, localUrl, onStart, onCancel }: { brain: Brain; request: RecreateRequest; localUrl?: string; onStart: (body: Record<string, unknown>) => Promise<void>; onCancel: () => void }) {
  const { study } = request;
  const [scene, setScene] = useState(request.scene);
  const best = useMemo(() => {
    let pick: string | null = null;
    let score = 0;
    for (const c of brain.catalog) {
      const s = c.types.filter((t) => study.types.includes(t)).length;
      if (s > score) {
        score = s;
        pick = c.id;
      }
    }
    return pick;
  }, [brain.catalog, study.types]);
  const [cardId, setCardId] = useState<string>("");
  const [target, setTarget] = useState(DEFAULT_TARGET);
  const [tries, setTries] = useState(DEFAULT_TRIES);
  const [aspect, setAspect] = useState<"16:9" | "9:16" | "1:1">("16:9");
  const [phase, setPhase] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!cardId && best) setCardId(best);
  }, [best, cardId]);

  const sc = study.scenes[scene];
  const start = async () => {
    if (!sc) return;
    setErr(null);
    try {
      setPhase("Taking frames of the original to compare against");
      const frames = await grabWindow(localUrl ?? originalUrl(study.id), sc.start, Math.min(sc.end, sc.start + 10), ORIGINAL_FRAMES);
      setPhase("Writing the first prompt and queueing it on the PC");
      await onStart({ studyId: study.id, sceneIndex: scene, cardId: cardId === "guide" ? null : cardId || null, target, maxAttempts: tries, aspect, frames });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not start.");
    } finally {
      setPhase(null);
    }
  };

  return (
    <div className="grid" style={{ gap: 12 }}>
      <div className="rb-rec-head">
        <label className="field" style={{ flex: "2 1 260px" }}>
          <span>Shot of “{study.title}”</span>
          <select className="in" value={scene} onChange={(e) => setScene(Number(e.target.value))}>
            {study.scenes.map((s, i) => <option key={i} value={i}>{i + 1}. {s.start.toFixed(1)}–{s.end.toFixed(1)}s · {s.what.slice(0, 70)}</option>)}
          </select>
        </label>
        <label className="field" style={{ flex: "2 1 220px" }}>
          <span>Skill that writes the prompts</span>
          <select className="in" value={cardId} onChange={(e) => setCardId(e.target.value)}>
            <option value="guide">H3 Master Guide only</option>
            {brain.catalog.map((c) => <option key={c.id} value={c.id}>{c.name}{c.id === best ? " (best match)" : ""}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Match at</span>
          <select className="in" value={target} onChange={(e) => setTarget(Number(e.target.value))}>
            {[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5].map((t) => <option key={t} value={t}>{t} / 10</option>)}
          </select>
        </label>
        <label className="field">
          <span>Tries at most</span>
          <select className="in" value={tries} onChange={(e) => setTries(Number(e.target.value))}>
            {[2, 3, 4, 5, 6, 8, 10, 12].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Shape</span>
          <select className="in" value={aspect} onChange={(e) => setAspect(e.target.value as typeof aspect)}>
            <option value="16:9">16:9</option>
            <option value="9:16">9:16</option>
            <option value="1:1">1:1</option>
          </select>
        </label>
      </div>
      {sc && sc.end - sc.start > 10 ? <div className="notice">This shot is {(sc.end - sc.start).toFixed(0)} s; H3 makes up to 10 s per render, so its first 10 s are recreated.</div> : null}
      <div className="row" style={{ gap: 10 }}>
        <button type="button" className="btn primary" onClick={() => void start()} disabled={Boolean(phase) || !sc}><Repeat2 size={14} /> Start recreating</button>
        <button type="button" className="btn ghost" onClick={onCancel} disabled={Boolean(phase)}>Cancel</button>
        <span className="muted" style={{ fontSize: 12 }}>Each attempt is one H3 render on your PC (counts toward the Lab's daily budget) and one AI comparison with the original.</span>
      </div>
      {phase ? <div className="rb-state" aria-live="polite"><span className="rb-pulse" />{phase}…</div> : null}
      {err ? <div className="notice bad">{err}</div> : null}
    </div>
  );
}

// ----- one recreation, side by side -----------------------------------------------------------

function Run({ detail, localUrl, act }: { detail: Detail; localUrl?: string; act: (body: Record<string, unknown>) => Promise<void> }) {
  const rec = detail.recreation;
  const [pick, setPick] = useState<number>(rec.attempts.length - 1);
  const [showSkill, setShowSkill] = useState(false);
  const [copied, setCopied] = useState(false);
  const [playing, setPlaying] = useState(false);
  const left = useRef<HTMLVideoElement>(null);
  const right = useRef<HTMLVideoElement>(null);

  // Follow the newest attempt as the loop adds them; keep the owner's pick otherwise.
  const count = rec.attempts.length;
  const lastCount = useRef(count);
  useEffect(() => {
    if (count !== lastCount.current) {
      setPick(count - 1);
      lastCount.current = count;
    }
  }, [count]);
  useEffect(() => {
    setPick(rec.best ?? rec.attempts.length - 1);
    lastCount.current = rec.attempts.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.id]);

  const a = rec.attempts[pick];
  const render = a?.generationId ? detail.renders[a.generationId] : null;
  const clip = a?.generationId && render?.hasClip ? clipUrl(a.generationId) : null;
  const sceneEnd = Math.min(rec.scene.end, rec.scene.start + 10);

  const playBoth = () => {
    const l = left.current;
    const r = right.current;
    if (playing) {
      l?.pause();
      r?.pause();
      setPlaying(false);
      return;
    }
    if (l) l.currentTime = rec.scene.start;
    if (r) r.currentTime = 0;
    void l?.play().catch(() => undefined);
    void r?.play().catch(() => undefined);
    setPlaying(true);
  };

  const copy = async () => {
    if (!a) return;
    await navigator.clipboard.writeText(a.prompt).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const running = rec.status === "running";

  return (
    <div className="grid" style={{ gap: 0 }}>
      <div className="row" style={{ gap: 12, flexWrap: "wrap", justifyContent: "space-between" }}>
        <div className="rb-state">
          {running ? <span className="rb-pulse" /> : null}
          <Chip tone={rec.status === "matched" ? "good" : rec.status === "blocked" ? "bad" : rec.status === "running" ? "amber" : undefined}>{STATUS_TEXT[rec.status]}</Chip>
          <span>{rec.reason ?? ""}</span>
          {running && !detail.worker.online ? <span className="muted">· the PC worker is offline, so nothing renders until it is back</span> : null}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="muted mono" style={{ fontSize: 12 }}>target {rec.target} · {rec.attempts.filter((a) => a.status !== "failed").length}/{rec.maxAttempts} tries</span>
          {running ? (
            <button type="button" className="btn ghost sm" onClick={() => void act({ action: "stop", id: rec.id })}><Square size={11} /> Stop</button>
          ) : (
            <button type="button" className="btn sm" onClick={() => void act({ action: "resume", id: rec.id, more: 3 })}><Repeat2 size={12} /> Keep going (+3 tries)</button>
          )}
        </div>
      </div>

      <div className="rb-vs">
        <div className="rb-screen">
          <span className="rb-label">Original · {rec.scene.start.toFixed(1)}–{sceneEnd.toFixed(1)}s</span>
          <video
            ref={left}
            src={localUrl ?? originalUrl(rec.studyId)}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => { e.currentTarget.currentTime = rec.scene.start; }}
            onTimeUpdate={(e) => { if (e.currentTarget.currentTime > sceneEnd) { e.currentTarget.pause(); setPlaying(false); } }}
          />
        </div>
        <div className="rb-screen">
          <span className="rb-label amber">Attempt {a?.n ?? "—"}{a?.match ? ` · ${a.match.overall.toFixed(1)}/10` : ""}</span>
          {clip ? (
            <video key={clip} ref={right} src={clip} controls playsInline preload="metadata" onEnded={() => setPlaying(false)} />
          ) : (
            <div className="rb-wait">
              {!a ? "Writing the first prompt…" : a.status === "failed" ? `This render failed: ${a.error ?? render?.error ?? "unknown"}` : render?.status === "queued" || a.status === "queued" ? (detail.worker.online ? "Queued — the PC picks it up next." : "Queued — waiting for the PC worker to come online.") : render?.status === "done" ? "Rendered — the clip is stored on the PC only. Open the Lab on that PC to play it." : "Rendering on the PC…"}
            </div>
          )}
        </div>
      </div>

      <div className="row" style={{ gap: 10, marginTop: 12, flexWrap: "wrap" }}>
        <button type="button" className="btn" onClick={playBoth} disabled={!clip}>{playing ? <><Pause size={13} /> Pause both</> : <><Play size={13} /> Play both together</>}</button>
        <div className="rb-attempts" role="group" aria-label="Attempts" style={{ marginTop: 0 }}>
          {rec.attempts.map((x, i) => (
            <button key={x.n} type="button" aria-pressed={i === pick} data-win={rec.status === "matched" && i === rec.best} onClick={() => setPick(i)}>
              <span>Attempt {x.n}</span>
              <b>{x.match ? x.match.overall.toFixed(1) : x.status === "failed" ? "failed" : "…"}</b>
            </button>
          ))}
        </div>
      </div>

      {a ? (
        <div className="rb-detail">
          <div className="grid" style={{ gap: 10, alignContent: "start" }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="eyebrow">The prompt that made attempt {a.n}</span>
              <button type="button" className="btn ghost sm" onClick={() => void copy()}><Copy size={11} /> {copied ? "Copied" : "Copy"}</button>
            </div>
            <div className="rb-prompt">{a.prompt}</div>
            {a.changed ? <div className="muted" style={{ fontSize: 13 }}><b style={{ color: "var(--ink)" }}>Changed from attempt {a.n - 1}:</b> {a.changed}</div> : null}
            {render ? <span className="muted mono" style={{ fontSize: 11 }}>seed {render.seed}{render.renderSeconds ? ` · rendered in ${(render.renderSeconds / 60).toFixed(1)} min` : ""} · {when(a.createdAt)}</span> : null}
          </div>
          <div className="grid" style={{ gap: 12, alignContent: "start" }}>
            <div>
              <span className="eyebrow">The skill that wrote it</span>
              <div className="rb-skill" style={{ marginTop: 6 }}>
                <b>{a.skill.cardName}</b>
                {a.skill.cardId ? <Chip tone="amber">{a.skill.version ? `v${a.skill.version}` : "card file"}</Chip> : null}
                <Chip>Master Guide v{a.skill.guideVersion}</Chip>
                <span className="muted" style={{ fontSize: 12, flexBasis: "100%" }}>
                  Text from {FROM_TEXT[a.skill.from]} · written by {a.skill.writer === "compiled" ? "the Master Guide's compiler (no AI writer was available)" : a.skill.writer} · {a.skill.lessonIds.length} lesson{a.skill.lessonIds.length === 1 ? "" : "s"} from the knowledge base
                </span>
              </div>
              <button type="button" className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => setShowSkill((v) => !v)}>{showSkill ? "Hide" : "Show"} the skill text it followed</button>
              {showSkill ? <div className="rb-skill-text">{a.skill.text}</div> : null}
            </div>
            {a.match ? (
              <div>
                <span className="eyebrow">Compared with the original</span>
                <div className="rb-aspects" style={{ marginTop: 8 }}>
                  {ASPECTS.filter((k) => a.match!.aspects[k]).map((k) => {
                    const v = a.match!.aspects[k]!;
                    return (
                      <div key={k} title={v.note}>
                        <span className="dim">{ASPECT_LABEL[k]}</span>
                        <span className="meter"><i style={{ width: `${v.value * 10}%`, background: scoreColor(v.value) }} /></span>
                        <span className="mono" style={{ textAlign: "right" }}>{v.value.toFixed(1)}</span>
                      </div>
                    );
                  })}
                </div>
                {a.match.summary ? <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>{a.match.summary}</p> : null}
                {a.match.fixes.length ? (
                  <div style={{ marginTop: 8, fontSize: 13 }}>
                    <b style={{ color: "var(--ink)" }}>{rec.attempts[pick + 1] ? `Fixed in attempt ${a.n + 1}:` : "To change next:"}</b>
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{a.match.fixes.map((f, i) => <li key={i}>{f}</li>)}</ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
