// From records and faces to the piles on the table. Pure apart from the ids it makes.

import type { KnownPerson } from "@/lib/identity/signatures";
import type { NewPile, PileKind } from "../types";
import { personWord } from "./classify";
import { groupFaces } from "./cluster";
import type { Category, FaceRecord, FileRecord, Question, SortState } from "./types";

export const CATEGORY_PILES: Record<Category, { label: string; kind: PileKind }> = {
  cooking: { label: "Cooking", kind: "cooking" },
  christmas: { label: "Christmas", kind: "event" },
  thanksgiving: { label: "Thanksgiving", kind: "event" },
  birthday: { label: "Birthdays", kind: "event" },
  wedding: { label: "Weddings", kind: "event" },
  beach: { label: "Beach", kind: "place" },
  screenshot: { label: "Screenshots", kind: "screenshot" },
  meme: { label: "Memes", kind: "meme" },
};
export const NOT_SURE = "Not sure";

export interface Built {
  piles: NewPile[];
  questions: Question[];
}

/**
 * `files` are the ones on the table now; `faces` may include faces from earlier
 * sorts, which help to group but put nothing on the table. Updates `state` with
 * the pile ids and names it hands out, so they stay put between batches.
 */
export function buildPiles(files: FileRecord[], faces: FaceRecord[], known: KnownPerson[], state: SortState, now = Date.now()): Built {
  const here = new Map(files.filter((f) => !f.file.duplicateOf).map((f) => [f.id, f]));
  // Faces on memes, screenshots and doubles are nobody to be named.
  const skip = new Set(files.filter((f) => f.file.duplicateOf || f.category === "meme" || f.category === "screenshot").map((f) => f.id));
  const { groups, maybes } = groupFaces(faces.filter((f) => !skip.has(f.mediaId)), known, state);
  const names = new Map(known.map((k) => [k.identityId, k.name]));
  const piles: NewPile[] = [];
  const piled = new Set<string>();
  const taken = new Set<string>();
  const pileIds: (string | null)[] = [];

  const order = groups.map((g, i) => ({ g, i })).sort((a, b) => b.g.faces.length - a.g.faces.length);
  for (const { g, i } of order) {
    const items = g.faces.filter((f) => here.has(f.face.mediaId));
    const onePerPhoto = [...new Map(items.map((f) => [f.face.mediaId, f])).values()];
    // One unnamed face is a stranger in a photo, not a pile.
    if (!onePerPhoto.length || (!g.identityId && new Set(g.faces.map((f) => f.face.mediaId)).size < 2)) {
      pileIds[i] = null;
      continue;
    }
    const pileId =
      g.faces.map((f) => state.pileOf[f.face.id]).find((p) => p && !taken.has(p)) ?? crypto.randomUUID();
    taken.add(pileId);
    pileIds[i] = pileId;
    for (const f of g.faces) state.pileOf[f.face.id] = pileId;

    let label: string;
    if (g.identityId) label = names.get(g.identityId) ?? state.names[g.identityId] ?? NOT_SURE;
    else {
      const word = personWord(g.faces.map((f) => f.face.who));
      label = state.labels[pileId] ?? "";
      if (!label || (label.startsWith("Person ") && word !== "Person")) {
        const used = new Set(Object.values(state.labels));
        let n = 1;
        while (used.has(`${word} ${n}`)) n++;
        label = state.labels[pileId] = `${word} ${n}`;
      }
    }
    piles.push({ id: pileId, kind: "person", label, identityId: g.identityId, items: onePerPhoto.map((f) => ({ mediaId: f.face.mediaId, confidence: f.confidence })) });
    for (const f of onePerPhoto) piled.add(f.face.mediaId);
  }

  const byCategory = new Map<Category, string[]>();
  for (const f of here.values()) if (f.category) byCategory.set(f.category, [...(byCategory.get(f.category) ?? []), f.id]);
  for (const [category, ids] of byCategory) {
    const id = (state.categoryPiles[category] ??= crypto.randomUUID());
    piles.push({ id, ...CATEGORY_PILES[category], identityId: null, items: ids.map((mediaId) => ({ mediaId, confidence: 1 })) });
    for (const m of ids) piled.add(m);
  }
  const rest = [...here.keys()].filter((id) => !piled.has(id));
  if (rest.length)
    piles.push({ id: (state.categoryPiles.unsure ??= crypto.randomUUID()), kind: "other", label: NOT_SURE, identityId: null, items: rest.map((mediaId) => ({ mediaId, confidence: 0 })) });

  const crops = (i: number) => groups[i].faces.slice(0, 3).map((f) => f.face.crop);
  const faceIds = (i: number) => groups[i].faces.map((f) => f.face.id);
  const questions: Question[] = [];
  for (const m of maybes) {
    if (!groups[m.a].faces.some((f) => here.has(f.face.mediaId))) continue;
    const id = m.identityId ? `is:${[...faceIds(m.a)].sort()[0]}:${m.identityId}` : `same:${[faceIds(m.a).sort()[0], faceIds(m.b).sort()[0]].sort().join("|")}`;
    if ((state.snoozed[id] ?? 0) > now) continue;
    questions.push({
      id,
      kind: m.identityId ? "is_person" : "same_group",
      pileId: pileIds[m.a] ?? null,
      otherPileId: m.b >= 0 ? (pileIds[m.b] ?? null) : null,
      identityId: m.identityId,
      name: m.identityId ? (names.get(m.identityId) ?? "") : (state.labels[pileIds[m.b] ?? ""] ?? "this person"),
      faces: crops(m.a),
      otherFaces: m.b >= 0 ? crops(m.b) : [],
      faceIds: faceIds(m.a),
      otherFaceIds: m.b >= 0 ? faceIds(m.b) : [],
      score: Math.round(m.score * 1000) / 1000,
    });
  }
  return { piles: piles.sort((a, b) => b.items.length - a.items.length), questions };
}
