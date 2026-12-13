"use client";

// ---------------------------------------------------------------------------
// Game Studio › Projects — the one place a game is made.
//
// Every game is a project: its references and what was seen in them, the
// editable blueprint, the asset manifest, the engine choice, and the evidence
// (real playtest runs with their captures, visual QA reports, issues,
// versions). Jarvis's game_studio tool, Claude Code's game_* connector tools
// and this page all run the same operations (src/lib/game-studio/server/ops.ts),
// so a game has one project whichever door it came in by.
//
// Layout: projects + "New game" on the left; on the right the live game in a
// frame (Border Beam, Magic UI) with its preview links, the pipeline strip, a
// panel rail with every section named, and the open panel.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import { NumberTicker } from "@/components/ui/number-ticker";
import { GATE_LABEL, latestScorecard, type Gate } from "@/lib/game-studio/gates";
import { CATEGORY_FLOOR, evaluate } from "@/lib/game-studio/scorecard";
import type { AssetEntry, GameProject, RecreationMode, SectionId, Stage } from "@/lib/game-studio/types";
import {
  STATUS_LABEL,
  TABS,
  assetCounts,
  captureSrc,
  isTab,
  manifestRows,
  previewLinks,
  regenerateRequest,
  runSummary,
  runsNewestFirst,
  stageStrip,
  type AssetFilter,
  type TabId,
} from "@/lib/game-studio/workspace";
import "./game-projects.css";

interface Row {
  id: string;
  title: string;
  forWhom?: string;
  mode: RecreationMode;
  engine: string;
  stage: Stage;
  next: string;
  passed: number;
  gates: number;
  updatedAt: string;
  openIssues: number;
}
interface View {
  project: GameProject;
  stage: Stage;
  next: string;
  gates: Gate[];
}

async function op<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch("/api/game-studio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `Game Studio answered ${r.status}.`);
  return j;
}

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

function readUrl(): { p: string | null; tab: TabId } {
  if (typeof window === "undefined") return { p: null, tab: "pipeline" };
  const q = new URLSearchParams(window.location.search);
  const t = q.get("tab");
  return { p: q.get("p"), tab: isTab(t) ? t : "pipeline" };
}

function writeUrl(p: string | null, tab: TabId) {
  const q = new URLSearchParams(window.location.search);
  if (p) q.set("p", p);
  q.set("tab", tab);
  window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
}

export function GameProjects() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("pipeline");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(0);
  const [busy, setBusy] = useState("");

  const loadList = useCallback(async () => {
    const r = await fetch("/api/game-studio");
    const j = (await r.json().catch(() => ({}))) as { projects?: Row[]; error?: string };
    if (!r.ok) throw new Error(j.error ?? `Game Studio answered ${r.status}.`);
    setRows(j.projects ?? []);
    return j.projects ?? [];
  }, []);

  const open = useCallback(async (id: string, t?: TabId) => {
    setSel(id);
    setPreview(0);
    if (t) setTab(t);
    writeUrl(id, t ?? readUrl().tab);
    try {
      setView(await op<View>({ op: "get", id }));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    const u = readUrl();
    setTab(u.tab);
    loadList()
      .then((list) => {
        const first = u.p && list.some((x) => x.id === u.p) ? u.p : list[0]?.id;
        if (first) void open(first, u.tab);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [loadList, open]);

  const pickTab = (t: TabId) => {
    setTab(t);
    writeUrl(sel, t);
  };

  const refresh = async () => {
    if (sel) await open(sel);
    await loadList().catch(() => {});
  };

  const fileRequest = async (text: string, extra: Record<string, unknown> = {}) => {
    setBusy("Filing…");
    try {
      const v = await op<View & { created: boolean }>({ op: "request", text, ...extra });
      await loadList();
      await open(v.project.id);
      setBusy(v.created ? "New project made — Claude Code picks it up from here." : "Added to this project's requests.");
    } catch (e) {
      setBusy("");
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const p = view?.project;
  const links = p ? previewLinks(p) : [];
  const link = links[Math.min(preview, links.length - 1)];

  return (
    <div className="gp-root">
      <aside className="gp-side" aria-label="Game projects">
        <h2 className="gp-side-title">Games</h2>
        {rows === null && !error && <p className="gp-muted">Loading your games…</p>}
        {rows?.length === 0 && <p className="gp-muted">No games yet. Start one below.</p>}
        <ul className="gp-list">
          {rows?.map((r) => (
            <li key={r.id}>
              <button type="button" className="gp-row" data-on={r.id === sel ? "1" : undefined} onClick={() => void open(r.id)}>
                <span className="gp-row-title">{r.title}</span>
                <span className="gp-row-meta">
                  {r.forWhom ? `for ${r.forWhom} · ` : ""}
                  {r.engine} · {r.mode}
                </span>
                <span className="gp-row-gates" aria-label={`${r.passed} of ${r.gates} gates passed`}>
                  {Array.from({ length: r.gates }, (_, i) => (
                    <i key={i} data-on={i < r.passed ? "1" : undefined} />
                  ))}
                  <b>
                    {r.passed}/{r.gates} gates
                  </b>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <NewGame onFile={fileRequest} busy={busy} />
      </aside>

      <main className="gp-main">
        {error && (
          <p className="gp-error" role="alert">
            {error}
          </p>
        )}
        {!p && !error && <div className="gp-skeleton" aria-hidden />}
        {p && view && (
          <>
            <header className="gp-head">
              <div>
                <h1 className="gp-title">{p.title}</h1>
                <p className="gp-sub">
                  {p.forWhom ? `For ${p.forWhom} · ` : ""}
                  {p.references.length} references · {p.blueprint.assets.entries.length} assets · {p.runs.length} playtests · updated {when(p.updatedAt)}
                </p>
              </div>
              <div className="gp-mode" role="radiogroup" aria-label="Recreation mode">
                {(["faithful", "creative"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={p.mode === m}
                    className="gp-pill"
                    data-on={p.mode === m ? "1" : undefined}
                    onClick={async () => {
                      setView(await op<View>({ op: "set_mode", id: p.id, mode: m }));
                    }}
                  >
                    {m === "faithful" ? "Faithful recreation" : "Creative improvement"}
                  </button>
                ))}
              </div>
            </header>

            <section className="gp-stage" data-standout aria-label="Live game">
              <div className="gp-stage-links" role="tablist" aria-label="Preview">
                {links.map((l, i) => (
                  <button key={l.url} type="button" role="tab" aria-selected={i === preview} className="gp-pill" data-on={i === preview ? "1" : undefined} onClick={() => setPreview(i)} title={l.what}>
                    {l.label}
                  </button>
                ))}
                {link && (
                  <a className="gp-pill gp-pill-out" href={link.url} target="_blank" rel="noreferrer">
                    Open full screen ↗
                  </a>
                )}
              </div>
              <div className="gp-frame" data-component="magicui/border-beam">
                {link ? (
                  <iframe key={link.url} src={link.url} title={`${p.title} — ${link.label}`} allow="fullscreen; autoplay; gamepad" />
                ) : (
                  <p className="gp-muted gp-frame-empty">Nothing plays yet. Claude Code builds a first playable from the blueprint.</p>
                )}
                <BorderBeam size={120} duration={9} colorFrom="#ffd25e" colorTo="#4fd3ff" />
              </div>
              {link && <p className="gp-caption">{link.what}</p>}
            </section>

            <ol className="gp-strip" aria-label="Pipeline">
              {stageStrip(view.stage).map((s) => (
                <li key={s.id} data-state={s.state}>
                  {s.label}
                </li>
              ))}
            </ol>
            <p className="gp-next">
              <b>Next:</b> {view.next}
            </p>

            <nav className="gp-rail" aria-label="Project panels">
              {TABS.map((t) => (
                <button key={t.id} type="button" className="gp-rail-btn" data-on={tab === t.id ? "1" : undefined} aria-current={tab === t.id ? "page" : undefined} onClick={() => pickTab(t.id)}>
                  <span>{t.label}</span>
                  <small>{t.hint}</small>
                </button>
              ))}
            </nav>

            <section className="gp-panel" aria-label={TABS.find((t) => t.id === tab)?.label}>
              <Panel tab={tab} view={view} onRegenerate={(s, note) => fileRequest(regenerateRequest(p.title, s, note), { id: p.id })} onRefresh={refresh} />
            </section>
          </>
        )}
      </main>
    </div>
  );
}

// ---- new game -----------------------------------------------------------------

function NewGame({ onFile, busy }: { onFile: (text: string, extra: Record<string, unknown>) => Promise<void>; busy: string }) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<RecreationMode>("creative");
  const [images, setImages] = useState<string[]>([]);
  const add = async (files: FileList | null) => {
    if (!files) return;
    const picked = Array.from(files).filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.type)).slice(0, 8 - images.length);
    const urls = await Promise.all(
      picked.map(
        (f) =>
          new Promise<string>((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result));
            r.onerror = () => rej(r.error);
            r.readAsDataURL(f);
          }),
      ),
    );
    setImages((x) => [...x, ...urls].slice(0, 8));
  };
  return (
    <form
      className="gp-new"
      onSubmit={async (e) => {
        e.preventDefault();
        if (text.trim().length < 3) return;
        await onFile(text.trim(), { mode, images });
        setText("");
        setImages([]);
      }}
    >
      <h3>New game or change</h3>
      <label className="gp-label" htmlFor="gp-new-text">
        Describe it, or name a game to improve
      </label>
      <textarea id="gp-new-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="An arena shooter like these clips, but with animals… / Make God's Army's maps darker" />
      <div className="gp-new-row">
        <label className="gp-attach">
          <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => void add(e.target.files)} />
          Add pictures {images.length ? `(${images.length})` : ""}
        </label>
        <select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value as RecreationMode)}>
          <option value="creative">Creative improvement</option>
          <option value="faithful">Faithful recreation</option>
        </select>
      </div>
      <button type="submit" className="gp-go" disabled={text.trim().length < 3}>
        Send to Game Studio
      </button>
      {busy && (
        <p className="gp-muted" role="status">
          {busy}
        </p>
      )}
      <p className="gp-small">Jarvis chat and Claude Code file into the same projects — a game already here gets the request, not a copy.</p>
    </form>
  );
}

// ---- panels ---------------------------------------------------------------------

function Regenerate({ section, onRegenerate }: { section: SectionId; onRegenerate: (s: SectionId, note: string) => Promise<void> }) {
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  return (
    <form
      className="gp-regen"
      onSubmit={async (e) => {
        e.preventDefault();
        await onRegenerate(section, note);
        setSent(true);
        setNote("");
      }}
    >
      <input aria-label={`What to change in the ${section} section`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What to change (optional)" />
      <button type="submit" className="gp-pill">
        {sent ? "Requested ✓" : "Regenerate this section"}
      </button>
    </form>
  );
}

function Updated({ p, s }: { p: GameProject; s: SectionId }) {
  const u = p.blueprint.sections[s];
  return u ? (
    <p className="gp-small">
      Last changed by {u.by} · {when(u.updatedAt)}
      {u.note ? ` · ${u.note}` : ""}
    </p>
  ) : null;
}

/** The 100-point scorecard — the release bar every game is held to (scorecard.ts). */
function ScorecardView({ p }: { p: GameProject }) {
  const card = latestScorecard(p);
  if (!card) {
    return (
      <section className="gp-score" aria-label="Release scorecard">
        <h3 className="gp-h">Release scorecard</h3>
        <p className="gp-small">Not scored yet. Claude Code scores it after a playtest: 100 points over eight categories, every critical test on its own evidence, release at 90+ with nothing critical failing.</p>
      </section>
    );
  }
  const v = evaluate(card);
  return (
    <section className="gp-score" aria-label="Release scorecard" data-ready={v.releaseReady ? "1" : undefined}>
      <h3 className="gp-h">Release scorecard</h3>
      <p className="gp-score-total">
        <strong>{v.total}</strong>/100 · {v.releaseReady ? "Release-ready" : "Not release-ready"} <span className="gp-small">· {card.judge}, {new Date(card.at).toLocaleDateString()}</span>
      </p>
      <ul className="gp-score-bars">
        {v.byCategory.map((c) => (
          <li key={c.id} data-low={c.pct < CATEGORY_FLOOR ? "1" : undefined}>
            <span>{c.label}</span>
            <span className="gp-score-bar" aria-hidden>
              <i style={{ width: `${Math.round(c.pct * 100)}%` }} />
            </span>
            <span>
              {c.score}/{c.max}
            </span>
          </li>
        ))}
      </ul>
      <ul className="gp-score-tests">
        {v.tests.map((t) => (
          <li key={t.id} data-status={t.status} title={t.evidence}>
            {t.status === "pass" ? "Pass" : t.status === "fail" ? "Fail" : "Not tested"} · {t.label}
          </li>
        ))}
      </ul>
      {v.blockers.slice(0, 4).map((b) => (
        <p key={b} className="gp-small">
          {b}
        </p>
      ))}
    </section>
  );
}

function Panel({ tab, view, onRegenerate, onRefresh }: { tab: TabId; view: View; onRegenerate: (s: SectionId, note: string) => Promise<void>; onRefresh: () => Promise<void> }) {
  const p = view.project;
  const bp = p.blueprint;
  const [filter, setFilter] = useState<AssetFilter>("all");
  const counts = useMemo(() => assetCounts(bp.assets.entries), [bp.assets.entries]);

  switch (tab) {
    case "pipeline":
      return (
        <>
          <div className="gp-gates">
            {view.gates.map((g) => (
              <article key={g.id} className="gp-gate" data-status={g.status}>
                <h4>
                  <span className="gp-dot" /> {GATE_LABEL[g.id]}
                </h4>
                <p className="gp-gate-status">{g.status === "pass" ? "Passed" : g.status === "fail" ? "Failing" : "Not run yet"}</p>
                {g.reasons.slice(0, 3).map((r) => (
                  <p key={r} className="gp-small">
                    {r}
                  </p>
                ))}
                {g.status === "pass" && g.evidence[0] && <p className="gp-small">{g.evidence[0]}</p>}
              </article>
            ))}
          </div>
          <ScorecardView p={p} />
          <h3 className="gp-h">Requests</h3>
          <table className="gp-table">
            <thead>
              <tr>
                <th>When</th>
                <th>From</th>
                <th>What</th>
              </tr>
            </thead>
            <tbody>
              {p.requests
                .slice()
                .reverse()
                .map((r, i) => (
                  <tr key={i}>
                    <td>{when(r.at)}</td>
                    <td>{r.from}</td>
                    <td>{r.text}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <button type="button" className="gp-pill" onClick={() => void onRefresh()}>
            Refresh
          </button>
        </>
      );
    case "references":
      return (
        <div className="gp-refs">
          {p.references.map((r) => (
            <article key={r.id} className="gp-card">
              <h4>
                {r.title} <small>{r.kind} · {r.role}</small>
              </h4>
              {r.kind === "image" && r.url && captureSrc(r.url) && <img src={r.url} alt={r.title} loading="lazy" />}
              {r.url && !captureSrc(r.url) && (
                <a href={r.url} target="_blank" rel="noreferrer">
                  {r.url}
                </a>
              )}
              {r.text && <p className="gp-quote">{r.text.slice(0, 600)}</p>}
              {r.analysis ? (
                <>
                  <p>{r.analysis.summary}</p>
                  <p className="gp-small">
                    {r.analysis.shots.length} shots · camera: {r.analysis.camera} · analysed by {r.analysis.source}
                  </p>
                  <div className="gp-chips">
                    {r.analysis.mechanics.map((m) => (
                      <span key={m}>{m}</span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="gp-small">Not analysed yet.</p>
              )}
            </article>
          ))}
        </div>
      );
    case "blueprint":
      return (
        <>
          <Updated p={p} s="design" />
          <p className="gp-lead">{bp.design.concept}</p>
          <h3 className="gp-h">Mechanics</h3>
          <table className="gp-table">
            <thead>
              <tr>
                <th>Mechanic</th>
                <th>How it works</th>
                <th>How it is checked</th>
              </tr>
            </thead>
            <tbody>
              {bp.design.mechanics.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.how}</td>
                  <td>{m.check ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="gp-h">Controls</h3>
          <table className="gp-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Keyboard</th>
                <th>Touch</th>
              </tr>
            </thead>
            <tbody>
              {bp.design.controls.map((c) => (
                <tr key={c.action}>
                  <td>{c.action}</td>
                  <td>{c.keyboard}</td>
                  <td>{c.touch}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="gp-h">Objectives</h3>
          <ul className="gp-ul">
            {bp.design.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
          <Regenerate section="design" onRegenerate={onRegenerate} />
        </>
      );
    case "characters":
      return (
        <>
          <Updated p={p} s="visual" />
          <p className="gp-lead">{bp.visual.artDirection}</p>
          <table className="gp-table">
            <thead>
              <tr>
                <th>Character</th>
                <th>Silhouette</th>
                <th>Wardrobe</th>
                <th>Palette</th>
                <th>Model</th>
              </tr>
            </thead>
            <tbody>
              {bp.visual.characters.map((c) => (
                <tr key={c.id}>
                  <td>
                    <b>{c.name}</b>
                    <br />
                    <span className="gp-small">{c.brief}</span>
                  </td>
                  <td>{c.silhouette}</td>
                  <td>{c.wardrobe}</td>
                  <td>
                    <span className="gp-swatches">
                      {c.palette.map((h) => (
                        <i key={h} style={{ background: h }} title={h} />
                      ))}
                    </span>
                  </td>
                  <td>{c.model ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Regenerate section="visual" onRegenerate={onRegenerate} />
        </>
      );
    case "environment":
      return (
        <>
          <Updated p={p} s="visual" />
          <table className="gp-table">
            <thead>
              <tr>
                <th>Map</th>
                <th>Layout</th>
                <th>Materials</th>
                <th>Lighting</th>
                <th>Gimmick</th>
              </tr>
            </thead>
            <tbody>
              {bp.visual.environments.map((e) => (
                <tr key={e.id}>
                  <td>
                    <b>{e.name}</b>
                    <br />
                    <span className="gp-small">{e.brief}</span>
                  </td>
                  <td>{e.layout}</td>
                  <td>{e.materials.join(", ")}</td>
                  <td>{e.lighting}</td>
                  <td>{e.gimmick ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="gp-h">Camera</h3>
          <p>
            {bp.visual.camera.kind} · {bp.visual.camera.back} m back · {bp.visual.camera.height} m up · fov {bp.visual.camera.fov} — {bp.visual.camera.notes}
          </p>
          <h3 className="gp-h">Post-processing</h3>
          <div className="gp-chips">
            {bp.visual.postFx.map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
        </>
      );
    case "animation":
      return (
        <>
          <Updated p={p} s="animation" />
          <h3 className="gp-h">Rigs</h3>
          <table className="gp-table">
            <thead>
              <tr>
                <th>Rig</th>
                <th>Body</th>
                <th>Skeleton</th>
                <th>Joints</th>
              </tr>
            </thead>
            <tbody>
              {bp.animation.rigs.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{r.body}</td>
                  <td>{r.skeleton}</td>
                  <td>{r.joints ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="gp-h">Moves</h3>
          <table className="gp-table">
            <thead>
              <tr>
                <th>Move</th>
                <th>When</th>
                <th>Source</th>
                <th>Required</th>
              </tr>
            </thead>
            <tbody>
              {bp.animation.moves.map((m) => (
                <tr key={m.role}>
                  <td>{m.role}</td>
                  <td>{m.how}</td>
                  <td>{m.source}</td>
                  <td>{m.required ? "yes" : "no"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="gp-h">Notes on Mixamo, MotionBricks and mocap</h3>
          <ul className="gp-ul">
            {bp.animation.advanced.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <Regenerate section="animation" onRegenerate={onRegenerate} />
        </>
      );
    case "assets":
      return (
        <>
          <div className="gp-counts">
            {(Object.keys(counts) as (keyof typeof counts)[]).map((k) => (
              <button key={k} type="button" className="gp-count" data-k={k} data-on={filter === k ? "1" : undefined} onClick={() => setFilter(filter === k ? "all" : k)}>
                <NumberTicker value={counts[k]} className="gp-count-n" />
                <span>{STATUS_LABEL[k]}</span>
              </button>
            ))}
          </div>
          <table className="gp-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Kind</th>
                <th>Status</th>
                <th>Source · licence</th>
                <th>Rig / clips</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {manifestRows(bp.assets.entries, filter).map((a: AssetEntry) => (
                <tr key={a.id}>
                  <td>
                    <b>{a.name}</b>
                    {a.required ? "" : <span className="gp-small"> (optional)</span>}
                  </td>
                  <td>{a.kind}</td>
                  <td>
                    <span className="gp-status" data-s={a.status}>
                      {STATUS_LABEL[a.status]}
                    </span>
                  </td>
                  <td>
                    {a.source ? (
                      a.source.url ? (
                        <a href={a.source.url} target="_blank" rel="noreferrer">
                          {a.source.kind}
                        </a>
                      ) : (
                        a.source.kind
                      )
                    ) : (
                      "—"
                    )}
                    {a.source?.license ? ` · ${a.source.license}` : ""}
                  </td>
                  <td>
                    {a.skeleton ?? "—"}
                    {a.clips?.length ? ` · ${a.clips.length} clips` : ""}
                  </td>
                  <td className="gp-small">{a.placeholder ? `${a.placeholder.reason}${a.placeholder.replaceWith ? ` Replace with: ${a.placeholder.replaceWith}.` : ""}` : (a.notes ?? "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Regenerate section="assets" onRegenerate={onRegenerate} />
        </>
      );
    case "engine": {
      const e = bp.technical.engine;
      const perf = bp.technical.performance;
      const last = runsNewestFirst(p.runs)[0];
      return (
        <>
          <Updated p={p} s="technical" />
          <p className="gp-lead">
            <b>{e.engine}</b>
            {e.pinned ? " (pinned)" : ""} — {e.why.join(" ")}
          </p>
          <h3 className="gp-h">Also considered</h3>
          <ul className="gp-ul">
            {e.alternatives.map((a) => (
              <li key={a.engine}>
                <b>{a.engine}</b>: {a.why}
              </li>
            ))}
          </ul>
          <h3 className="gp-h">Budget against the latest real run</h3>
          <table className="gp-table">
            <thead>
              <tr>
                <th>Measure</th>
                <th>Budget</th>
                <th>Latest run</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Frame rate</td>
                <td>{perf.targetFps} fps</td>
                <td>{last?.fps ? `${last.fps.avg} avg, ${last.fps.p5} p5` : "no run yet"}</td>
              </tr>
              <tr>
                <td>Draw calls</td>
                <td>{perf.maxDrawCalls}</td>
                <td>{last?.drawCalls ?? "—"}</td>
              </tr>
              <tr>
                <td>Triangles</td>
                <td>{perf.maxTriangles.toLocaleString()}</td>
                <td>{last?.triangles?.toLocaleString() ?? "—"}</td>
              </tr>
            </tbody>
          </table>
          <p className="gp-small">
            Measured on {last?.renderer ?? perf.device}. {bp.technical.multiplayer}
          </p>
          <Regenerate section="technical" onRegenerate={onRegenerate} />
        </>
      );
    }
    case "playtests":
      return p.runs.length === 0 ? (
        <p className="gp-muted">No playtest has run. On the PC: node tools/game-qa/playtest.mjs --url &lt;game&gt; --record</p>
      ) : (
        <div className="gp-runs">
          {runsNewestFirst(p.runs).map((r) => {
            const s = runSummary(r);
            return (
              <article key={r.id} className="gp-card" data-ok={s.ok ? "1" : undefined}>
                <h4>
                  {when(r.at)} — {s.passed}/{s.total} checks <small>{s.fps}</small>
                </h4>
                <p className="gp-small">
                  {r.url} · {r.drawCalls ?? "?"} draw calls · {r.triangles?.toLocaleString() ?? "?"} triangles · {r.consoleErrors.length} console errors
                </p>
                <ul className="gp-checks">
                  {r.checks.map((c) => (
                    <li key={c.id} data-pass={c.pass ? "1" : "0"}>
                      {c.pass ? "✓" : "✗"} {c.label} — {c.detail}
                    </li>
                  ))}
                </ul>
                <div className="gp-shots">
                  {r.captures.map((c) => {
                    const src = captureSrc(c.path);
                    return src ? (
                      <a key={c.path} href={src} target="_blank" rel="noreferrer">
                        <img src={src} alt={c.label} loading="lazy" />
                        <span>{c.label}</span>
                      </a>
                    ) : (
                      <span key={c.path} className="gp-small">
                        {c.label} (on the PC that played)
                      </span>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      );
    case "qa":
      return p.qa.length === 0 ? (
        <p className="gp-muted">No visual QA recorded yet. Claude Code records one (game_update record_qa) after looking at a run's captures beside the reference frames — never a score without that look.</p>
      ) : (
        <div className="gp-runs">
          {p.qa
            .slice()
            .reverse()
            .map((q) => (
              <article key={q.id} className="gp-card">
                <h4>
                  {when(q.at)} · judged by {q.judge} · run {q.runId}
                </h4>
                <table className="gp-table">
                  <tbody>
                    {q.scores.map((s) => (
                      <tr key={s.axis}>
                        <td>{s.axis}</td>
                        <td>
                          <b>{s.score}</b>/10
                        </td>
                        <td>{s.evidence}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {q.problems.length > 0 && (
                  <ul className="gp-ul">
                    {q.problems.map((x, i) => (
                      <li key={i}>
                        <b>{x.severity}</b> {x.axis}: {x.what} — fix: {x.fix}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
        </div>
      );
    case "issues":
      return p.issues.length === 0 ? (
        <p className="gp-muted">No issues logged.</p>
      ) : (
        <table className="gp-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Severity</th>
              <th>Area</th>
              <th>What</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {p.issues.map((i) => (
              <tr key={i.id}>
                <td>{when(i.at)}</td>
                <td>{i.severity}</td>
                <td>{i.area}</td>
                <td>{i.what}</td>
                <td>{i.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "versions":
      return (
        <table className="gp-table">
          <thead>
            <tr>
              <th>Version</th>
              <th>When</th>
              <th>Commit</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {p.versions
              .slice()
              .reverse()
              .map((v) => (
                <tr key={v.id}>
                  <td>
                    <b>{v.label}</b>
                  </td>
                  <td>{when(v.at)}</td>
                  <td>{v.commit ?? "—"}</td>
                  <td>{v.notes}</td>
                </tr>
              ))}
          </tbody>
        </table>
      );
  }
}
