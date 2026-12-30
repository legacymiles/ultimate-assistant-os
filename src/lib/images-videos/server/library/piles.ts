import "server-only";

// Piles on the table. A photo sits in one pile at a time, and one that was
// taken out of a pile never comes back to it unless the person puts it back.

import type { FileView, NewPile, PileDetail, PileItemRow, PileKind, PileRow, PileView } from "../../types";
import { Fail, bad, id as asId, ids as asIds, notFound, text } from "../http";
import { fileViews } from "../views";
import { dropPerson, putWords } from "./words";
import { NOT_SURE, among, every, filesByIds, isNamed, isNotSure, nowIso, unique, wordOf, type Holder } from "./common";

/** One screen of prints. The count on the pile is always the true one. */
export const MOST_ON_SCREEN = 600;

export async function ownPile(who: Holder, id: string): Promise<PileRow> {
  const p = await who.db.get("media_piles", { id });
  if (!p) throw notFound("that pile");
  return p;
}
/** What is in a pile and not in the bin. */
export async function liveItems(who: Holder, pileIds: string[]): Promise<PileItemRow[]> {
  if (!pileIds.length) return [];
  const [items, binned] = await Promise.all([pileIds.length > 100 ? among(who.db, "media_pile_items", "pile_id", pileIds, { removed_at: null }) : every(who.db, "media_pile_items", { pile_id: { in: pileIds }, removed_at: null }), who.db.list("media_files", { trashed_at: { not: null } })]);
  const gone = new Set(binned.map((f) => f.id));
  return items.filter((i) => !gone.has(i.media_id));
}
async function recount(who: Holder, pileIds: string[]): Promise<void> {
  for (const id of unique(pileIds)) await who.db.update("media_piles", { id }, { count: await who.db.count("media_pile_items", { pile_id: id, removed_at: null }) });
}
export { recount as recountPiles };

/** Open piles, newest first. Piles with nothing left in them are not shown. */
export async function pileViews(who: Holder, only?: string[]): Promise<PileView[]> {
  const piles = await who.db.list("media_piles", { state: "open", ...(only ? { id: { in: only } } : {}) }, { order: "created_at", desc: true });
  const items = await liveItems(who, piles.map((p) => p.id)), by = new Map<string, PileItemRow[]>();
  for (const i of items) (by.get(i.pile_id) ?? by.set(i.pile_id, []).get(i.pile_id)!).push(i);
  const top = new Map([...by].map(([id, list]) => [id, list.sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0)).slice(0, 4).map((i) => i.media_id)]));
  const views = new Map((await fileViews(who, await filesByIds(who.db, unique([...top.values()].flat())))).map((v) => [v.id, v]));
  return piles.filter((p) => by.has(p.id)).map((p) => view(p, by.get(p.id)!.length, top.get(p.id)!.flatMap((m) => views.get(m) ?? [])));
}
const view = (p: PileRow, count: number, faces: FileView[]): PileView =>
  ({ id: p.id, kind: p.kind, label: p.label, identityId: p.identity_id, named: isNamed(p), count, faces, createdAt: p.created_at });

/** The album this pile most likely belongs in. */
export async function suggestedAlbum(who: Holder, p: PileRow): Promise<string | null> {
  const albums = await who.db.list("media_albums", {});
  const by = (f: (a: (typeof albums)[number]) => boolean) => albums.find(f)?.id;
  return by((a) => a.id === p.suggested_album_id)
    ?? (p.identity_id ? by((a) => a.identity_id === p.identity_id) : undefined)
    ?? (isNamed(p) && !isNotSure(p) ? by((a) => wordOf(a.name) === wordOf(p.label)) : undefined)
    ?? (["meme", "cooking", "screenshot"].includes(p.kind) ? by((a) => a.kind === p.kind) : undefined)
    ?? null;
}

export async function pileDetail(who: Holder, id: string): Promise<PileDetail> {
  const pile = await ownPile(who, id);
  const [live, out, suggestedAlbumId] = await Promise.all([
    liveItems(who, [id]),
    who.db.list("media_pile_items", { pile_id: id, removed_at: { not: null } }, { order: "removed_at", desc: true, limit: 100 }),
    suggestedAlbum(who, pile),
  ]);
  // The doubtful ones first: a stranger is easiest to spot at the top.
  live.sort((a, b) => (a.confidence ?? 0) - (b.confidence ?? 0) || a.media_id.localeCompare(b.media_id));
  const shown = live.slice(0, MOST_ON_SCREEN), best = live.slice(-4).reverse();
  const rows = await filesByIds(who.db, unique([...shown, ...best, ...out].map((i) => i.media_id)));
  const views = new Map((await fileViews(who, rows)).map((v) => [v.id, v])), binned = new Set(rows.filter((r) => r.trashed_at).map((r) => r.id));
  const seen = (m: string) => views.get(m) ?? [];
  return {
    ...view(pile, live.length, best.flatMap((i) => seen(i.media_id))),
    items: shown.flatMap((i) => { const v = views.get(i.media_id); return v ? [{ ...v, confidence: i.confidence }] : []; }),
    removed: out.filter((i) => !binned.has(i.media_id)).flatMap((i) => seen(i.media_id)),
    suggestedAlbumId,
  };
}

/** The pile already on the table that a new one is really part of. "Woman 1" from two sorts may be two people, so a person only matches by who they are. */
const samePile = (p: NewPile, row: PileRow) =>
  row.kind === p.kind && (p.kind === "person" ? !!p.identityId && row.identity_id === p.identityId : wordOf(row.label) === wordOf(p.label));

/** From the sorter: new piles, or more photos for piles it already made. Answers with the piles they went to. */
export async function addToPiles(who: Holder, sent: NewPile[]): Promise<string[]> {
  const [made, open] = await Promise.all([
    who.db.list("media_piles", { id: { in: sent.map((p) => p.id) } }),
    who.db.list("media_piles", { state: "open" }, { order: "created_at" }),
  ]);
  const piles = sent.map((p) => (made.some((h) => h.id === p.id) ? p : { ...p, id: open.find((row) => samePile(p, row))?.id ?? p.id }));
  const all = unique(piles.flatMap((p) => p.items.map((i) => i.mediaId)));
  const [files, sitting, have] = await Promise.all([
    among(who.db, "media_files", "id", all),
    among(who.db, "media_pile_items", "media_id", all),
    who.db.list("media_piles", { id: { in: piles.map((p) => p.id) } }),
  ]);
  const file = new Map(files.map((f) => [f.id, f]));
  if (all.some((m) => !file.has(m) || file.get(m)!.room_id)) throw notFound("one of those photos");
  const taken = new Set(sitting.filter((i) => !i.removed_at).map((i) => i.media_id)), turnedAway = new Set(sitting.filter((i) => i.removed_at).map((i) => `${i.pile_id}/${i.media_id}`));

  // Each sort counts from "Woman 1", so a new face takes the next free number.
  const used = new Set(open.map((p) => wordOf(p.label)));
  const freeLabel = (p: NewPile) => {
    let label = p.label;
    if (!isNamed({ kind: p.kind, label, identity_id: p.identityId }) && /\d$/.test(label)) {
      const base = label.replace(/\s*#?\d+$/, "");
      for (let n = 1; used.has(wordOf(label)); n++) label = `${base} ${n}`;
    }
    used.add(wordOf(label));
    return label;
  };
  const added = await who.db.insertNew("media_piles", piles.filter((p) => !have.some((h) => h.id === p.id)).map((p) => ({ id: p.id, kind: p.kind, label: freeLabel(p), identity_id: p.identityId })));
  const rows = new Map([...have, ...added].map((p) => [p.id, p]));
  if (piles.some((p) => !rows.has(p.id))) throw notFound("one of those piles");
  for (const p of piles) {
    const row = rows.get(p.id)!;
    // Already said yes to, already in a pile, or taken out of this one: leave it be.
    const fresh = p.items.filter((i) => !file.get(i.mediaId)!.approved_at && !taken.has(i.mediaId) && !turnedAway.has(`${p.id}/${i.mediaId}`));
    if (!fresh.length) continue;
    // More of the same after the pile was put away: it comes back with only the new ones.
    if (row.state !== "open") {
      await who.db.remove("media_pile_items", { pile_id: p.id, removed_at: null });
      await who.db.update("media_piles", { id: p.id }, { state: "open" });
    }
    await who.db.insertNew("media_pile_items", fresh.map((i) => ({ pile_id: p.id, media_id: i.mediaId, confidence: i.confidence })));
    for (const i of fresh) taken.add(i.mediaId);
    await nameFiles(who, row, fresh.map((i) => i.mediaId));
  }
  await recount(who, piles.map((p) => p.id));
  return unique(piles.map((p) => p.id));
}

/** A named person's pile puts that name on its photos. */
async function nameFiles(who: Holder, pile: PileRow, mediaIds: string[]): Promise<void> {
  if (pile.kind !== "person" || !isNamed(pile)) return;
  await putWords(who, mediaIds.map((mediaId) => ({ mediaId, word: { label: pile.label, kind: "person", identityId: pile.identity_id, source: "typed", state: "kept" } })));
}

function mustBeOpen(p: PileRow): void {
  if (p.state !== "open") throw new Fail(409, "put_away", "That pile is already in the drawer. Undo that first, then change it.", { label: "See the drawer", href: "/apps/images-videos/drawer" });
}

/** Photos that belong nowhere go to "Not sure", never quietly out of sight. */
async function toNotSure(who: Holder, mediaIds: string[]): Promise<void> {
  const [files, sitting, open] = await Promise.all([
    among(who.db, "media_files", "id", mediaIds, { approved_at: null }),
    among(who.db, "media_pile_items", "media_id", mediaIds, { removed_at: null }),
    who.db.list("media_piles", { kind: "other", label: NOT_SURE, state: "open" }, { order: "created_at" }),
  ]);
  const placed = new Set(sitting.map((i) => i.media_id)), homeless = files.filter((f) => !placed.has(f.id));
  if (!homeless.length) return;
  const pile = open[0] ?? (await who.db.insert("media_piles", [{ kind: "other", label: NOT_SURE }]))[0];
  await who.db.upsert("media_pile_items", homeless.map((f) => ({ pile_id: pile.id, media_id: f.id, confidence: 0, removed_at: null })));
  await recount(who, [pile.id]);
}

/** Photos back from the bin: if their pile was put away without them, they land in "Not sure". */
export async function backOnTable(who: Holder, mediaIds: string[]): Promise<void> {
  const files = await among(who.db, "media_files", "id", mediaIds, { approved_at: null, room_id: null });
  const sitting = await among(who.db, "media_pile_items", "media_id", files.map((f) => f.id), { removed_at: null });
  const open = new Set((await among(who.db, "media_piles", "id", unique(sitting.map((i) => i.pile_id)), { state: "open" })).map((p) => p.id));
  for (const i of sitting.filter((x) => !open.has(x.pile_id))) await who.db.remove("media_pile_items", { pile_id: i.pile_id, media_id: i.media_id });
  await toNotSure(who, files.map((f) => f.id));
}

async function takeOut(who: Holder, pile: PileRow, mediaIds: string[]): Promise<void> {
  mustBeOpen(pile);
  if (isNotSure(pile)) throw bad("These are already the ones we're not sure about. Put them in another pile instead.");
  const rows = await among(who.db, "media_pile_items", "media_id", mediaIds, { pile_id: pile.id });
  if (rows.length !== mediaIds.length) throw notFound("one of those photos");
  const live = rows.filter((r) => !r.removed_at).map((r) => r.media_id);
  if (live.length) await who.db.update("media_pile_items", { pile_id: pile.id, media_id: { in: live } }, { removed_at: nowIso() });
  // If a Keep was cut off halfway, whatever it had already put away comes back out.
  const halves = await who.db.list("media_approvals", { pile_id: pile.id });
  if (halves.length) {
    const undone = await among(who.db, "media_album_items", "media_id", mediaIds, { approval_id: { in: halves.map((h) => h.id) } });
    if (undone.length) {
      await who.db.remove("media_album_items", { media_id: { in: undone.map((u) => u.media_id) }, approval_id: { in: halves.map((h) => h.id) } });
      await who.db.update("media_files", { id: { in: undone.map((u) => u.media_id) } }, { approved_at: null });
    }
  }
  if (pile.kind === "person" && isNamed(pile)) await dropPerson(who, mediaIds, pile.label, pile.identity_id);
  await toNotSure(who, mediaIds);
}

async function putBack(who: Holder, pile: PileRow, mediaIds: string[]): Promise<void> {
  mustBeOpen(pile);
  const rows = await among(who.db, "media_pile_items", "media_id", mediaIds);
  if (mediaIds.some((m) => !rows.some((r) => r.pile_id === pile.id && r.media_id === m))) throw notFound("one of those photos");
  const kept = await among(who.db, "media_files", "id", mediaIds, { approved_at: { not: null } });
  if (kept.length) throw new Fail(409, "put_away", "One of those is already in the drawer, so it can't go back in this pile.", { label: "See the drawer", href: "/apps/images-videos/drawer" });
  // One pile at a time, so it leaves the other pile first.
  const elsewhere = rows.filter((r) => r.pile_id !== pile.id && !r.removed_at);
  for (const id of unique(elsewhere.map((r) => r.pile_id))) {
    await who.db.remove("media_pile_items", { pile_id: id, media_id: { in: elsewhere.filter((r) => r.pile_id === id).map((r) => r.media_id) } });
  }
  await who.db.update("media_pile_items", { pile_id: pile.id, media_id: { in: mediaIds } }, { removed_at: null });
  await nameFiles(who, pile, mediaIds);
  await recount(who, elsewhere.map((r) => r.pile_id));
}

/** Move photos between piles. One statement each, so a photo is never in no pile. */
async function move(who: Holder, from: string, to: string, mediaIds: string[]): Promise<void> {
  if (mediaIds.length) await who.db.update("media_pile_items", { pile_id: from, media_id: { in: mediaIds }, removed_at: null }, { pile_id: to });
}

async function mergeInto(who: Holder, pile: PileRow, targetId: string): Promise<void> {
  mustBeOpen(pile);
  const target = await ownPile(who, targetId);
  mustBeOpen(target);
  if (target.id === pile.id) throw bad("Those are the same pile.");
  const live = await every(who.db, "media_pile_items", { pile_id: pile.id, removed_at: null });
  const known = await among(who.db, "media_pile_items", "media_id", live.map((i) => i.media_id), { pile_id: target.id });
  const turnedAway = new Set(known.map((i) => i.media_id));
  const going = live.map((i) => i.media_id).filter((m) => !turnedAway.has(m));
  await move(who, pile.id, target.id, going);
  // "Not him" stays true after two piles become one.
  const out = await every(who.db, "media_pile_items", { pile_id: pile.id, removed_at: { not: null } });
  await who.db.insertNew("media_pile_items", out.map((i) => ({ pile_id: target.id, media_id: i.media_id, confidence: i.confidence, removed_at: i.removed_at })));
  if (pile.kind === "person" && isNamed(pile) && wordOf(pile.label) !== wordOf(target.label)) await dropPerson(who, going, pile.label, pile.identity_id);
  await nameFiles(who, target, going);
  if (!turnedAway.size) await who.db.update("media_piles", { id: pile.id }, { state: "dismissed" });
}

async function splitOff(who: Holder, pile: PileRow, mediaIds: string[]): Promise<void> {
  mustBeOpen(pile);
  const [files, live] = await Promise.all([among(who.db, "media_files", "id", mediaIds), every(who.db, "media_pile_items", { pile_id: pile.id, removed_at: null })]);
  if (files.length !== mediaIds.length) throw notFound("one of those photos");
  const want = new Set(mediaIds), going = live.map((i) => i.media_id).filter((m) => want.has(m));
  // Sent twice: they already moved.
  if (!going.length) return;
  if (going.length === live.length) throw bad("Leave at least one photo in this pile.");
  const labels = new Set((await who.db.list("media_piles", { state: "open" })).map((p) => wordOf(p.label)));
  const base = pile.kind !== "person" ? pile.label : isNamed(pile) ? "Person" : pile.label.replace(/\s*#?\d+$/, "");
  let n = 1;
  while (labels.has(wordOf(`${base} ${n}`)) || (pile.kind !== "person" && n < 2)) n++;
  const [made] = await who.db.insert("media_piles", [{ kind: pile.kind, label: `${base} ${n}` }]);
  await move(who, pile.id, made.id, going);
  if (pile.kind === "person" && isNamed(pile)) await dropPerson(who, going, pile.label, pile.identity_id);
  await recount(who, [made.id]);
}

async function rename(who: Holder, pile: PileRow, label: string, identityId: string | null): Promise<PileRow> {
  const kind: PileKind = identityId ? "person" : pile.kind;
  const items = (await every(who.db, "media_pile_items", { pile_id: pile.id, removed_at: null })).map((i) => i.media_id);
  // The new name goes on before the pile says so: a retry sees the old label and does it all again.
  const next = { ...pile, kind, label, identity_id: identityId };
  if (pile.kind === "person" && isNamed(pile) && (wordOf(pile.label) !== wordOf(label) || (pile.identity_id && identityId && pile.identity_id !== identityId))) await dropPerson(who, items, pile.label, pile.identity_id);
  await nameFiles(who, next, items);
  await who.db.update("media_piles", { id: pile.id }, { kind, label, identity_id: identityId });
  return next;
}

export async function changePile(who: Holder, id: string, body: Record<string, unknown>): Promise<PileDetail> {
  let pile = await ownPile(who, id), did = false, show = id;
  const list = (k: string) => { did = true; const v = asIds(body[k]); if (!v.length) throw bad("Pick at least one photo."); return v; };
  // Read everything before changing anything.
  const back = "restore" in body ? list("restore") : null, out = "remove" in body ? list("remove") : null, off = "split" in body ? list("split") : null;
  const target = "mergeInto" in body ? asId(body.mergeInto, "that pile") : null;
  if ("label" in body || "identityId" in body) {
    did = true;
    const identityId = "identityId" in body ? (body.identityId === null ? null : text(body.identityId, 100, "a person")) : null;
    pile = await rename(who, pile, "label" in body ? text(body.label, 80, "a name") : pile.label, identityId);
  }
  if (!did && !target) throw bad("There was nothing to change.");
  if (back) await putBack(who, pile, back);
  if (out) await takeOut(who, pile, out);
  if (off) await splitOff(who, pile, off);
  if (target) { await mergeInto(who, pile, target); show = target; }
  await recount(who, [id, show]);
  return pileDetail(who, show);
}
