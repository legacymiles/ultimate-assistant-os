"use client";

// A new 24/7 agent, through Felix's intake: the goal (and the goal beyond it),
// where it works, who judges it, the scorecard, then the prompt enhancer
// writes the brief every step will read. Three short steps; every answer but
// the goal and one scorecard line is optional.

import { useMemo, useState } from "react";
import { Icon } from "../../icons";
import { ALL_RISKS, RISK_LABEL, type RiskKind, type Runner } from "@/lib/new-jarvis/agents";
import {
  AGENT_QUESTIONS,
  AGENT_TEMPLATES,
  WORKSPACES,
  checksFrom,
  draftMission,
  type AgentTemplate,
  type DraftCriterion,
} from "@/lib/new-jarvis/agentTemplates";
import type { UseAgents } from "@/lib/new-jarvis/useAgents";

type Stage = 1 | 2 | 3;

const BLANK_LINE: DraftCriterion = { label: "", target: 1, better: "higher", unit: "" };

export function AgentCreate({ api, onDone, onCancel }: { api: UseAgents; onDone: (id: string) => void; onCancel: () => void }) {
  const [stage, setStage] = useState<Stage>(1);
  const [template, setTemplate] = useState<AgentTemplate | null>(null);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [workspace, setWorkspace] = useState<string>(WORKSPACES[3]);
  // Website by default: free and nothing to set up. The VPS is for code and MT4.
  const [runner, setRunner] = useState<Runner>("cloud");
  const [beyond, setBeyond] = useState("");
  const [judge, setJudge] = useState("");
  const [cards, setCards] = useState<DraftCriterion[]>([{ ...BLANK_LINE }]);
  const [overachieve, setOverachieve] = useState(true);
  const [askBefore, setAskBefore] = useState<RiskKind[]>([...ALL_RISKS]);
  const [mission, setMission] = useState("");
  const [extra, setExtra] = useState<DraftCriterion[]>([]);
  const [engine, setEngine] = useState<"ai" | "offline" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (t: AgentTemplate) => {
    setTemplate(t);
    setName(t.name);
    setGoal(t.goal);
    setWorkspace(t.workspace);
    setRunner(t.runner);
    setCards(t.scorecard.map((c) => ({ ...c })));
    setAskBefore([...t.askBefore]);
  };

  const usable = cards.filter((c) => c.label.trim());
  const answers = useMemo(
    () => ({ goal, workspace, beyond, judge, scorecard: usable, overachieve, askBefore }),
    [goal, workspace, beyond, judge, usable, overachieve, askBefore],
  );

  const enhance = async () => {
    setBusy(true);
    setNotice(null);
    const draft = draftMission(answers);
    setMission(draft);
    try {
      const res = await fetch("/api/new-jarvis/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: draft, answers: { goal, beyond, success: judge, where: workspace } }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        brief?: { prompt?: string; acceptance?: string[] };
        engine?: "ai" | "offline";
        notice?: string;
        error?: string;
      };
      if (res.ok && data.brief?.prompt) {
        setMission(data.engine === "ai" ? data.brief.prompt : draft);
        setExtra(data.engine === "ai" ? checksFrom(data.brief.acceptance ?? [], usable) : []);
        setEngine(data.engine ?? "offline");
        if (data.notice) setNotice(data.notice);
      } else {
        setEngine("offline");
        setNotice(data.error ?? "Couldn't reach the enhancer, so this is Felix's draft — still a full brief.");
      }
    } catch {
      setEngine("offline");
      setNotice("Couldn't reach the enhancer, so this is Felix's draft — still a full brief.");
    } finally {
      setBusy(false);
      setStage(3);
    }
  };

  const launch = async (start: boolean) => {
    setBusy(true);
    const id = await api.create({
      name: name || undefined,
      goal,
      mission: mission || draftMission(answers),
      workspace,
      scorecard: [...usable, ...extra],
      overachieve,
      askBefore,
      runner,
      start,
    });
    setBusy(false);
    if (id) onDone(id);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="deck-kicker">New 24/7 agent · Felix intake</p>
          <h2 className="deck-display text-[17px] font-semibold text-ink">
            {stage === 1 ? "What should it achieve?" : stage === 2 ? "How will we know it worked?" : "The brief it works from"}
          </h2>
        </div>
        <ol className="flex items-center gap-1.5" aria-label="Steps">
          {[1, 2, 3].map((n) => (
            <li key={n} className="ag-step-dot" data-on={stage === n} data-done={stage > n}>
              {stage > n ? "✓" : n}
            </li>
          ))}
        </ol>
        <button type="button" className="ag-btn" onClick={onCancel} aria-label="Cancel">
          <Icon.Close width={11} height={11} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-6 pt-4">
        {stage === 1 && (
          <>
            <div>
              <p className="mb-1.5 text-[11px] text-ink-muted">Start from one of these, or write your own below</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {AGENT_TEMPLATES.map((t) => (
                  <button key={t.id} type="button" className="ag-template" aria-pressed={template?.id === t.id} onClick={() => pick(t)}>
                    <span className="flex items-center gap-2">
                      <span className="grid h-7 w-7 place-items-center rounded-full border border-line font-mono text-[13px] text-[var(--ag-work)]">{t.glyph}</span>
                      <span className="text-[13px] font-semibold text-ink">{t.name}</span>
                      <span className="ml-auto font-mono text-[9.5px] text-ink-faint">{t.scorecard.length} lines</span>
                    </span>
                    <span className="mt-1.5 block text-[11.5px] leading-relaxed text-ink-muted">{t.blurb}</span>
                  </button>
                ))}
              </div>
              {template?.caution && (
                <p className="mt-2 rounded-lg border border-[color-mix(in_oklab,var(--ag-need)_35%,transparent)] bg-[color-mix(in_oklab,var(--ag-need)_8%,transparent)] px-3 py-2 text-[11.5px] leading-relaxed text-ink-muted">
                  <span className="font-semibold text-[var(--ag-need)]">Why these targets: </span>
                  {template.caution}
                </p>
              )}
            </div>

            <label className="block">
              <span className="text-[11px] text-ink-muted">End goal — what should be true once it&apos;s done?</span>
              <textarea
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                rows={4}
                placeholder="e.g. use my EA World app to find and backtest an HFT bot that survives out-of-sample data"
                className="ag-input mt-1 leading-relaxed"
              />
            </label>

            <div>
              <span className="text-[11px] text-ink-muted">Where it runs</span>
              <div className="mt-1 grid gap-2 sm:grid-cols-2">
                <button type="button" className="ag-template" aria-pressed={runner === "cloud"} onClick={() => setRunner("cloud")}>
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                    <Icon.Globe width={14} height={14} className="text-[var(--ag-work)]" aria-hidden /> On your website
                    <span className="ag-chip ml-auto" data-tone="met">
                      Free
                    </span>
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-relaxed text-ink-muted">
                    Nothing to set up. Runs on free AI models around the clock. Searches the web, reads pages, thinks and writes — research, leads,
                    plans.
                  </span>
                </button>
                <button type="button" className="ag-template" aria-pressed={runner === "vps"} onClick={() => setRunner("vps")}>
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                    <Icon.Server width={14} height={14} className="text-[var(--ag-work)]" aria-hidden /> On your VPS
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-relaxed text-ink-muted">
                    Claude Code on your VPS: can change code, run tests, and backtest bots in MT4. Needs a one-time command on the VPS.
                  </span>
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr]">
              <label className="block">
                <span className="text-[11px] text-ink-muted">Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="HFT Hunter" maxLength={60} className="ag-input mt-1" />
              </label>
              <div>
                <span className="text-[11px] text-ink-muted">Where it works</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {WORKSPACES.map((w) => (
                    <button key={w} type="button" className="ag-pick" aria-pressed={workspace === w} onClick={() => setWorkspace(w)}>
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <Chips q={AGENT_QUESTIONS.beyond} value={beyond} onChange={setBeyond} />
          </>
        )}

        {stage === 2 && (
          <>
            <Chips q={AGENT_QUESTIONS.judge} value={judge} onChange={setJudge} />

            <section>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <p className="text-[12px] font-semibold text-ink">Scorecard</p>
                  <p className="text-[11px] text-ink-faint">Numbers the agent has to measure. The agent is done when every line passes — never when it says so.</p>
                </div>
                <button type="button" className="ag-btn" onClick={() => setCards((c) => [...c, { ...BLANK_LINE }].slice(0, 12))}>
                  <Icon.Plus width={11} height={11} aria-hidden /> Line
                </button>
              </div>
              <ul className="mt-2 space-y-1.5">
                {cards.map((c, i) => (
                  <li key={i} className="grid grid-cols-[1fr_64px_80px_70px_28px] items-center gap-1.5">
                    <input
                      value={c.label}
                      onChange={(e) => setCards((all) => all.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                      placeholder="e.g. Profit factor, out-of-sample"
                      className="ag-input"
                      aria-label="What is measured"
                    />
                    <select
                      value={c.unit === "check" ? "check" : c.better}
                      onChange={(e) =>
                        setCards((all) =>
                          all.map((x, j) =>
                            j !== i ? x : e.target.value === "check" ? { ...x, unit: "check", target: 1, better: "higher" } : { ...x, better: e.target.value as "higher" | "lower", unit: x.unit === "check" ? "" : x.unit },
                          ),
                        )
                      }
                      className="ag-input px-1.5"
                      aria-label="Direction"
                    >
                      <option value="higher">≥</option>
                      <option value="lower">≤</option>
                      <option value="check">yes</option>
                    </select>
                    <input
                      type="number"
                      value={c.unit === "check" ? 1 : c.target ?? 0}
                      disabled={c.unit === "check"}
                      onChange={(e) => setCards((all) => all.map((x, j) => (j === i ? { ...x, target: Number(e.target.value) } : x)))}
                      className="ag-input font-mono"
                      aria-label="Target"
                    />
                    <input
                      value={c.unit === "check" ? "" : c.unit ?? ""}
                      disabled={c.unit === "check"}
                      onChange={(e) => setCards((all) => all.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))}
                      placeholder="unit"
                      className="ag-input"
                      aria-label="Unit"
                    />
                    <button
                      type="button"
                      className="grid h-8 place-items-center rounded-lg text-[15px] leading-none text-ink-faint transition hover:bg-elevated hover:text-ink"
                      aria-label="Remove line"
                      title="Remove line"
                      onClick={() => setCards((all) => (all.length > 1 ? all.filter((_, j) => j !== i) : all))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-panel p-3">
              <input type="checkbox" checked={overachieve} onChange={(e) => setOverachieve(e.target.checked)} className="mt-0.5" />
              <span>
                <span className="block text-[12.5px] font-semibold text-ink">Over-achieve</span>
                <span className="block text-[11px] leading-relaxed text-ink-muted">
                  When every line passes, raise every bar 10% and keep going — level 1, level 2… Off: stop once the goal is met.
                </span>
              </span>
            </label>

            <div>
              <p className="text-[12px] font-semibold text-ink">Ask me before</p>
              <p className="text-[11px] text-ink-faint">It stops and shows you an Approve / Decline card instead of doing these.</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {ALL_RISKS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="ag-pick"
                    aria-pressed={askBefore.includes(r)}
                    onClick={() => setAskBefore((a) => (a.includes(r) ? a.filter((x) => x !== r) : [...a, r]))}
                  >
                    {RISK_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {stage === 3 && (
          <>
            {notice && <p className="rounded-lg border border-line bg-panel px-3 py-2 text-[11.5px] text-ink-muted">{notice}</p>}
            <label className="block">
              <span className="flex items-center gap-2 text-[11px] text-ink-muted">
                Every step reads this
                <span className="ag-chip" data-tone={engine === "ai" ? "working" : "idle"}>
                  {engine === "ai" ? "✦ Felix + prompt enhancer" : "Felix draft"}
                </span>
              </span>
              <textarea value={mission} onChange={(e) => setMission(e.target.value)} rows={14} className="ag-input mt-1 font-mono text-[11px] leading-relaxed" />
            </label>
            {extra.length > 0 && (
              <div>
                <p className="text-[12px] font-semibold text-ink">The enhancer also suggests these checks</p>
                <ul className="mt-1.5 space-y-1">
                  {extra.map((c, i) => (
                    <li key={i} className="flex items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11.5px] text-ink">
                      <span className="text-[var(--ag-work)]">✓</span>
                      <span className="min-w-0 flex-1">{c.label}</span>
                      <button type="button" className="text-[10.5px] text-ink-faint hover:text-ink" onClick={() => setExtra((all) => all.filter((_, j) => j !== i))}>
                        drop
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {api.error && <p className="text-[11.5px] text-[var(--ag-bad)]">{api.error}</p>}
      </div>

      <footer className="flex shrink-0 items-center gap-1.5 border-t border-line py-3 pl-4 pr-[108px]">
        {stage > 1 && (
          <button type="button" className="ag-btn" onClick={() => setStage((s) => (s - 1) as Stage)}>
            <Icon.ArrowLeft width={11} height={11} aria-hidden /> Back
          </button>
        )}
        <span className="flex-1" />
        {stage === 1 && (
          <button type="button" className="ag-btn ag-btn--go" disabled={goal.trim().length < 6} onClick={() => setStage(2)}>
            Next <Icon.ArrowRight width={11} height={11} aria-hidden />
          </button>
        )}
        {stage === 2 && (
          <button type="button" className="ag-btn ag-btn--go" disabled={!usable.length || busy} onClick={() => void enhance()}>
            <Icon.Sparkles width={12} height={12} aria-hidden /> {busy ? "Writing the brief…" : "Write the brief"}
          </button>
        )}
        {stage === 3 && (
          <>
            <button type="button" className="ag-btn" disabled={busy} onClick={() => void launch(false)}>
              Save paused
            </button>
            <button type="button" className="ag-btn ag-btn--go" disabled={busy || !mission.trim()} onClick={() => void launch(true)}>
              <Icon.Play width={12} height={12} aria-hidden /> Launch agent
            </button>
          </>
        )}
      </footer>
    </div>
  );
}

function Chips({ q, value, onChange }: { q: { label: string; hint: string; options: readonly string[] }; value: string; onChange: (v: string) => void }) {
  const custom = value && !q.options.includes(value);
  return (
    <div>
      <p className="text-[12px] font-semibold text-ink">{q.label}</p>
      <p className="text-[11px] text-ink-faint">{q.hint}</p>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {q.options.map((o) => (
          <button key={o} type="button" className="ag-pick" aria-pressed={value === o} onClick={() => onChange(value === o ? "" : o)}>
            {o}
          </button>
        ))}
      </div>
      <input
        value={custom ? value : ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder="or say it your way"
        className="ag-input mt-1.5"
        maxLength={300}
      />
    </div>
  );
}
