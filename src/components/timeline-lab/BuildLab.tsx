"use client";

// ---------------------------------------------------------------------------
// Projects Timeline › Build Lab — the App Design & Build Lab for one project.
// Glass studio (the owner's pick, mockup 2, 14 Dec 2026): a Feature Rail of
// the lab's six tools, a count for every status, the Jarvis chat on the left
// and the picked tool on the right. Everything is one click from here.
// ---------------------------------------------------------------------------

import "./build-lab.css";
import { useState, type ReactNode } from "react";
import { Icon } from "../icons";
import { LabChat } from "./LabChat";
import { AuditView, HandoffView, InventoryView, PromptSummary, PromptView, PrototypeView, ReferencesView, RulesDialog, StartFromView, type LabView } from "./LabViews";
import { audit, STATUS_LABEL, STATUSES, statusCounts, type AuditItem, type FeatureStatus } from "@/lib/timeline/lab/engine";
import { OPERATING_PROMPT } from "@/lib/timeline/lab/operatingPrompt";
import { STARTABLE_APPS, useLab } from "@/lib/timeline/lab/useLab";
import type { Project } from "@/lib/types";

const RAIL: { id: LabView; label: string; line: string; icon: keyof typeof Icon }[] = [
  { id: "studio", label: "Chat", line: "Jarvis builds it with you", icon: "Chat" },
  { id: "start", label: "Start from an app", line: "Any app you already have", icon: "Copy" },
  { id: "references", label: "References", line: "Drop screenshots, links, notes", icon: "Image" },
  { id: "prototype", label: "Prototype", line: "Click through it live", icon: "Frame" },
  { id: "prompt", label: "Master prompt", line: "12 sections, versioned", icon: "File" },
  { id: "inventory", label: "Inventory", line: "Every feature + status", icon: "ListChecks" },
  { id: "audit", label: "Audit", line: "Check before hand-off", icon: "Shield" },
  { id: "handoff", label: "Hand off", line: "Queue · Jarvis · copy", icon: "Send" },
];

export function BuildLab({ project, actions }: { project: Project; actions: ReactNode }) {
  const api = useLab(project);
  const { lab } = api;
  const [view, setView] = useState<LabView>("studio");
  const [filter, setFilter] = useState<FeatureStatus | null>(null);
  const [rules, setRules] = useState(false);
  const counts = statusCounts(lab);
  const blocks = audit(lab).filter((i) => i.level === "block").length;
  const version = lab.versions[lab.versions.length - 1]?.n;
  const folder = project.catalog_slug ? `app:${project.catalog_slug}` : "app:app-builder";

  const goTo = (item: AuditItem) => {
    if (item.at === "inventory") setView("inventory");
    else if (item.at === "prototype") setView("prototype");
    else setView("prompt");
  };

  const right = (() => {
    switch (view) {
      case "start":
        return <StartFromView api={api} ownSlug={project.catalog_slug ?? undefined} onDone={() => setView("studio")} />;
      case "references":
        return <ReferencesView api={api} />;
      case "prototype":
        return <PrototypeView api={api} big />;
      case "prompt":
        return <PromptView api={api} />;
      case "inventory":
        return <InventoryView api={api} filter={filter} setFilter={setFilter} />;
      case "audit":
        return <AuditView api={api} goTo={goTo} />;
      case "handoff":
        return <HandoffView api={api} folder={folder} onAudit={() => setView("audit")} />;
      default:
        return (
          <>
            <PrototypeView api={api} onOpen={() => setView("prototype")} />
            <PromptSummary lab={lab} onOpen={() => setView("prompt")} />
          </>
        );
    }
  })();

  return (
    <div className="blab">
      <header className="blab-head">
        <div>
          <p className="blab-crumb">Build Lab · {lab.kind === "app" ? "an app" : `a ${lab.kind}`}{version ? ` · prompt v${version}` : ""}</p>
          <h1 className="blab-title">{project.name}</h1>
          {project.one_liner && <p className="blab-sub">{project.one_liner}</p>}
        </div>
        <div className="blab-actions">{actions}</div>
      </header>

      <nav className="blab-rail blab-glass" data-rail="build-lab" aria-label="What the Build Lab can do">
        {RAIL.map((r) => {
          const RailIcon = Icon[r.icon];
          const line =
            r.id === "start" ? (lab.basedOn?.length ? `From ${lab.basedOn.map((b) => b.title).join(", ")}`.slice(0, 40) : `Any of your ${STARTABLE_APPS.length} apps`) :
            r.id === "references" ? ((lab.references ?? []).length ? `${(lab.references ?? []).length} saved · drop more` : r.line) :
            r.id === "inventory" ? `${lab.features.length} features` : r.id === "prompt" ? (version ? `v${version} · 12 sections` : r.line) : r.id === "audit" ? (blocks ? `${blocks} to fix first` : "Ready to hand off") : r.line;
          return (
            <button key={r.id} type="button" className={`blab-tile${view === r.id ? " is-on" : ""}`} onClick={() => setView(r.id)} aria-pressed={view === r.id}>
              <span className="blab-ico">
                <RailIcon width={18} height={18} />
              </span>
              <span>
                <b>{r.label}</b>
                <small>{line}</small>
              </span>
              {r.id === "audit" && blocks > 0 && <span className="blab-badge">{blocks}</span>}
            </button>
          );
        })}
      </nav>

      <div className="blab-chips" role="group" aria-label="Features by status — pick one to see them">
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            className={`blab-chip${filter === s && view === "inventory" ? " is-on" : ""}`}
            data-s={s}
            onClick={() => {
              setFilter(filter === s && view === "inventory" ? null : s);
              setView("inventory");
            }}
          >
            {STATUS_LABEL[s]} <b>{counts[s]}</b>
          </button>
        ))}
      </div>

      <div className="blab-grid">
        <LabChat api={api} onShowRules={() => setRules(true)} onOpen={setView} />
        <div className="blab-col">{right}</div>
      </div>

      {rules && <RulesDialog text={OPERATING_PROMPT} onClose={() => setRules(false)} />}
    </div>
  );
}
