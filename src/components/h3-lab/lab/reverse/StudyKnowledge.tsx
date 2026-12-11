"use client";

// The Study of one reference, and what Reverse Engineer knows overall.

import { useEffect, useMemo, useState } from "react";
import { Repeat2 } from "lucide-react";
import { Chip, Empty, Panel, when } from "../ui";
import type { Brain } from "./useBrain";
import { CONFIDENCE_RANK, KIND_LABEL, PRODUCTION_LABEL, PRODUCTION_TYPES, type Confidence, type KnowledgeEntry, type ProductionType, type Study } from "@/lib/video-knowledge/types";

const CONF_TONE: Record<Confidence, "good" | "amber" | undefined> = { proven: "good", tested: "amber", hypothesis: undefined, retired: undefined };

function KindChip({ kind }: { kind: KnowledgeEntry["kind"] }) {
  return <Chip tone={kind === "failure" ? "bad" : kind === "capability" ? "warn" : undefined}>{KIND_LABEL[kind]}</Chip>;
}

// ----- Study ---------------------------------------------------------------------------------

export function StudyPanel({ brain, studyId, onSelect, onRecreate }: { brain: Brain; studyId: string | null; onSelect: (id: string) => void; onRecreate: (study: Study, scene: number) => void }) {
  const [study, setStudy] = useState<Study | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setStudy(null);
    setErr(null);
    if (!studyId) return;
    let alive = true;
    fetch(`/api/video-knowledge/study?id=${encodeURIComponent(studyId)}`)
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as { study?: Study; error?: string };
        if (!r.ok || !j.study) throw new Error(j.error ?? `HTTP ${r.status}`);
        if (alive) setStudy(j.study);
      })
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : "Could not load that Study."));
    return () => {
      alive = false;
    };
  }, [studyId]);

  const picker = brain.studies.length ? (
    <select className="in" aria-label="Pick a Study" value={studyId ?? ""} onChange={(e) => onSelect(e.target.value)} style={{ maxWidth: 260 }}>
      {brain.studies.map((s) => (
        <option key={s.id} value={s.id}>
          {s.title} · {when(s.createdAt)}
        </option>
      ))}
    </select>
  ) : null;

  if (!studyId) {
    return (
      <Panel title="Study">
        <Empty title="Nothing studied yet.">Paste a link or drop a video above. The Study says why it works, how it is paced, what you hear, and how to rebuild it with your engines.</Empty>
      </Panel>
    );
  }

  return (
    <Panel
      title={study ? <>Study · <span style={{ color: "var(--ink)" }}>{study.title}</span></> : "Study"}
      meta={study ? `${study.scenes.length} shot${study.scenes.length === 1 ? "" : "s"} · ${study.watchedVideo ? "watched with audio" : "not watched"}` : undefined}
      actions={picker}
    >
      {err ? <div className="notice bad">{err}</div> : !study ? <p className="muted">Loading the Study…</p> : (
        <div className="grid" style={{ gap: 14 }}>
          {study.notice ? <div className="notice">{study.notice} Nothing from this Study was filed as knowledge.</div> : null}
          <dl className="rb-kv">
            <dt>Why it works</dt><dd>{study.hook || "—"}</dd>
            <dt>Pacing</dt><dd>{study.pacing || "—"}</dd>
            <dt>Audio</dt><dd>{study.audio || "—"}</dd>
            {study.dialogue ? <><dt>Dialogue</dt><dd>“{study.dialogue}”</dd></> : null}
            {study.textOnScreen && study.textOnScreen !== "none" ? <><dt>On screen</dt><dd>{study.textOnScreen}</dd></> : null}
            <dt>Shots</dt>
            <dd>
              <div className="rb-rows">
                {study.scenes.map((sc, i) => (
                  <div key={i} style={{ gridTemplateColumns: "84px minmax(0,1fr) auto" }}>
                    <span className="mono muted">{sc.start.toFixed(1)}–{sc.end.toFixed(1)}s</span>
                    <span>{sc.what}<span className="rb-sub">{sc.camera}</span></span>
                    <button type="button" className="btn sm" onClick={() => onRecreate(study, i)} disabled={!study.video} title={study.video ? "Rebuild this shot on H3 until it matches" : "This Study's video was not kept — study it again to recreate it"}>
                      <Repeat2 size={12} /> Recreate
                    </button>
                  </div>
                ))}
              </div>
            </dd>
            <dt>Rebuild</dt>
            <dd>
              {study.recreation.approach === "split-shots" ? "Split into shots" : "One continuous generation"} — {study.recreation.why}
              {study.recreation.steps.length ? <ol>{study.recreation.steps.map((s, i) => <li key={i}>{s}</li>)}</ol> : null}
            </dd>
            {study.recreation.missing.length ? <><dt>Missing</dt><dd className="rb-missing">{study.recreation.missing.join(" · ")}</dd></> : null}
          </dl>
          <div>
            <span className="eyebrow">Lessons {study.watchedVideo ? "filed" : "it would have filed"} · {study.lessons.length}</span>
            <div className="rb-rows k" style={{ marginTop: 6 }}>
              {study.lessons.map((l, i) => (
                <div key={i}>
                  <span><KindChip kind={l.kind} /></span>
                  <span><b>{l.title}</b><span className="rb-sub">{l.body.slice(0, 180)}{l.body.length > 180 ? "…" : ""}</span></span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

// ----- Knowledge -----------------------------------------------------------------------------

export function KnowledgePanel({ brain, full = false }: { brain: Brain; full?: boolean }) {
  const [types, setTypes] = useState<ProductionType[]>([]);
  const [showAll, setShowAll] = useState(full);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const s = brain.stats;

  const list = useMemo(() => {
    const live = brain.entries.filter((e) => e.confidence !== "retired" && (!types.length || e.types.some((t) => types.includes(t))));
    return live.sort((a, b) => CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence] || (a.kind === "failure" ? -1 : 0) - (b.kind === "failure" ? -1 : 0) || b.updatedAt.localeCompare(a.updatedAt));
  }, [brain.entries, types]);

  const setConfidence = async (id: string, confidence: Confidence) => {
    setBusy(id);
    setErr(null);
    try {
      const r = await fetch("/api/video-knowledge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confidence", id, confidence, note: `Set to ${confidence} by the owner.` }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${r.status}`);
      await brain.reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not change that.");
    } finally {
      setBusy(null);
    }
  };

  const total = s ? s.byConfidence.proven + s.byConfidence.tested + s.byConfidence.hypothesis : 0;
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`;
  const shown = showAll ? list : list.slice(0, 6);

  return (
    <Panel title="What it knows" meta={s ? `${s.entries} lessons · ${s.studies} studies · ${s.failures} failures` : undefined}>
      {!s || !s.entries ? (
        <Empty title="It has not learned anything yet.">Each watched Study files techniques, failure patterns, templates and missing capabilities here, tagged by the kind of production.</Empty>
      ) : (
        <div className="grid" style={{ gap: 4 }}>
          <div className="rb-trust" role="img" aria-label={`${s.byConfidence.proven} proven, ${s.byConfidence.tested} tested, ${s.byConfidence.hypothesis} hypotheses`}>
            <i style={{ width: pct(s.byConfidence.proven), background: "var(--good)" }} />
            <i style={{ width: pct(s.byConfidence.tested), background: "var(--amber)" }} />
            <i style={{ width: pct(s.byConfidence.hypothesis), background: "var(--line-2)" }} />
          </div>
          <div className="rb-legend">
            <span style={{ color: "var(--good)" }}>{s.byConfidence.proven} proven</span>
            <span style={{ color: "var(--amber)" }}>{s.byConfidence.tested} tested</span>
            <span className="muted">{s.byConfidence.hypothesis} hypotheses</span>
            {s.missingCapabilities ? <span style={{ color: "var(--warn)" }}>{s.missingCapabilities} missing capabilities</span> : null}
          </div>
          <div className="rb-types" role="group" aria-label="Filter by kind of production">
            {PRODUCTION_TYPES.filter((t) => s.byType[t] > 0).map((t) => (
              <button key={t} type="button" aria-pressed={types.includes(t)} onClick={() => setTypes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))}>
                {PRODUCTION_LABEL[t]} {s.byType[t]}
              </button>
            ))}
          </div>
          {err ? <div className="notice bad">{err}</div> : null}
          <div className="rb-rows k">
            {shown.map((e) => (
              <div key={e.id}>
                <span><KindChip kind={e.kind} /></span>
                <span>
                  <b>{e.title}</b>
                  <span className="rb-sub">{e.types.map((t) => PRODUCTION_LABEL[t]).join(" · ")}{e.engines.length ? ` · ${e.engines.join(", ")}` : ""} · {e.evidence.length} evidence{full ? <><br />{e.body}</> : null}</span>
                  <span className="rb-conf">
                    <Chip tone={CONF_TONE[e.confidence]}>{e.confidence}</Chip>
                    {e.confidence !== "proven" ? <button type="button" className="btn ghost sm" disabled={busy === e.id} onClick={() => void setConfidence(e.id, e.confidence === "hypothesis" ? "tested" : "proven")}>Mark {e.confidence === "hypothesis" ? "tested" : "proven"}</button> : null}
                    <button type="button" className="btn ghost sm" disabled={busy === e.id} onClick={() => void setConfidence(e.id, "retired")}>Retire</button>
                  </span>
                </span>
              </div>
            ))}
          </div>
          {list.length > shown.length ? <button type="button" className="btn ghost sm" style={{ justifySelf: "start" }} onClick={() => setShowAll(true)}>Show all {list.length}</button> : null}
        </div>
      )}
    </Panel>
  );
}
