// ---------------------------------------------------------------------------
// What the director answers with, and how an answer changes a production.
//
// The director replies with one JSON object. Words go to the chat; a
// storyboard rewrites the board; a render request becomes a card that waits
// for the owner's yes — the director can never start a render by itself.
// ---------------------------------------------------------------------------

import { stageFor, tokenFor } from "./director";
import type { Production, ProductionScene, ProductionShot, RefRole } from "./types";

export const REPLY_FORMAT = `REPLY FORMAT — reply with ONE JSON object and nothing else:
{"say":"what you tell the owner, plain and short (markdown-light)",
 "questions":["at most two, only if something essential is missing"],
 "storyboard":null or {"scenes":[{"title":"","place":"","shots":[{"framing":"","move":"","action":"","durationSec":5,"cast":["token"],"prompt":"the full H3 prompt"}]}]},
 "render":null or {"shots":["1.1","1.2"],"why":"one line"},
 "refRoles":[{"ref":1,"role":"character|location|object|style|inspiration|music|footage","cast":"token if character"}],
 "review":null or {"shot":"1.1","score":7.5,"notes":"what is wrong and how to fix it"}}
Rules: "storyboard" is the WHOLE board when you change it (shots are numbered scene.shot, e.g. 2.3, by position). Put cast tokens in "cast", never in the prompt. Ask to render only shots that exist. "review" only when you were shown frames of that shot. Keep a storyboard to at most 12 shots unless the owner asks for more.`;

export interface DirectorReply {
  say: string;
  questions: string[];
  storyboard?: { scenes: { title: string; place: string; shots: Omit<ProductionShot, "id" | "label" | "status">[] }[] };
  render?: { shots: string[]; why: string };
  refRoles: { ref: number; role: RefRole; cast?: string }[];
  review?: { shot: string; score: number; notes: string };
  /** The model answered in JSON that didn't parse — the words were rescued, the rest was lost. */
  malformed?: boolean;
}

const ROLES: RefRole[] = ["character", "location", "object", "style", "inspiration", "music", "footage"];
const s = (v: unknown, max = 4000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The first {...} in a reply, parsed; a reply that isn't JSON is all "say". */
export function parseReply(text: string): DirectorReply {
  const raw = String(text ?? "").trim();
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  let o: Record<string, any> | null = null;
  if (a >= 0 && b > a) {
    const body = raw.slice(a, b + 1);
    try {
      o = JSON.parse(body);
    } catch {
      // Smaller models sometimes answer with one object PER KEY —
      // {"say":…},{"questions":…} — instead of one object. Merge them.
      try {
        const parts = JSON.parse(`[${body.replace(/}\s*\n\s*{/g, "},{")}]`);
        o = Array.isArray(parts) && parts.every((x) => x && typeof x === "object" && !Array.isArray(x)) ? Object.assign({}, ...parts) : null;
      } catch {
        o = null;
      }
    }
  }
  if (!o || typeof o !== "object") {
    // Broken JSON (a stray quote, cut off mid-answer): rescue the words, never show braces.
    if (a >= 0 && /"say"\s*:/.test(raw)) {
      const m = raw.match(/"say"\s*:\s*"((?:[^"\\]|\\.)*)/);
      let said = m?.[1] ?? "";
      try {
        said = JSON.parse(`"${said}"`);
      } catch {
        said = said.replace(/\\n/g, "\n").replace(/\\"/g, '"');
      }
      return { say: said.trim() || "(The director's answer came back garbled — ask again.)", questions: [], refRoles: [], malformed: true };
    }
    return { say: raw.replace(/^```\w*\n?|```$/g, "").trim(), questions: [], refRoles: [] };
  }

  const scenes = Array.isArray(o.storyboard?.scenes)
    ? o.storyboard.scenes.slice(0, 12).map((sc: any) => ({
        title: s(sc?.title, 80) || "Scene",
        place: s(sc?.place, 160),
        shots: (Array.isArray(sc?.shots) ? sc.shots : []).slice(0, 16).map((sh: any) => ({
          framing: s(sh?.framing, 60) || "medium shot",
          move: s(sh?.move, 60) || "static",
          action: s(sh?.action, 300),
          durationSec: Math.max(3, Math.min(15, Math.round(Number(sh?.durationSec) || 5))),
          cast: (Array.isArray(sh?.cast) ? sh.cast : []).map((t: unknown) => s(t, 40).replace(/^@/, "")).filter(Boolean).slice(0, 4),
          prompt: s(sh?.prompt, 1800),
        })).filter((sh: { prompt: string }) => sh.prompt.length > 20),
      })).filter((sc: { shots: unknown[] }) => sc.shots.length)
    : null;

  const shots = Array.isArray(o.render?.shots) ? o.render.shots.map((x: unknown) => s(String(x), 8)).filter((x: string) => /^\d+\.\d+$/.test(x)).slice(0, 12) : [];
  const score = Number(o.review?.score);
  return {
    say: s(o.say, 6000) || (scenes ? "Here's the storyboard." : ""),
    questions: (Array.isArray(o.questions) ? o.questions : []).map((q: unknown) => s(q, 300)).filter(Boolean).slice(0, 2),
    storyboard: scenes && scenes.length ? { scenes } : undefined,
    render: shots.length ? { shots, why: s(o.render?.why, 200) } : undefined,
    refRoles: (Array.isArray(o.refRoles) ? o.refRoles : [])
      .map((r: any) => ({ ref: Math.round(Number(r?.ref)), role: r?.role as RefRole, cast: s(r?.cast, 40) || undefined }))
      .filter((r: { ref: number; role: RefRole }) => r.ref >= 1 && ROLES.includes(r.role)),
    review: o.review && /^\d+\.\d+$/.test(s(o.review.shot, 8)) && Number.isFinite(score) && score >= 0 && score <= 10 ? { shot: s(o.review.shot, 8), score: Math.round(score * 10) / 10, notes: s(o.review.notes, 600) } : undefined,
  };
}

/**
 * A new board. A shot keeps its rendered clip only when it is the same shot:
 * same number AND the same prompt. A changed prompt means the clip is stale.
 */
export function applyStoryboard(p: Production, board: NonNullable<DirectorReply["storyboard"]>): Production {
  const old = new Map(p.scenes.flatMap((sc) => sc.shots).map((sh) => [sh.label, sh]));
  const tokens = new Set(p.cast.map((c) => c.token));
  const scenes: ProductionScene[] = board.scenes.map((sc, si) => {
    const shots: ProductionShot[] = sc.shots.map((sh, i) => {
      const label = `${si + 1}.${i + 1}`;
      const prev = old.get(label);
      const same = prev && prev.prompt === sh.prompt;
      return {
        id: same ? prev.id : `shot-${si + 1}-${i + 1}-${Math.random().toString(36).slice(2, 7)}`,
        label,
        ...sh,
        cast: sh.cast.filter((t) => tokens.has(t)),
        status: same ? prev.status : "planned",
        clipKey: same ? prev.clipKey : undefined,
        poster: same ? prev.poster : undefined,
        score: same ? prev.score : undefined,
        note: same ? prev.note : undefined,
      };
    });
    return { id: `scene-${si + 1}`, title: sc.title, place: sc.place, durationSec: shots.reduce((t, x) => t + x.durationSec, 0), shots };
  });
  const next = { ...p, scenes };
  return { ...next, stage: stageFor(next) };
}

/** Reference roles the director worked out (by Ref number) — only for refs nobody has said yet. */
export function applyRefRoles(p: Production, roles: DirectorReply["refRoles"]): Production {
  if (!roles.length) return p;
  const tokens = new Set(p.cast.map((c) => c.token));
  return {
    ...p,
    refs: p.refs.map((r, i) => {
      const hit = roles.find((x) => x.ref === i + 1);
      if (!hit || r.role !== "ask") return r;
      return { ...r, role: hit.role, castToken: hit.role === "character" && hit.cast && tokens.has(hit.cast) ? hit.cast : undefined };
    }),
  };
}

export function shotByLabel(p: Production, label: string): ProductionShot | undefined {
  return p.scenes.flatMap((sc) => sc.shots).find((sh) => sh.label === label);
}

export function patchShot(p: Production, id: string, patch: Partial<ProductionShot>): Production {
  const next = { ...p, scenes: p.scenes.map((sc) => ({ ...sc, shots: sc.shots.map((sh) => (sh.id === id ? { ...sh, ...patch } : sh)) })) };
  return { ...next, stage: stageFor(next) };
}

/** Minutes the local GPU needs, said plainly on the approval card (~6 min per 5 s clip measured). */
export function gpuMinutes(shots: ProductionShot[]): number {
  return Math.max(1, Math.round(shots.reduce((t, s) => t + (s.durationSec / 5) * 6, 0)));
}

export { tokenFor };
