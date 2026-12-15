"use client";

// ---------------------------------------------------------------------------
// One project's Build Lab in the browser: its saved state (synced across
// devices under timeline-lab:v1:<projectId>), the model pick, and a turn.
//
// A turn goes through the ONE harness door — askBrain — with the lab's own
// cloud route (long answers) and the PC plan as the other rung, so a model
// that fails steps down with one line saying so, never a dead end. The lab
// never runs a tool loop of its own: the model answers in JSON (labPrompt.ts)
// and the pure engine applies it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { askBrain, cloudBrain, planBrain } from "@/lib/jarvis-brain";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { GLM_FREE } from "@/lib/new-jarvis/chatModels";
import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { useRemotePull } from "@/lib/sync/useSync";
import type { Project } from "@/lib/types";
import { APP_RECORDS, recordFor } from "@/lib/timeline/appRecords";
import type { AppRecord } from "@/lib/timeline/records";
import {
  addFeatureByHand,
  addMessage,
  addReference,
  editReference,
  referenceImages,
  referenceRefusal,
  removeReference,
  startFromApp,
  type AppBase,
  type NewReference,
  applyTurn,
  editFeature,
  editSection,
  markPrompted,
  parseTurn,
  rejectFeature,
  restorePrototype,
  seedLab,
  setStatus,
  uid,
  type FeatureStatus,
  type Lab,
  type LabFeature,
  type SectionId,
} from "./engine";
import { foldInRequest, inspectRequest, labMessages, labSystem, REWRITE_ALL } from "./labPrompt";

export const labKey = (projectId: string) => `timeline-lab:v1:${projectId}`;
const MODEL_KEY = "timeline-lab:model:v1";
const now = () => new Date().toISOString();

/** An app record as the lab's starting point. */
export function appBase(r: AppRecord): AppBase {
  return {
    slug: r.slug,
    title: r.title,
    category: r.category,
    route: r.route,
    whatItDoes: r.whatItDoes,
    features: r.features,
    mustKeep: r.mustKeep,
    routes: r.code.api.map((a) => a.path),
    tables: r.code.tables.map((t) => t.name),
  };
}

/** Every existing app the lab can start from, A–Z. */
export const STARTABLE_APPS = [...APP_RECORDS].filter((r) => r.whatItDoes || r.features.length).sort((a, b) => a.title.localeCompare(b.title));

function seedFor(project: Project): Lab {
  const r = recordFor(project);
  return seedLab({
    projectId: project.id,
    name: project.name,
    oneLiner: project.one_liner,
    overview: project.overview,
    projectFeatures: project.features.map((f) => ({ title: f.title, description: f.description })),
    record: r
      ? {
          whatItDoes: r.whatItDoes,
          features: r.features,
          mustKeep: r.mustKeep,
          category: r.category,
          route: r.route,
          routes: r.code.api.map((a) => a.path),
          tables: r.code.tables.map((t) => t.name),
        }
      : null,
    now: now(),
  });
}

function load(project: Project): Lab {
  const saved = loadLocal<Lab | null>(labKey(project.id), null);
  return saved && saved.v === 1 && saved.projectId === project.id ? saved : seedFor(project);
}

export function useLabModel(): [string, (id: string) => void] {
  const [model, setModelState] = useState(GLM_FREE);
  useEffect(() => {
    setModelState(loadLocal(MODEL_KEY, GLM_FREE));
  }, []);
  const setModel = useCallback((id: string) => {
    setModelState(id);
    saveSynced(MODEL_KEY, id);
  }, []);
  return [model, setModel];
}

export function useLab(project: Project) {
  const [lab, setLabState] = useState<Lab>(() => load(project));
  const [busy, setBusy] = useState(false);
  const [stepNote, setStepNote] = useState("");
  const [model, setModel] = useLabModel();
  const wake = useWake();
  const ref = useRef(lab);
  const abort = useRef<AbortController | null>(null);

  // A different project: its own lab.
  useEffect(() => {
    const l = load(project);
    ref.current = l;
    setLabState(l);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  useRemotePull(labKey(project.id), () => {
    const l = load(project);
    ref.current = l;
    setLabState(l);
  });

  const commit = useCallback((next: Lab) => {
    ref.current = next;
    setLabState(next);
    saveSynced(labKey(next.projectId), next);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || abort.current) return;
      const before = ref.current;
      const system = labSystem(before);
      const messages = labMessages(before, q);
      commit(addMessage(before, { id: uid("you"), role: "you", text: q, at: now() }));
      setBusy(true);
      setStepNote("");
      const ctrl = new AbortController();
      abort.current = ctrl;
      let note = "";
      try {
        const answer = await askBrain({
          model,
          planReachable: wake.plan,
          onNote: (n) => {
            note = n;
            setStepNote(n);
          },
          plan: planBrain({ system, messages, raw: true, signal: ctrl.signal, timeoutMs: 290_000 }),
          cloud: cloudBrain({ url: "/api/timeline-lab/turn", body: { system, images: referenceImages(before) }, messages, signal: ctrl.signal, timeoutMs: 290_000 }),
        });
        const raw = String(answer.text ?? "");
        // Development only: the last raw answer, so a parse miss can be read exactly.
        if (process.env.NODE_ENV !== "production") (window as unknown as { __labLastRaw?: string }).__labLastRaw = raw;
        const turn = parseTurn(raw);
        const cut = (answer as { cut?: boolean }).cut;
        const applied = applyTurn(ref.current, turn, now());
        // A model that says it changed things but sent none of them: say so, plainly.
        const claimed = !applied.changes.length && !applied.proposed.length && /\b(folded|updated|added|rewrote|rewritten|filled in|changed|built)\b/i.test(turn.reply);
        const warn = claimed ? `\n\n⚠ ${String(answer.model ?? "This model") || "This model"} described changes but sent none, so nothing in the lab changed. Ask again, or pick a stronger model in the menu above.` : "";
        commit(
          addMessage(applied.lab, {
            id: uid("j"),
            role: "jarvis",
            text: turn.reply + warn + (cut ? "\n\n(The answer was cut off at its length limit — ask me to continue, or for a smaller step.)" : ""),
            at: now(),
            model: String(answer.model ?? ""),
            ...(note || answer.note ? { note: note || answer.note } : {}),
            ...(applied.changes.length ? { changes: applied.changes } : {}),
            ...(applied.proposed.length ? { proposed: applied.proposed } : {}),
          }),
        );
      } catch (e) {
        const stopped = e instanceof DOMException && e.name === "AbortError";
        commit(
          addMessage(ref.current, {
            id: uid("j"),
            role: "jarvis",
            text: stopped ? "Stopped. Nothing was changed." : String((e as Error)?.message ?? e),
            at: now(),
            error: true,
          }),
        );
      } finally {
        abort.current = null;
        setBusy(false);
        setStepNote("");
      }
    },
    [commit, model, wake.plan],
  );

  const stop = useCallback(() => abort.current?.abort(), []);
  const act = useCallback((fn: (l: Lab, at: string) => Lab) => commit(fn(ref.current, now())), [commit]);

  return {
    lab,
    busy,
    stepNote,
    model,
    setModel,
    planReachable: wake.plan,
    send,
    stop,
    approve: (name: string) => act((l, at) => setStatus(l, name, "approved", at)),
    reject: (name: string) => act((l, at) => rejectFeature(l, name, at)),
    setStatus: (name: string, status: FeatureStatus) => act((l, at) => setStatus(l, name, status, at)),
    editFeature: (id: string, patch: Partial<LabFeature>) => act((l, at) => editFeature(l, id, patch, at)),
    addFeature: (name: string) => act((l, at) => addFeatureByHand(l, name, at)),
    editSection: (id: SectionId | "opening", text: string) => act((l, at) => editSection(l, id, text, at)),
    restorePrototype: (i: number) => act((l, at) => restorePrototype(l, i, at)),
    markPrompted: () => act((l, at) => markPrompted(l, at)),
    clearChat: () => act((l, at) => ({ ...l, messages: [], updatedAt: at })),
    reseed: () => commit(seedFor(project)),
    /** Starts from an existing app; returns what it added, for the one-line result. */
    startFrom: (slug: string) => {
      const r = APP_RECORDS.find((x) => x.slug === slug);
      if (!r) return null;
      const out = startFromApp(ref.current, appBase(r), now(), project.catalog_slug === slug);
      commit(out.lab);
      return { title: r.title, listed: r.features.length, added: out.added, filled: out.filled };
    },
    /** Adds a reference; returns why it couldn't, or null. */
    addReference: (r: NewReference) => {
      const why = referenceRefusal(ref.current, r);
      if (!why) act((l, at) => addReference(l, r, at));
      return why;
    },
    editReference: (id: string, take: string) => act((l, at) => editReference(l, id, take, at)),
    removeReference: (id: string) => act((l, at) => removeReference(l, id, at)),
    foldIn: () => void send(foldInRequest(ref.current.unfolded)),
    rewriteAll: () => void send(REWRITE_ALL),
    inspect: (report: string) => void send(inspectRequest(report)),
  };
}

export type LabApi = ReturnType<typeof useLab>;
