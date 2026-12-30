// ---------------------------------------------------------------------------
// Which faces are one person. Pure.
//
// Average linkage: a face joins a group only if it looks like the group as a
// WHOLE (mean likeness to all its members), so one bad pair cannot chain two
// people together. Two faces in one photo are never the same person.
// Because signatures have length 1, mean likeness is just a dot product with
// the running sum of the group, which keeps thousands of faces cheap.
// ---------------------------------------------------------------------------

import { ASK_AT, SAME_AT, scoreAgainst, type KnownPerson } from "@/lib/identity/signatures";
import type { FaceRecord, SortState } from "./types";

export interface Group {
  /** Set when this group is a person we already know. */
  identityId: string | null;
  faces: { face: FaceRecord; confidence: number }[];
}

export interface Maybe {
  a: number;
  /** Another group, or -1 when the question is about a known person. */
  b: number;
  identityId: string | null;
  score: number;
}

interface Box { identityId: string | null; faces: FaceRecord[]; sum: number[]; n: number; media: Set<string>; ids: Set<string> }

const box = (identityId: string | null): Box => ({ identityId, faces: [], sum: new Array(128).fill(0), n: 0, media: new Set(), ids: new Set() });

function put(g: Box, f: FaceRecord) {
  g.faces.push(f);
  g.media.add(f.mediaId);
  g.ids.add(f.id);
  if (f.signature && f.founds) {
    for (let i = 0; i < g.sum.length; i++) g.sum[i] += f.signature[i];
    g.n++;
  }
}

const dot = (a: number[], b: number[]) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

export function groupFaces(faces: FaceRecord[], known: KnownPerson[], state: Pick<SortState, "apart" | "together" | "rejected">): { groups: Group[]; maybes: Maybe[] } {
  const apart = new Map<string, Set<string>>();
  for (const [x, y] of state.apart) {
    (apart.get(x) ?? apart.set(x, new Set()).get(x)!).add(y);
    (apart.get(y) ?? apart.set(y, new Set()).get(y)!).add(x);
  }
  const rejected = new Set(state.rejected.map((r) => `${r.identityId}|${r.faceId}`));
  const clash = (g: Box, f: FaceRecord) => g.media.has(f.mediaId) || [...(apart.get(f.id) ?? [])].some((o) => g.ids.has(o));
  const clashes = (x: Box, y: Box) => x.faces.some((f) => clash(y, f));

  const boxes: Box[] = [];
  const byIdentity = new Map<string, Box>();
  const personBox = (id: string) => byIdentity.get(id) ?? (byIdentity.set(id, box(id)), boxes.push(byIdentity.get(id)!), byIdentity.get(id)!);

  // Best faces first, so groups start from clear pictures. The id breaks ties,
  // so the same input always gives the same groups.
  const ordered = [...faces].sort((a, b) => Number(b.founds) - Number(a.founds) || a.id.localeCompare(b.id));
  const loose: FaceRecord[] = [];
  for (const f of ordered) if (f.identityId) put(personBox(f.identityId), f);

  for (const f of ordered) {
    if (f.identityId || !f.signature) continue;
    let best: { id: string; score: number } | null = null;
    for (const p of known) {
      if (rejected.has(`${p.identityId}|${f.id}`)) continue;
      const score = scoreAgainst(f.signature, p.signatures);
      const have = byIdentity.get(p.identityId);
      if (score >= SAME_AT && (!best || score > best.score) && !(have && clash(have, f))) best = { id: p.identityId, score };
    }
    if (best) put(personBox(best.id), f);
    else loose.push(f);
  }

  const groups: Box[] = [];
  const late: FaceRecord[] = [];
  for (const f of loose) {
    let best = -1, score = SAME_AT;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const s = dot(f.signature!, g.sum) / g.n;
      if (s >= score && !clash(g, f)) { best = i; score = s; }
    }
    if (best >= 0) put(groups[best], f);
    else if (f.founds) { const g = box(null); put(g, f); groups.push(g); }
    else late.push(f);
  }

  // Merge groups that look alike as wholes (order of arrival can split one person).
  const gone = new Set<Box>();
  const into = new Map<Box, Box>();
  const root = (g: Box): Box => (into.has(g) ? root(into.get(g)!) : g);
  const merge = (keep: Box, lose: Box) => {
    for (const f of lose.faces) put(keep, f);
    into.set(lose, keep);
    gone.add(lose);
  };
  const where = new Map<string, Box>();
  for (const g of groups) for (const f of g.faces) where.set(f.id, g);
  for (const [x, y] of state.together) {
    const gx = where.get(x), gy = where.get(y);
    if (gx && gy && root(gx) !== root(gy)) merge(root(gx), root(gy));
  }
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < groups.length; i++)
    for (let j = i + 1; j < groups.length; j++) {
      const s = dot(groups[i].sum, groups[j].sum) / (groups[i].n * groups[j].n);
      if (s >= SAME_AT) pairs.push([s, i, j]);
    }
  for (const [, i, j] of pairs.sort((a, b) => b[0] - a[0])) {
    const x = root(groups[i]), y = root(groups[j]);
    if (x !== y && dot(x.sum, y.sum) / (x.n * y.n) >= SAME_AT && !clashes(x, y)) merge(x, y);
  }
  const alive = groups.filter((g) => !gone.has(g));
  boxes.push(...alive);
  for (const f of late) {
    let best: Box | null = null, score = SAME_AT;
    for (const g of alive) {
      const s = dot(f.signature!, g.sum) / g.n;
      if (s >= score && !clash(g, f)) { best = g; score = s; }
    }
    if (best) put(best, f);
  }

  const maybes: Maybe[] = [];
  boxes.forEach((g, i) => {
    if (g.identityId || !g.n) return;
    for (const p of known) {
      if (g.faces.some((f) => rejected.has(`${p.identityId}|${f.id}`))) continue;
      const have = byIdentity.get(p.identityId);
      if (have && clashes(have, g)) continue;
      const score = g.faces.reduce((s, f) => s + (f.signature ? scoreAgainst(f.signature, p.signatures) : 0), 0) / g.faces.length;
      if (score >= ASK_AT) maybes.push({ a: i, b: -1, identityId: p.identityId, score });
    }
    for (let j = i + 1; j < boxes.length; j++) {
      const o = boxes[j];
      if (o.identityId || !o.n) continue;
      const score = dot(g.sum, o.sum) / (g.n * o.n);
      if (score >= ASK_AT && !clashes(g, o)) maybes.push({ a: i, b: j, identityId: null, score });
    }
  });

  return {
    groups: boxes.map((g) => ({
      identityId: g.identityId,
      faces: g.faces.map((face) => {
        const others = g.n - (face.founds && face.signature ? 1 : 0);
        const confidence = face.signature && others > 0 ? (dot(face.signature, g.sum) - (face.founds ? 1 : 0)) / others : 1;
        return { face, confidence: Math.round(Math.max(0, Math.min(1, confidence)) * 1000) / 1000 };
      }),
    })),
    maybes: maybes.sort((a, b) => b.score - a.score),
  };
}
