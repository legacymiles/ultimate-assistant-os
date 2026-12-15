"use client";

// The Skill Lab — each workflow's Reverse Engineer folder, made visible:
// Original References · Skill Versions · Test Attempts · Best Results ·
// Quality Reports · Final System Prompt. A test is a REAL render on the
// owner's GPU, looked at by a reviewer frame by frame; nothing is scored that
// nobody saw, attempts are never overwritten, and the budget stops the loop.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Columns2, FileText, Folder, FolderOpen, GitCompare, ImagePlus, Loader2, Play, RefreshCw, Sparkles, Square, Trash2, Wand2 } from "lucide-react";
import { NumberTicker } from "../magicui/number-ticker";
import { bridgeStatus } from "@/lib/studio/render";
import { folderTree, PASS_MARK, skillText } from "@/lib/video-director/director";
import { RUBRIC_LABEL } from "@/lib/video-director/workflows";
import { api, looksOf, mediaUrl, newId, renderShots, shrinkImage, storeFile } from "@/lib/video-director/client";
import type { Attempt, DirectorWorkflow, LabFolder } from "@/lib/video-director/types";
import { ago, FeatureRail, scoreColor } from "./parts";

const pad = (n: number) => String(n).padStart(3, "0");

export function SkillLab({ workflows, initial, authorOpen, autoTest, onWorkflows, onUse }: { workflows: DirectorWorkflow[]; initial?: string; authorOpen?: boolean; autoTest?: boolean; onWorkflows: () => Promise<DirectorWorkflow[]>; onUse: (w: DirectorWorkflow) => void }) {
  const [wfId, setWfId] = useState(initial && workflows.some((w) => w.id === initial) ? initial : workflows[0]?.id);
  const [folder, setFolder] = useState<LabFolder | null>(null);
  const [run, setRun] = useState("");
  const [err, setErr] = useState("");
  const [concept, setConcept] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [auto, setAuto] = useState(false);
  const [gpu, setGpu] = useState<boolean | null>(null);
  const [sentence, setSentence] = useState("");
  const [authored, setAuthored] = useState<{ research: { title: string; url: string }[]; filled: string[]; by: string } | null>(null);
  const stop = useRef(false);
  const authorRef = useRef<HTMLDivElement>(null);
  const w = workflows.find((x) => x.id === wfId);

  useEffect(() => {
    bridgeStatus().then((s) => setGpu(s.ok)).catch(() => setGpu(false));
  }, []);
  useEffect(() => {
    if (authorOpen) authorRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [authorOpen]);
  useEffect(() => {
    if (!wfId) return;
    let live = true;
    setFolder(null);
    setPicked([]);
    setErr("");
    api.lab(wfId).then((r) => live && setFolder(r.folder), (e) => live && setErr(e instanceof Error ? e.message : "The lab couldn't be read."));
    return () => {
      live = false;
    };
  }, [wfId]);

  /** One real attempt: plan → render on the GPU → file the clips → judge. */
  const attemptOnce = useCallback(async (wf: DirectorWorkflow): Promise<LabFolder | null> => {
    setRun("Writing the test shot from the skill…");
    const plan = await api.labAction<{ folder: LabFolder; n: number; prompts: string[]; aspect: string; durationSec: number }>({ action: "plan", wf: wf.id, concept: concept.trim() || undefined, shots: 1 });
    setFolder(plan.folder);
    const refs = plan.folder.references.filter((r) => r.thumb).map((r) => r.thumb!).slice(0, 3);
    const t0 = Date.now();
    setRun(`Attempt ${pad(plan.n)} — rendering on your GPU (about ${plan.prompts.length * 6} min)…`);
    const results = await renderShots(
      plan.prompts.map((prompt, i) => ({ id: `a${plan.n}-${i}`, title: `${wf.name} test ${pad(plan.n)}.${i + 1}`, prompt, durationSec: plan.durationSec, aspect: plan.aspect, refs: { subjects: refs, characters: [] } })),
      () => {},
    );
    const ok = results.filter((r) => r.ok && r.blob && r.url);
    if (!ok.length) {
      const r = await api.labAction({ action: "fail", wf: wf.id, n: plan.n, failure: results[0]?.error ?? "The render didn't finish." });
      setFolder(r.folder);
      return r.folder;
    }
    setRun(`Attempt ${pad(plan.n)} — saving the clip and reading its frames…`);
    const clips: string[] = [];
    const frames: string[] = [];
    const posters: string[] = [];
    for (const [i, r] of ok.entries()) {
      clips.push(await storeFile("lab", `${wf.id}/attempt-${pad(plan.n)}`, `clip-${i + 1}.mp4`, r.blob!));
      const look = await looksOf(r.url!);
      frames.push(...look.frames);
      if (look.poster) posters.push(look.poster);
    }
    setRun(`Attempt ${pad(plan.n)} — the reviewer is looking at ${frames.length} frames…`);
    const judged = await api.labAction<{ folder: LabFolder; unseen?: string }>({ action: "judge", wf: wf.id, n: plan.n, frames: frames.slice(0, 12), clips, posters, gpuSec: Math.round((Date.now() - t0) / 1000) });
    setFolder(judged.folder);
    if (judged.unseen) setErr(judged.unseen);
    return judged.folder;
  }, [concept]);

  const runOne = async () => {
    if (!w) return;
    setErr("");
    stop.current = false;
    try {
      await attemptOnce(w);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The test couldn't run.");
      const data = (e as { data?: { folder?: LabFolder } }).data;
      if (data?.folder) setFolder(data.folder);
    } finally {
      setRun("");
    }
  };

  /** Test → revise → test, until it passes or the budget is gone. */
  const runUntilPass = async () => {
    if (!w) return;
    setErr("");
    setAuto(true);
    stop.current = false;
    let wf = w;
    try {
      for (let round = 0; round < 24 && !stop.current; round += 1) {
        const f = await attemptOnce(wf);
        if (!f || f.status === "validated" || stop.current) break;
        if (f.budget.used >= f.budget.maxRenders) {
          setErr(`Budget reached (${f.budget.used}/${f.budget.maxRenders} renders) before ${PASS_MARK}/10. Raise it to keep going.`);
          break;
        }
        const last = [...f.attempts].reverse().find((a) => a.status === "scored");
        if (last && last.skillVersion === wf.skill.version) {
          setRun("Revising the skill from what the reviewer saw…");
          const rev = await api.labAction<{ folder: LabFolder; skill: DirectorWorkflow["skill"] }>({ action: "revise", wf: wf.id });
          setFolder(rev.folder);
          wf = { ...wf, skill: rev.skill };
          await onWorkflows();
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The loop stopped.");
    } finally {
      setRun("");
      setAuto(false);
    }
  };

  const revise = async () => {
    if (!w) return;
    setRun("Revising the skill from the last review…");
    setErr("");
    try {
      const r = await api.labAction<{ folder: LabFolder }>({ action: "revise", wf: w.id });
      setFolder(r.folder);
      await onWorkflows();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "It couldn't be revised.");
    } finally {
      setRun("");
    }
  };

  const setBudget = async (max: number) => {
    if (!w) return;
    const r = await api.labAction({ action: "budget", wf: w.id, maxRenders: max });
    setFolder(r.folder);
  };

  const addRefs = async (files: FileList | null) => {
    if (!w || !folder || !files) return;
    const items = [...folder.references];
    for (const f of [...files].slice(0, 6)) if (f.type.startsWith("image/")) items.push({ id: newId("ref"), name: f.name, kind: "image", role: "style", thumb: await shrinkImage(f, 640) });
    const r = await api.labAction({ action: "refs", wf: w.id, refs: items });
    setFolder(r.folder);
  };

  const author = async () => {
    setRun("Researching the format and writing its specialist skill…");
    setErr("");
    setAuthored(null);
    try {
      const r = await api.author(sentence);
      setAuthored({ research: r.research, filled: r.filled, by: r.by });
      await onWorkflows();
      setWfId(r.workflow.id);
      setSentence("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The workflow couldn't be made.");
    } finally {
      setRun("");
    }
  };

  // Arrived from Reverse Engineer's "Run a test attempt": one real attempt, once, when the GPU is there.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!autoTest || autoRan.current || !folder || !w || gpu === null || run) return;
    autoRan.current = true;
    if (gpu) void runOne();
    else setErr("The local renderer isn't running on this PC, so the test couldn't start. Start tools/studio-bridge, then press Run a test attempt.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTest, folder, w, gpu, run]);

  const tree = useMemo(() => (w && folder ? folderTree(w, folder) : null), [w, folder]);
  const best = folder?.attempts.find((a) => a.n === folder.best);
  const compare = folder ? picked.map((n) => folder.attempts.find((a) => a.n === n)).filter((a): a is Attempt => Boolean(a)) : [];
  const busy = Boolean(run);

  return (
    <div className="vd-lab">
      <h1 className="vd-h2">
        <span className="vd-grad-text">Skill </span>
        <span className="vd-pink-text">Lab</span>
      </h1>
      <p className="vd-sub">Every workflow is a specialist skill. Here it is tested on real H3 renders, scored on 8 things, and improved until it passes {PASS_MARK}/10 — within a budget you set.</p>

      <FeatureRail
        page="lab"
        items={[
          { icon: Play, label: "Run a real test", line: "One H3 render, scored frame by frame" },
          { icon: GitCompare, label: "Compare attempts", line: "Tick two attempts to put them side by side" },
          { icon: RefreshCw, label: "Revise the skill", line: "A new version from what the review saw" },
          { icon: Wand2, label: "New workflow", line: "One sentence becomes a tested specialist", onClick: () => authorRef.current?.scrollIntoView({ behavior: "smooth" }) },
        ]}
      />

      <div className="vd-lab-grid">
        <nav className="vd-wf-list" aria-label="Workflows">
          {workflows.map((x) => (
            <button key={x.id} type="button" className="vd-wf-item" aria-current={x.id === wfId} onClick={() => setWfId(x.id)}>
              <img src={x.image} alt="" />
              <div>
                <b>{x.name}</b>
                <span>
                  v{x.skill.version}
                  {x.custom ? " · yours" : ""}
                </span>
              </div>
            </button>
          ))}
        </nav>

        <div style={{ minWidth: 0 }}>
          {w && (
            <div className="vd-lab-head" data-component="@magicui/number-ticker">
              <img src={w.image} alt="" />
              <div className="vd-lab-head-main">
                <h2>{w.name}</h2>
                <p>{w.tagline}</p>
                <span className={`vd-badge ${folder?.status ?? ""}`}>{folder ? { untested: "Not tested yet", testing: "Rendering a test", validated: `Validated ≥ ${PASS_MARK}`, "below-bar": `Below ${PASS_MARK} so far` }[folder.status] : "Loading…"}</span>
                <div className="vd-kv">
                  <div>
                    <b>{best?.overall != null ? <NumberTicker value={best.overall} decimalPlaces={1} /> : "—"}</b>
                    Best score
                  </div>
                  <div>
                    <b>{folder?.attempts.length ?? 0}</b>
                    Attempts
                  </div>
                  <div>
                    <b>v{w.skill.version}</b>
                    Live skill
                  </div>
                  <div>
                    <b>
                      {folder?.budget.used ?? 0}/{folder?.budget.maxRenders ?? 6}
                    </b>
                    Renders used
                  </div>
                </div>
                <div className="vd-meter" aria-label="Test budget used">
                  <i style={{ width: `${folder ? Math.min(100, (folder.budget.used / folder.budget.maxRenders) * 100) : 0}%` }} />
                </div>
                <div className="vd-act-row" style={{ marginTop: 16 }}>
                  <div className="vd-box" style={{ flex: "1 1 320px" }}>
                    <input value={concept} onChange={(e) => setConcept(e.target.value.slice(0, 800))} placeholder={`Test concept (blank = the skill's own: “${w.skill.testConcept.slice(0, 60)}…”)`} aria-label="Test concept" />
                  </div>
                </div>
                <div className="vd-act-row" style={{ marginTop: 12 }}>
                  <button type="button" className="vd-cta" data-primary disabled={busy || gpu === false || !folder} onClick={() => void runOne()}>
                    {busy && !auto ? <Loader2 size={18} className="vd-spin" aria-hidden /> : <Play size={18} aria-hidden />} Run a test attempt
                  </button>
                  {auto ? (
                    <button type="button" className="vd-btn danger" onClick={() => (stop.current = true)}>
                      <Square size={15} aria-hidden /> Stop after this attempt
                    </button>
                  ) : (
                    <button type="button" className="vd-btn" disabled={busy || gpu === false || !folder} onClick={() => void runUntilPass()}>
                      <Sparkles size={15} aria-hidden /> Test until it passes
                    </button>
                  )}
                  <button type="button" className="vd-btn" disabled={busy} onClick={() => void revise()}>
                    <RefreshCw size={15} aria-hidden /> Revise skill
                  </button>
                  <button type="button" className="vd-btn" onClick={() => onUse(w)}>
                    Use this workflow
                  </button>
                </div>
                <p className="vd-status" style={{ marginTop: 10 }}>
                  {run || (gpu === false ? "The local renderer isn't running on this PC — tests need it (tools/studio-bridge)." : `Each attempt is one ${w.skill.h3.shotSec[0]}s H3 render on your GPU (free, about 6 min). The budget caps how many a skill may use.`)}
                </p>
                {err && <p className="vd-note" role="alert">{err}</p>}
              </div>
            </div>
          )}

          {folder && w && (
            <>
              <div className="vd-block">
                <h3>
                  Test attempts
                  <span className="vd-act-row">
                    <label className="vd-status" htmlFor="vd-budget">Budget</label>
                    <select id="vd-budget" className="vd-select" value={folder.budget.maxRenders} onChange={(e) => void setBudget(Number(e.target.value))}>
                      {[3, 6, 9, 12, 18, 24].map((n) => (
                        <option key={n} value={n}>{n} renders</option>
                      ))}
                    </select>
                  </span>
                </h3>
                {folder.attempts.length === 0 ? (
                  <div className="vd-empty">
                    <div>
                      <b>No attempts yet</b>
                      Run a test: the skill writes the shot, your GPU renders it, a reviewer scores 8 frames. Nothing is scored that nobody looked at.
                    </div>
                  </div>
                ) : (
                  <div className="vd-attempts">
                    {[...folder.attempts].reverse().map((a) => (
                      <AttemptCard key={a.n} a={a} best={a.n === folder.best} picked={picked.includes(a.n)} onPick={() => setPicked((p) => (p.includes(a.n) ? p.filter((x) => x !== a.n) : [...p, a.n].slice(-2)))} />
                    ))}
                  </div>
                )}
              </div>

              {compare.length === 2 && (
                <div className="vd-block">
                  <h3>
                    <span>
                      <Columns2 size={18} aria-hidden /> Attempt {pad(compare[0].n)} vs {pad(compare[1].n)}
                    </span>
                    <button type="button" className="vd-btn" onClick={() => setPicked([])}>Clear</button>
                  </h3>
                  <div className="vd-compare">
                    {compare.map((a) => (
                      <AttemptCard key={a.n} a={a} best={a.n === folder.best} picked onPick={() => setPicked((p) => p.filter((x) => x !== a.n))} />
                    ))}
                  </div>
                </div>
              )}

              <div className="vd-block">
                <h3>Reverse Engineer folder</h3>
                {tree && (
                  <div className="vd-tree" aria-label={tree.path}>
                    <div className="vd-tree-row"><FolderOpen size={17} aria-hidden /> <b>{tree.path}</b></div>
                    {tree.children!.map((c) => (
                      <div key={c.path}>
                        <div className="vd-tree-row" style={{ paddingLeft: 30 }}>
                          {c.count ? <FolderOpen size={17} aria-hidden /> : <Folder size={17} aria-hidden />} {c.name}
                          <span className="n">{c.count ?? 0}</span>
                        </div>
                        {c.children?.map((g) => (
                          <div key={g.path} className="vd-tree-row" style={{ paddingLeft: 58 }}>
                            <FileText size={15} aria-hidden /> {g.name}
                            <span className="n" style={{ color: scoreColor(g.score) }}>{g.score != null ? `${g.score}/10` : "not scored"}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
                <div className="vd-act-row" style={{ marginTop: 14 }}>
                  <label className="vd-btn" style={{ cursor: "pointer" }}>
                    <ImagePlus size={15} aria-hidden /> Add original references
                    <input type="file" accept="image/*" multiple hidden onChange={(e) => void addRefs(e.target.files)} />
                  </label>
                  {folder.references.map((r) => (
                    <span key={r.id} className="vd-face" style={{ width: 64, height: 64 }}>
                      {r.thumb && <img src={r.thumb} alt={r.name} />}
                      <button type="button" className="vd-face-x" aria-label={`Remove ${r.name}`} title="Remove" onClick={async () => setFolder((await api.labAction({ action: "refs", wf: w.id, refs: folder.references.filter((x) => x.id !== r.id) })).folder)}>
                        <i><Trash2 size={12} /></i>
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="vd-block">
                <h3>Skill versions</h3>
                <div className="vd-list">
                  {[...folder.versions].reverse().map((v) => (
                    <details key={v.version} className="vd-row" style={{ display: "block" }} open={v.version === w.skill.version && folder.versions.length > 1}>
                      <summary style={{ minHeight: 44, display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                        <span className="vd-badge">v{v.version}</span>
                        {v.version === folder.finalVersion && <span className="vd-badge validated">Final</span>}
                        {v.version === w.skill.version && <span className="vd-badge testing">Live</span>}
                        <span style={{ fontSize: 15, color: "var(--vd-ink-2)" }}>{v.reason} · {ago(v.at)}</span>
                      </summary>
                      {v.version > 1 && (
                        <div className="vd-diff" style={{ marginTop: 10 }}>
                          {v.diff.added.map((l) => <span key={`a${l}`} className="add">+ {l}</span>)}
                          {v.diff.removed.map((l) => <span key={`r${l}`} className="rem">− {l}</span>)}
                          {!v.diff.added.length && !v.diff.removed.length && <span>No line changed.</span>}
                        </div>
                      )}
                    </details>
                  ))}
                </div>
              </div>

              <div className="vd-block">
                <h3>{folder.finalVersion ? `Final system prompt (v${folder.finalVersion})` : `Live system prompt (v${w.skill.version}) — not final until a test passes ${PASS_MARK}`}</h3>
                <div className="vd-skill-text">{skillText(w, folder.versions.find((v) => v.version === folder.finalVersion)?.skill ?? w.skill)}</div>
              </div>
            </>
          )}

          <div className="vd-block" ref={authorRef} style={{ scrollMarginTop: 20 }}>
            <h3>Make a new workflow from one sentence</h3>
            <p className="vd-sub" style={{ marginTop: -6, marginBottom: 14 }}>It researches the format, writes the specialist (system prompt, method, assets, cinematography, continuity, H3 strategy, scorecard), saves it, and opens it here to test on H3.</p>
            <div className="vd-author">
              <div className="vd-box">
                <input value={sentence} onChange={(e) => setSentence(e.target.value.slice(0, 400))} placeholder="e.g. Anime-style fight scenes with speed lines and impact frames" aria-label="Describe the new workflow" onKeyDown={(e) => e.key === "Enter" && sentence.trim().split(/\s+/).length >= 3 && !busy && void author()} />
              </div>
              <button type="button" className="vd-btn solid" style={{ minHeight: 56 }} disabled={busy || sentence.trim().split(/\s+/).length < 3} onClick={() => void author()}>
                <Wand2 size={16} aria-hidden /> Create workflow
              </button>
            </div>
            {authored && (
              <div className="vd-act">
                <b>{authored.by === "ai" ? "Written and saved — now test it above." : "Saved from the nearest starter (no AI answered) — test it, then revise."}</b>
                {authored.filled.length > 0 && <p>Completed from the nearest starter: {authored.filled.join(", ")}.</p>}
                {authored.research.length > 0 && (
                  <p>
                    Research read:{" "}
                    {authored.research.map((r, i) => (
                      <span key={r.url}>
                        {i ? " · " : ""}
                        <a href={r.url} target="_blank" rel="noreferrer" style={{ color: "var(--vd-pink-soft)" }}>{r.title.slice(0, 60)}</a>
                      </span>
                    ))}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AttemptCard({ a, best, picked, onPick }: { a: Attempt; best: boolean; picked: boolean; onPick: () => void }) {
  return (
    <article className={`vd-attempt${best ? " best" : ""}${picked ? " picked" : ""}`}>
      <div className="vd-attempt-media">
        {a.clips[0] ? <video src={mediaUrl(a.clips[0])} poster={a.posters[0]} controls preload="none" playsInline /> : a.status === "rendering" ? <div style={{ display: "grid", placeItems: "center", height: "100%" }}><span className="vd-thinking"><i /><i /><i /> Rendering</span></div> : <div style={{ display: "grid", placeItems: "center", height: "100%", color: "var(--vd-ink-3)" }}>No clip</div>}
      </div>
      <div className="vd-attempt-body">
        <div className="vd-attempt-top">
          <b>Attempt {pad(a.n)}</b>
          <span className="vd-badge">skill v{a.skillVersion}</span>
          {best && <span className="vd-badge validated">Best</span>}
          <span className="vd-big" style={{ color: scoreColor(a.overall) }}>{a.overall != null ? a.overall.toFixed(1) : a.status === "failed" ? "—" : "…"}</span>
        </div>
        {a.status === "failed" && <p className="vd-note" style={{ margin: 0 }}>Not scored: {a.failure}</p>}
        {a.scores.length > 0 && (
          <div className="vd-bars">
            {a.scores.map((s) => (
              <div key={s.id} className="vd-bar" title={s.note}>
                {RUBRIC_LABEL[s.id]}
                <div className="vd-meter"><i style={{ width: `${s.score * 10}%`, background: scoreColor(s.score) }} /></div>
                <em>{s.score}</em>
              </div>
            ))}
          </div>
        )}
        {a.problems.length > 0 && (
          <ol className="vd-problems">
            {a.problems.slice(0, 3).map((p) => <li key={p}>{p}</li>)}
          </ol>
        )}
        <details style={{ fontSize: 15, color: "var(--vd-ink-2)" }}>
          <summary style={{ minHeight: 36, display: "flex", alignItems: "center", cursor: "pointer" }}>Prompt and details</summary>
          {a.prompts.map((p, i) => <p key={i} style={{ margin: "6px 0" }}>{p}</p>)}
          <p style={{ margin: 0 }}>{a.judgedBy ? `Reviewed by ${a.judgedBy}` : ""}{a.gpuSec ? ` · ${Math.round(a.gpuSec / 60)} min on the GPU` : ""} · {ago(a.at)}</p>
        </details>
        <button type="button" className="vd-btn" aria-pressed={picked} onClick={onPick}>
          <GitCompare size={15} aria-hidden /> {picked ? "In comparison" : "Compare"}
        </button>
      </div>
    </article>
  );
}
