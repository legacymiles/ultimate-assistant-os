"use client";

// Video Director Chat — the shell. Left rail like OpenArt Director's (new
// production, Home, Productions, Skill Lab, recent work); the view lives in
// the URL (?v=home|p|lab) so Back works and a production can be linked.

import { useCallback, useEffect, useState } from "react";
import { Clapperboard, FlaskConical, Home as HomeIcon, Plus, ScanSearch, Wand2 } from "lucide-react";
import { vdSans } from "@/lib/fonts";
import { STARTER_WORKFLOWS } from "@/lib/video-director/workflows";
import { api } from "@/lib/video-director/client";
import { bridgeStatus } from "@/lib/studio/render";
import type { DirectorWorkflow, Production, ProductionSummary } from "@/lib/video-director/types";
import { Home } from "./Home";
import { IntakeModal } from "./IntakeModal";
import { ReverseEngineer } from "./ReverseEngineer";
import { SkillLab } from "./SkillLab";
import { Workspace } from "./Workspace";
import { ago } from "./parts";
import "./video-director.css";

type View = { v: "home" } | { v: "p"; id: string; fresh?: boolean } | { v: "lab"; wf?: string; author?: boolean; test?: boolean } | { v: "re" };

function readView(): View {
  if (typeof window === "undefined") return { v: "home" };
  const q = new URLSearchParams(window.location.search);
  const v = q.get("v");
  if (v === "p" && q.get("id")) return { v: "p", id: q.get("id")! };
  if (v === "lab") return { v: "lab", wf: q.get("wf") ?? undefined, author: q.get("new") === "1" };
  if (v === "re") return { v: "re" };
  return { v: "home" };
}

function urlOf(view: View): string {
  const q = new URLSearchParams();
  if (view.v === "p") q.set("v", "p"), q.set("id", view.id);
  if (view.v === "lab") {
    q.set("v", "lab");
    if (view.wf) q.set("wf", view.wf);
    if (view.author) q.set("new", "1");
  }
  if (view.v === "re") q.set("v", "re");
  const s = q.toString();
  return `${window.location.pathname}${s ? `?${s}` : ""}`;
}

export default function VideoDirector() {
  const [view, setView] = useState<View>({ v: "home" });
  const [workflows, setWorkflows] = useState<DirectorWorkflow[]>(STARTER_WORKFLOWS);
  const [prods, setProds] = useState<ProductionSummary[]>([]);
  const [intake, setIntake] = useState<{ w: DirectorWorkflow; story?: string } | null>(null);
  const [gpu, setGpu] = useState<boolean | null>(null);
  const [problem, setProblem] = useState("");

  const go = useCallback((next: View, replace = false) => {
    setView(next);
    if (replace) window.history.replaceState(null, "", urlOf(next));
    else window.history.pushState(null, "", urlOf(next));
    window.scrollTo({ top: 0 });
  }, []);

  const loadWorkflows = useCallback(async () => {
    try {
      const r = await api.workflows();
      setWorkflows(r.workflows);
      return r.workflows;
    } catch {
      return STARTER_WORKFLOWS;
    }
  }, []);
  const loadProds = useCallback(() => {
    api.productions().then((r) => setProds(r.items), (e) => setProblem(e instanceof Error ? e.message : "Your productions couldn't be read."));
  }, []);

  useEffect(() => {
    setView(readView());
    const pop = () => setView(readView());
    window.addEventListener("popstate", pop);
    void loadWorkflows();
    loadProds();
    bridgeStatus().then((s) => setGpu(s.ok)).catch(() => setGpu(false));
    return () => window.removeEventListener("popstate", pop);
  }, [loadWorkflows, loadProds]);

  const create = async (p: Production) => {
    const saved = await api.save(p);
    setIntake(null);
    loadProds();
    go({ v: "p", id: saved.production.id, fresh: true });
  };

  const nav = (label: string, Icon: typeof HomeIcon, on: boolean, click: () => void) => (
    <button type="button" className="vd-nav" aria-current={on ? "page" : undefined} onClick={click}>
      <Icon size={20} aria-hidden /> {label}
    </button>
  );

  return (
    <div className={`vd ${vdSans.variable}`}>
      <aside className="vd-side" aria-label="Video Director">
        <a className="vd-brand" href="/apps/video-director" onClick={(e) => { e.preventDefault(); go({ v: "home" }); }}>
          <span className="vd-brand-mark"><Clapperboard size={19} color="#fff" aria-hidden /></span>
          <span>
            <b>Director</b>
            <span>Video Director Chat</span>
          </span>
        </a>
        <button type="button" className="vd-new" onClick={() => go({ v: "home" })}>
          <Plus size={19} aria-hidden /> New production
        </button>
        {nav("Home", HomeIcon, view.v === "home", () => go({ v: "home" }))}
        {nav("Skill Lab", FlaskConical, view.v === "lab" && !view.author, () => go({ v: "lab" }))}
        {nav("New workflow", Wand2, view.v === "lab" && Boolean(view.author), () => go({ v: "lab", author: true }))}
        {nav("Reverse Engineer", ScanSearch, view.v === "re", () => go({ v: "re" }))}
        <h4>Recent productions</h4>
        {prods.length === 0 && <p className="vd-sub" style={{ fontSize: 15, padding: "0 14px" }}>Your productions show up here.</p>}
        {prods.slice(0, 10).map((p) => {
          const w = workflows.find((x) => x.id === p.workflowId);
          return (
            <button key={p.id} type="button" className="vd-recent" aria-current={view.v === "p" && view.id === p.id ? "page" : undefined} onClick={() => go({ v: "p", id: p.id })} title={`${p.title} · ${ago(p.updatedAt)}`}>
              <img src={p.cover || w?.image} alt="" />
              <span>{p.title}</span>
            </button>
          );
        })}
        <div className="vd-side-foot">
          <b>
            <span className={`vd-dot ${gpu ? "on" : gpu === false ? "off" : ""}`} /> {gpu ? "GPU renderer ready" : gpu === false ? "GPU renderer offline" : "Checking the GPU…"}
          </b>
          {gpu === false ? "Start tools/studio-bridge on this PC to render. Planning works without it." : "Clips render free on your own GPU with H3."}
        </div>
      </aside>

      <main className="vd-main">
        <nav className="vd-mobile-top" aria-label="Video Director">
          {nav("Home", HomeIcon, view.v === "home", () => go({ v: "home" }))}
          {nav("Skill Lab", FlaskConical, view.v === "lab", () => go({ v: "lab" }))}
          {nav("New workflow", Wand2, false, () => go({ v: "lab", author: true }))}
          {nav("Reverse Engineer", ScanSearch, view.v === "re", () => go({ v: "re" }))}
        </nav>
        {problem && view.v === "home" && <p className="vd-warnbox" style={{ margin: 16 }}>{problem}</p>}
        {view.v === "home" && (
          <Home
            workflows={workflows}
            productions={prods}
            onPick={(w, story) => setIntake({ w, story })}
            onOpen={(id) => go({ v: "p", id })}
            onLab={(wf) => go({ v: "lab", wf })}
            onAuthor={() => go({ v: "lab", author: true })}
            onReverse={() => go({ v: "re" })}
          />
        )}
        {view.v === "p" && <Workspace key={view.id} id={view.id} workflows={workflows} autoStart={Boolean(view.fresh)} onBack={() => go({ v: "home" })} onLab={(wf) => go({ v: "lab", wf })} onSaved={loadProds} />}
        {view.v === "re" && <ReverseEngineer onSaved={loadWorkflows} onOpenBrief={(w) => setIntake({ w })} onTest={(wf) => go({ v: "lab", wf, test: true })} />}
        {view.v === "lab" && <SkillLab key={`${view.wf ?? "lab"}${view.test ? "-t" : ""}`} workflows={workflows} initial={view.wf} authorOpen={view.author} autoTest={view.test} onWorkflows={loadWorkflows} onUse={(w) => { go({ v: "home" }); setIntake({ w }); }} />}
      </main>

      {intake && <IntakeModal workflow={intake.w} workflows={workflows} story={intake.story} onClose={() => setIntake(null)} onCreate={create} />}
    </div>
  );
}
