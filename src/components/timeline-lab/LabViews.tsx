"use client";

// The Build Lab's right-hand views: Prototype, Master prompt, Inventory,
// Audit and Hand off. Each one is reached in one click from the Feature Rail.

import { useMemo, useState } from "react";
import { BorderBeam } from "../magicui/border-beam";
import { Markdown } from "../Markdown";
import { askJarvis } from "@/lib/new-jarvis/askEvent";
import { live } from "@/lib/new-jarvis/liveChat";
import { fileRequest } from "@/lib/studio-home/fileRequest";
import {
  audit,
  diffLines,
  labAtVersion,
  PRIORITIES,
  PRIORITY_LABEL,
  prototypeDoc,
  readyToHandOff,
  renderMasterPrompt,
  SECTIONS,
  STATUS_LABEL,
  STATUSES,
  type AuditItem,
  type FeatureStatus,
  type Lab,
  type LabFeature,
  type SectionId,
} from "@/lib/timeline/lab/engine";
import { handOffText } from "@/lib/timeline/lab/labPrompt";
import type { LabApi } from "@/lib/timeline/lab/useLab";

export type LabView = "studio" | "prototype" | "prompt" | "inventory" | "audit" | "handoff";

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const fileSafe = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";

// --- Prototype -----------------------------------------------------------

export function PrototypeView({ api, big, onOpen }: { api: LabApi; big?: boolean; onOpen?: () => void }) {
  const { lab, busy, send } = api;
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [full, setFull] = useState(false);
  const [history, setHistory] = useState(false);
  const doc = useMemo(() => (lab.prototype ? prototypeDoc(lab.prototype.html) : ""), [lab.prototype]);
  const height = big ? "min(78vh, 900px)" : "380px";

  const frame = (h: string) => (
    <div className="blab-frame-wrap" style={{ width: device === "phone" ? 390 : "100%", maxWidth: "100%" }}>
      {/* The model's own HTML: scripts run, but in an opaque origin with no network (prototypeDoc). */}
      <iframe className="blab-frame" title={`${lab.name} prototype`} sandbox="allow-scripts" srcDoc={doc} style={{ height: h }} />
    </div>
  );

  return (
    <section className="blab-proto blab-glass" aria-label="Prototype">
      <BorderBeam size={120} duration={9} colorFrom="#6366f1" colorTo="#93c5fd" borderWidth={1.5} dataComponent="@magicui/border-beam" />
      <div className="blab-ph">
        <div style={{ minWidth: 0, flex: "1 1 200px" }}>
          <h2>Prototype</h2>
          {lab.prototype && (
            <p className="blab-muted" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={lab.prototype.summary}>
              {lab.prototype.summary}
            </p>
          )}
        </div>
        {lab.prototype && (
          <div className="blab-row">
            <button type="button" className={`blab-btn${device === "desktop" ? " is-accent" : ""}`} onClick={() => setDevice("desktop")}>
              Desktop
            </button>
            <button type="button" className={`blab-btn${device === "phone" ? " is-accent" : ""}`} onClick={() => setDevice("phone")}>
              Phone
            </button>
            <button type="button" className="blab-btn" onClick={() => setFull(true)}>
              Full screen
            </button>
            {!big && onOpen && (
              <button type="button" className="blab-btn" onClick={onOpen}>
                Bigger
              </button>
            )}
          </div>
        )}
      </div>
      {lab.prototype ? (
        frame(height)
      ) : (
        <div className="blab-empty" style={{ minHeight: big ? 420 : 260, justifyContent: "center" }}>
          <h3>No prototype yet</h3>
          <p className="blab-muted">Jarvis builds a real clickable HTML prototype of your screens — tabs, menus and buttons that work — so you see the design instead of reading about it.</p>
          <div>
            <button type="button" className="blab-btn is-accent" disabled={busy} onClick={() => void send("Build a clickable HTML prototype of the main screens so I can see it.")}>
              Build the prototype
            </button>
          </div>
        </div>
      )}
      {big && lab.prototype && (
        <div style={{ marginTop: 12 }}>
          <div className="blab-row">
            <button type="button" className="blab-btn" onClick={() => download(`${fileSafe(lab.name)}-prototype.html`, lab.prototype!.html, "text/html")}>
              Download the HTML
            </button>
            <button type="button" className="blab-btn" onClick={() => setHistory((h) => !h)} disabled={!lab.prototypeHistory.length}>
              Earlier versions ({lab.prototypeHistory.length})
            </button>
          </div>
          {history && (
            <div className="blab-audit" style={{ marginTop: 10 }}>
              {lab.prototypeHistory.map((p, i) => (
                <div key={p.at + i} className="blab-aitem">
                  <span>
                    {p.summary} <span className="blab-muted">· {new Date(p.at).toLocaleString()}</span>
                  </span>
                  <button type="button" className="blab-btn" onClick={() => api.restorePrototype(i)}>
                    Bring this one back
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {full && (
        <div className="blab-full" role="dialog" aria-label="Prototype, full screen">
          <div className="blab-row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: 19 }}>{lab.name} · prototype</h2>
            <button type="button" className="blab-btn" onClick={() => setFull(false)} aria-label="Close full screen" title="Close full screen">
              × Close
            </button>
          </div>
          {frame("100%")}
        </div>
      )}
    </section>
  );
}

// --- Master prompt ---------------------------------------------------------

export function PromptSummary({ lab, onOpen }: { lab: Lab; onOpen: (s?: SectionId) => void }) {
  const v = lab.versions[lab.versions.length - 1];
  return (
    <section className="blab-panel blab-glass" aria-label="Master Remake Prompt summary">
      <div className="blab-ph">
        <h2>Master Remake Prompt</h2>
        <span className="blab-muted">{v ? `Version ${v.n} · ${v.at.slice(0, 10)} · ${v.summary}` : "Draft — no version yet"}</span>
      </div>
      <p className="blab-lead">{lab.opening || "No opening sentence yet."}</p>
      <div className="blab-secs">
        {SECTIONS.map((s, i) => {
          const thin = s.id !== "features" && (lab.sections[s.id]?.trim().length ?? 0) < 40;
          return (
            <button key={s.id} type="button" className={`blab-sec${thin ? " is-thin" : ""}`} onClick={() => onOpen(s.id)} title={thin ? "Empty or thin" : "Written"}>
              {i + 1} · {s.title}
              {thin ? " — empty" : ""}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function PromptView({ api }: { api: LabApi }) {
  const { lab, busy } = api;
  const [mode, setMode] = useState<"read" | "edit" | "diff">("read");
  const latest = lab.versions[lab.versions.length - 1]?.n ?? 0;
  const [shown, setShown] = useState<number>(0); // 0 = current
  const [against, setAgainst] = useState<number>(Math.max(0, latest - 1));
  const [copied, setCopied] = useState(false);
  const viewLab = shown ? labAtVersion(lab, shown) ?? lab : lab;
  const text = renderMasterPrompt(viewLab, shown ? { version: shown, date: lab.versions.find((v) => v.n === shown)?.at.slice(0, 10) ?? "" } : undefined);

  const diff = useMemo(() => {
    if (mode !== "diff") return [];
    const before = against ? labAtVersion(lab, against) : null;
    const date = lab.versions.find((v) => v.n === against)?.at.slice(0, 10) ?? "";
    return diffLines(before ? renderMasterPrompt(before, { version: against, date }) : "", renderMasterPrompt(lab));
  }, [mode, against, lab]);

  return (
    <section className="blab-panel blab-glass" aria-label="Master Remake Prompt">
      <div className="blab-ph">
        <h2>Master Remake Prompt</h2>
        <div className="blab-row">
          <button type="button" className={`blab-btn${mode === "read" ? " is-accent" : ""}`} onClick={() => setMode("read")}>
            Read
          </button>
          <button type="button" className={`blab-btn${mode === "edit" ? " is-accent" : ""}`} onClick={() => setMode("edit")}>
            Edit sections
          </button>
          <button type="button" className={`blab-btn${mode === "diff" ? " is-accent" : ""}`} onClick={() => setMode("diff")} disabled={!lab.versions.length}>
            What changed
          </button>
          <button
            type="button"
            className="blab-btn"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              });
            }}
          >
            {copied ? "Copied ✓" : "Copy"}
          </button>
          <button type="button" className="blab-btn is-accent" disabled={busy} onClick={api.rewriteAll}>
            Rewrite it all with Jarvis
          </button>
        </div>
      </div>

      {mode === "read" && (
        <>
          <div className="blab-row" style={{ marginBottom: 12 }}>
            <label className="blab-muted" htmlFor="blab-version">
              Version
            </label>
            <select id="blab-version" className="blab-select" value={shown} onChange={(e) => setShown(Number(e.target.value))}>
              <option value={0}>Current{latest ? ` (v${latest})` : " (draft)"}</option>
              {[...lab.versions].reverse().map((v) => (
                <option key={v.n} value={v.n}>
                  v{v.n} · {v.at.slice(0, 10)} · {v.summary.slice(0, 60)}
                </option>
              ))}
            </select>
            {shown > 0 && <span className="blab-note">You are reading an old version — the current one is v{latest}.</span>}
          </div>
          <div className="blab-doc">
            <Markdown source={text} />
          </div>
        </>
      )}

      {mode === "diff" && (
        <>
          <div className="blab-row" style={{ marginBottom: 12 }}>
            <label className="blab-muted" htmlFor="blab-against">
              Compare the current prompt with
            </label>
            <select id="blab-against" className="blab-select" value={against} onChange={(e) => setAgainst(Number(e.target.value))}>
              <option value={0}>Nothing (show it all as new)</option>
              {[...lab.versions].reverse().map((v) => (
                <option key={v.n} value={v.n}>
                  v{v.n} · {v.summary.slice(0, 60)}
                </option>
              ))}
            </select>
            <span className="blab-muted">
              {diff.filter((d) => d.kind === "add").length} lines added · {diff.filter((d) => d.kind === "del").length} removed
            </span>
          </div>
          <div className="blab-diff">
            {diff.map((d, i) =>
              d.kind === "same" && !d.text.startsWith("## ") ? null : (
                <div key={i} className={d.kind}>
                  {d.kind === "add" ? "+ " : d.kind === "del" ? "− " : "  "}
                  {d.text || " "}
                </div>
              ),
            )}
          </div>
        </>
      )}

      {mode === "edit" && <SectionEditor api={api} />}
    </section>
  );
}

function SectionEditor({ api }: { api: LabApi }) {
  const { lab } = api;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const value = (id: SectionId | "opening") => drafts[id] ?? (id === "opening" ? lab.opening : lab.sections[id]);
  const fields: { id: SectionId | "opening"; title: string; hint: string }[] = [
    { id: "opening", title: "Opening sentence", hint: 'Starts "Create an app that…", "Create a website that…" or "Create a game that…".' },
    ...SECTIONS.map((s, i) => ({ id: s.id, title: `${i + 1}. ${s.title}`, hint: s.id === "features" ? "How the features fit together. The list itself comes from the Inventory." : `Covers ${s.covers}.` })),
  ];
  return (
    <div className="blab-audit">
      <p className="blab-muted">Saving a section records a new version of the whole prompt.</p>
      {fields.map((f) => {
        const dirty = drafts[f.id] !== undefined && drafts[f.id] !== (f.id === "opening" ? lab.opening : lab.sections[f.id]);
        return (
          <div key={f.id} className="blab-field">
            <label htmlFor={`blab-s-${f.id}`}>
              <b style={{ color: "var(--ink)" }}>{f.title}</b> — {f.hint}
            </label>
            <textarea id={`blab-s-${f.id}`} className="blab-input" rows={f.id === "opening" ? 2 : 5} value={value(f.id)} onChange={(e) => setDrafts((d) => ({ ...d, [f.id]: e.target.value }))} />
            {dirty && (
              <div className="blab-row">
                <button
                  type="button"
                  className="blab-btn is-ok"
                  onClick={() => {
                    api.editSection(f.id, drafts[f.id]);
                    setDrafts((d) => {
                      const { [f.id]: _gone, ...rest } = d;
                      return rest;
                    });
                  }}
                >
                  Save {f.title}
                </button>
                <button type="button" className="blab-btn" onClick={() => setDrafts(({ [f.id]: _gone, ...rest }) => rest)}>
                  Undo my typing
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// --- Inventory ---------------------------------------------------------------

const FIELDS: { key: keyof LabFeature; label: string }[] = [
  { key: "purpose", label: "Purpose" },
  { key: "detail", label: "What it does" },
  { key: "where", label: "Where it appears" },
  { key: "interactions", label: "How people use it" },
  { key: "backend", label: "Backend it needs" },
  { key: "dependsOn", label: "Depends on" },
  { key: "integrations", label: "Integrations" },
  { key: "tests", label: "How to test it" },
];

export function InventoryView({ api, filter, setFilter }: { api: LabApi; filter: FeatureStatus | null; setFilter: (s: FeatureStatus | null) => void }) {
  const { lab } = api;
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<LabFeature>>({});
  const [name, setName] = useState("");
  const rows = lab.features.filter((f) => !filter || f.status === filter);

  return (
    <section className="blab-panel blab-glass" aria-label="Feature inventory">
      <div className="blab-ph">
        <h2>
          Feature inventory · {rows.length}
          {filter ? ` ${STATUS_LABEL[filter]}` : ""}
        </h2>
        <div className="blab-row">
          {filter && (
            <button type="button" className="blab-btn" onClick={() => setFilter(null)}>
              Show all {lab.features.length}
            </button>
          )}
          <input className="blab-input" style={{ minHeight: 44, width: 220 }} placeholder="New feature name" value={name} onChange={(e) => setName(e.target.value)} aria-label="New feature name" />
          <button
            type="button"
            className="blab-btn is-accent"
            disabled={!name.trim()}
            onClick={() => {
              api.addFeature(name);
              setName("");
            }}
          >
            Add as approved
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="blab-empty" style={{ minHeight: 200, justifyContent: "center" }}>
          <h3>{filter ? `Nothing is ${STATUS_LABEL[filter]} right now` : "No features yet"}</h3>
          <p className="blab-muted">Every feature is tracked here with its status, from Proposed to Verified. Ask Jarvis to suggest some, or add one above.</p>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="blab-table">
            <thead>
              <tr>
                <th>Feature</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Where it appears</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <FeatureRow
                  key={f.id}
                  f={f}
                  open={open === f.id}
                  onToggle={() => {
                    setOpen(open === f.id ? null : f.id);
                    setDraft({});
                  }}
                  draft={draft}
                  setDraft={setDraft}
                  api={api}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lab.rejected.length > 0 && (
        <p className="blab-muted" style={{ marginTop: 12 }}>
          Rejected, and never suggested again: {lab.rejected.map((r) => r.name).join(", ")}.
        </p>
      )}
    </section>
  );
}

function FeatureRow({
  f,
  open,
  onToggle,
  draft,
  setDraft,
  api,
}: {
  f: LabFeature;
  open: boolean;
  onToggle: () => void;
  draft: Partial<LabFeature>;
  setDraft: (d: Partial<LabFeature>) => void;
  api: LabApi;
}) {
  const dirty = Object.keys(draft).length > 0;
  return (
    <>
      <tr className={open ? "is-open" : ""}>
        <td>
          <button type="button" className="blab-name" onClick={onToggle} aria-expanded={open}>
            {open ? "▾" : "▸"} {f.name}
          </button>
        </td>
        <td>
          <select className="blab-select" value={f.status} onChange={(e) => api.setStatus(f.name, e.target.value as FeatureStatus)} aria-label={`Status of ${f.name}`}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </td>
        <td>
          <select className="blab-select" value={f.priority ?? ""} onChange={(e) => api.editFeature(f.id, { priority: (e.target.value || undefined) as LabFeature["priority"] })} aria-label={`Priority of ${f.name}`}>
            <option value="">—</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </td>
        <td className="blab-muted">{f.where || "—"}</td>
      </tr>
      {open && (
        <tr className="is-open">
          <td colSpan={4}>
            {f.status === "proposed" && f.why && <p className="blab-muted">Why Jarvis suggested it: {f.why}</p>}
            <div className="blab-edit">
              {FIELDS.map(({ key, label }) => (
                <div key={key} className="blab-field">
                  <label htmlFor={`blab-${f.id}-${key}`}>{label}</label>
                  <textarea id={`blab-${f.id}-${key}`} className="blab-input" rows={2} value={String(draft[key] ?? f[key] ?? "")} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
                </div>
              ))}
            </div>
            <div className="blab-row">
              <button
                type="button"
                className="blab-btn is-ok"
                disabled={!dirty}
                onClick={() => {
                  api.editFeature(f.id, draft);
                  setDraft({});
                }}
              >
                Save {f.name}
              </button>
              {f.status === "proposed" && (
                <>
                  <button type="button" className="blab-btn is-ok" onClick={() => api.approve(f.name)}>
                    Approve
                  </button>
                  <button type="button" className="blab-btn" onClick={() => api.reject(f.name)}>
                    Reject — never suggest again
                  </button>
                </>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// --- Audit ---------------------------------------------------------------------

export function AuditView({ api, goTo }: { api: LabApi; goTo: (item: AuditItem) => void }) {
  const { lab, busy, send } = api;
  const items = audit(lab);
  const blocks = items.filter((i) => i.level === "block").length;
  return (
    <section className="blab-panel blab-glass" aria-label="Requirements audit">
      <div className="blab-ph">
        <h2>Requirements audit</h2>
        <button type="button" className="blab-btn is-accent" disabled={busy || !items.length} onClick={() => void send(`Fix these audit findings in the Master Remake Prompt:\n${items.map((i) => `- ${i.text}`).join("\n")}`)}>
          Ask Jarvis to fix all {items.length}
        </button>
      </div>
      <p className="blab-ready" style={{ marginBottom: 12 }}>
        {blocks ? `✗ ${blocks} thing${blocks === 1 ? "" : "s"} must be fixed before hand-off` : "✓ Ready to hand off"}
        <span className="blab-muted">
          {items.length - blocks} warning{items.length - blocks === 1 ? "" : "s"}
        </span>
      </p>
      <div className="blab-audit">
        {items.map((i, n) => (
          <div key={n} className={`blab-aitem${i.level === "block" ? " is-block" : ""}`}>
            <span className="blab-row" style={{ flexWrap: "nowrap" }}>
              <span className={`blab-level ${i.level}`}>{i.level === "block" ? "Must fix" : "Check"}</span>
              <span>{i.text}</span>
            </span>
            <button type="button" className="blab-btn" onClick={() => goTo(i)}>
              Go to it
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

// --- Hand off -------------------------------------------------------------------

export function HandoffView({ api, folder, onAudit }: { api: LabApi; folder: string; onAudit: () => void }) {
  const { lab, busy } = api;
  const ready = readyToHandOff(lab);
  const [anyway, setAnyway] = useState(false);
  const [state, setState] = useState("");
  const [report, setReport] = useState("");
  const agentHere = live();
  const allowed = ready || anyway;

  const finish = (how: string) => {
    api.markPrompted();
    setState(how);
  };

  return (
    <div className="blab-col">
      <section className="blab-panel blab-glass" aria-label="Hand off">
        <div className="blab-ph">
          <h2>Hand off to a coding agent</h2>
          <span className={ready ? "blab-done" : "blab-note"} style={{ marginTop: 0 }}>
            {ready ? "✓ The audit is clean" : "The audit still has must-fix items"}
          </span>
        </div>
        <p className="blab-muted" style={{ marginBottom: 12 }}>
          Sends the whole Master Remake Prompt — with the approved prototype as its visual reference — and marks every approved feature Prompted, as a new version.
        </p>
        {!ready && (
          <div className="blab-row" style={{ marginBottom: 12 }}>
            <button type="button" className="blab-btn" onClick={onAudit}>
              Open the audit
            </button>
            <label className="blab-row blab-muted" style={{ minHeight: 44 }}>
              <input type="checkbox" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} style={{ width: 22, height: 22 }} />
              Send it anyway — I know it isn&apos;t complete
            </label>
          </div>
        )}
        <div className="blab-row">
          {agentHere && (
            <button
              type="button"
              className="blab-btn is-accent"
              disabled={!allowed || busy}
              onClick={() => {
                askJarvis({ purpose: "build-lab", mode: "do", send: true, text: `Build this exactly as specified.\n\n${handOffText(lab)}` });
                finish("Sent to the Jarvis agent in this tab — its steps show in Jarvis's chat.");
              }}
            >
              Build it with Jarvis now
            </button>
          )}
          <button
            type="button"
            className="blab-btn is-accent"
            disabled={!allowed || busy}
            onClick={() => {
              setState("Filing…");
              fileRequest(folder, handOffText(lab)).then(
                (r) => finish(r === "filed" ? `Filed in In Queue (${folder}) — Claude Code builds it from there.` : `Already in In Queue (${folder}).`),
                (e: Error) => setState(e.message),
              );
            }}
          >
            Send to In Queue for Claude Code
          </button>
          <button
            type="button"
            className="blab-btn"
            onClick={() => {
              void navigator.clipboard.writeText(handOffText(lab)).then(() => setState("Copied the prompt and prototype. Paste it into any coding agent."));
            }}
          >
            Copy prompt + prototype
          </button>
          <button type="button" className="blab-btn" onClick={() => download(`${fileSafe(lab.name)}-master-remake-prompt.md`, handOffText(lab), "text/markdown")}>
            Download as a file
          </button>
        </div>
        {state && <p className="blab-done">{state}</p>}
        {!agentHere && <p className="blab-muted" style={{ marginTop: 10 }}>Open this lab inside Jarvis (its Timeline tab) to hand it straight to the Jarvis agent as well.</p>}
      </section>

      <section className="blab-panel blab-glass" aria-label="Inspect a build">
        <div className="blab-ph">
          <h2>After the build — inspect it</h2>
        </div>
        <p className="blab-muted" style={{ marginBottom: 10 }}>
          Paste what the coding agent reported, a preview link, or what you saw. Jarvis compares it against the prototype, the prompt and the inventory, groups what is wrong, writes correction steps, and moves features to Verified or Needs correction only on evidence.
        </p>
        <textarea className="blab-input" rows={4} value={report} onChange={(e) => setReport(e.target.value)} placeholder="The agent's report, or what you saw on the preview…" aria-label="Build report to inspect" />
        <div className="blab-row" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="blab-btn is-accent"
            disabled={!report.trim() || busy}
            onClick={() => {
              api.inspect(report);
              setReport("");
            }}
          >
            Inspect this build
          </button>
        </div>
      </section>
    </div>
  );
}

// --- the lab's rules ------------------------------------------------------------

export function RulesDialog({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="blab-full" role="dialog" aria-label="The lab's operating rules">
      <div className="blab-row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ fontSize: 19 }}>How Jarvis works in this lab — every turn starts with this</h2>
        <button type="button" className="blab-btn" onClick={onClose} aria-label="Close" title="Close">
          × Close
        </button>
      </div>
      <div className="blab-panel blab-glass blab-doc" style={{ maxHeight: "none", flex: 1 }}>
        <Markdown source={text} />
      </div>
    </div>
  );
}

