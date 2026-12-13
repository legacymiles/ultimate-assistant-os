import "server-only";

// ---------------------------------------------------------------------------
// Every change to a Game Studio project, in one place. The Studio tab's API
// route, Jarvis's chat tool and Claude Code's connector tools all call
// `runOp` — so there is exactly one way to create, resume or change a game,
// and one set of rules (dedupe, one-section edits, evidence-only gates).
// ---------------------------------------------------------------------------

import { setStatus, upsertAsset } from "../assets";
import { pinEngine } from "../engine";
import { computeGates } from "../gates";
import type { Scorecard } from "../scorecard";
import {
  addReference,
  addVersion,
  closeIssue,
  intake,
  nextStep,
  projectBrief,
  recordQa,
  recordScorecard,
  recordRun,
  setAnalysis,
  setSection,
  stageOf,
} from "../project";
import {
  SECTION_IDS,
  type AssetEntry,
  type AssetStatus,
  type EngineId,
  type GameProject,
  type Origin,
  type PlaytestRun,
  type QaReport,
  type RecreationMode,
  type Reference,
  type ReferenceAnalysis,
  type SectionId,
  type Version,
} from "../types";
import { readStudio, updateProject, updateStudio } from "./store";
import { storeImage } from "./media";

export type GameOp =
  | { op: "list" }
  | { op: "get"; id: string }
  | {
      op: "request";
      text: string;
      title?: string;
      id?: string;
      mode?: RecreationMode;
      forWhom?: string;
      references?: Omit<Reference, "id" | "addedAt">[];
      /** Pictures (or video frames) attached to the request, as data URLs. Stored, never inlined. */
      images?: string[];
    }
  | { op: "set_section"; id: string; section: SectionId; value: unknown; note?: string }
  | { op: "upsert_asset"; id: string; asset: AssetEntry }
  | { op: "asset_status"; id: string; assetId: string; status: AssetStatus; note?: string }
  | { op: "add_reference"; id: string; reference: Omit<Reference, "id" | "addedAt"> }
  | { op: "set_analysis"; id: string; refId: string; analysis: ReferenceAnalysis }
  | {
      op: "record_run";
      id: string;
      run: PlaytestRun;
      /** The run's screenshots as data URLs, matched to run.captures by label. Stored; the capture then links to them. */
      images?: { label: string; dataUrl: string }[];
    }
  | { op: "record_qa"; id: string; qa: QaReport }
  | { op: "record_scorecard"; id: string; card: Scorecard }
  | { op: "close_issue"; id: string; issueId: string; status: "fixed" | "wont-fix"; fixedIn?: string }
  | { op: "add_version"; id: string; version: Omit<Version, "id" | "at"> }
  | { op: "set_mode"; id: string; mode: RecreationMode }
  | { op: "pin_engine"; id: string; engine: EngineId; reason: string };

/** What a caller gets back: the project, where it stands, what is next. */
export interface ProjectView {
  project: GameProject;
  stage: ReturnType<typeof stageOf>;
  next: string;
  gates: ReturnType<typeof computeGates>;
}

export function view(p: GameProject): ProjectView {
  return { project: p, stage: stageOf(p), next: nextStep(p), gates: computeGates(p) };
}

/** A short summary row for lists. */
export function summary(p: GameProject) {
  const gates = computeGates(p);
  return {
    id: p.id,
    title: p.title,
    forWhom: p.forWhom,
    mode: p.mode,
    engine: p.blueprint.technical.engine.engine,
    stage: stageOf(p),
    next: nextStep(p),
    passed: gates.filter((g) => g.status === "pass").length,
    gates: gates.length,
    updatedAt: p.updatedAt,
    playUrl: p.playUrl,
    openIssues: p.issues.filter((i) => i.status === "open").length,
  };
}

let refSeq = 0;
function refId(now: string): string {
  refSeq = (refSeq + 1) % 1000;
  return `ref-${Date.parse(now).toString(36)}-${refSeq}`;
}

export async function runOp(uid: string, from: Origin, o: GameOp): Promise<unknown> {
  const now = new Date().toISOString();
  switch (o.op) {
    case "list": {
      const doc = await readStudio(uid);
      return { projects: doc.projects.map(summary).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) };
    }
    case "get": {
      const doc = await readStudio(uid);
      const p = doc.projects.find((x) => x.id === o.id);
      if (!p) throw new Error(`No Game Studio project "${o.id}".`);
      return { ...view(p), brief: projectBrief(p) };
    }
    case "request": {
      // Store attached pictures first; a reference holds a link, never the bytes.
      const stored: Omit<Reference, "id" | "addedAt">[] = [];
      for (const [i, img] of (o.images ?? []).slice(0, 8).entries()) {
        const url = await storeImage(uid, img);
        if (url) stored.push({ kind: "image", role: "gameplay", title: `Attached picture ${i + 1}`, url });
      }
      const refs = [...(o.references ?? []), ...stored];
      let created = false;
      let out: GameProject | undefined;
      await updateStudio(uid, (doc) => {
        const r = intake(doc.projects, { text: o.text, title: o.title, id: o.id, from, now, mode: o.mode, forWhom: o.forWhom });
        created = r.created;
        let p = r.project;
        for (const ref of refs) p = addReference(p, { ...ref, id: refId(now), addedAt: now }, now);
        out = p;
        const projects = doc.projects.filter((x) => x.id !== p.id);
        return { ...doc, projects: [...projects, p] };
      });
      return { created, ...view(out!), brief: projectBrief(out!) };
    }
    case "set_section": {
      if (!SECTION_IDS.includes(o.section)) throw new Error(`Unknown section "${o.section}".`);
      const p = await updateProject(uid, o.id, (x) => setSection(x, o.section, o.value as never, from, now, o.note));
      return view(p);
    }
    case "upsert_asset":
      return view(await updateProject(uid, o.id, (x) => setSection(x, "assets", upsertAsset(x.blueprint.assets, o.asset), from, now)));
    case "asset_status":
      return view(await updateProject(uid, o.id, (x) => setSection(x, "assets", setStatus(x.blueprint.assets, o.assetId, o.status, o.note), from, now)));
    case "add_reference":
      return view(await updateProject(uid, o.id, (x) => addReference(x, { ...o.reference, id: refId(now), addedAt: now }, now)));
    case "set_analysis":
      return view(await updateProject(uid, o.id, (x) => setAnalysis(x, o.refId, o.analysis, now)));
    case "record_run": {
      // Captures are local files on the machine that played; upload what came
      // with the run so the evidence can be looked at from any device.
      const byLabel = new Map<string, string>();
      for (const img of (o.images ?? []).slice(0, 12)) {
        const url = await storeImage(uid, img.dataUrl);
        if (url) byLabel.set(img.label, url);
      }
      const captures = o.run.captures.map((c) => (byLabel.has(c.label) ? { ...c, path: byLabel.get(c.label)! } : c));
      return view(await updateProject(uid, o.id, (x) => recordRun(x, { ...o.run, captures, at: o.run.at || now })));
    }
    case "record_qa":
      return view(await updateProject(uid, o.id, (x) => recordQa(x, { ...o.qa, at: o.qa.at || now })));
    case "record_scorecard":
      return view(await updateProject(uid, o.id, (x) => recordScorecard(x, { ...o.card, at: o.card.at || now })));
    case "close_issue":
      return view(await updateProject(uid, o.id, (x) => closeIssue(x, o.issueId, o.status, now, o.fixedIn)));
    case "add_version":
      return view(await updateProject(uid, o.id, (x) => addVersion(x, { ...o.version, id: `v${x.versions.length + 1}`, at: now })));
    case "set_mode":
      return view(await updateProject(uid, o.id, (x) => ({ ...x, mode: o.mode, updatedAt: now })));
    case "pin_engine":
      return view(
        await updateProject(uid, o.id, (x) =>
          setSection(x, "technical", { ...x.blueprint.technical, engine: pinEngine(x.blueprint.technical.engine, o.engine, o.reason) }, from, now),
        ),
      );
  }
}
