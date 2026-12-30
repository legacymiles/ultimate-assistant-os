import "server-only";

// Saved face signatures: sealed with IDENTITY_ENC_KEY, per account, at most 12
// per person. Only the account's holder reaches this (the route checks).

import { FACE_MODEL, MAX_PER_PERSON, cleanSignature, pickDiverse } from "@/lib/identity/signatures";
import { accountOf, type Who } from "./access";
import { Fail, bad, isId } from "./http";
import { repo } from "./repo";
import { canSeal, open, seal } from "./seal";
import type { SignatureRow } from "../types";

export interface SavedPerson {
  identityId: string;
  model: string;
  signatures: number[][];
}

const table = (who: Who) => repo(who.id, { as: "server" });
const SOURCES: SignatureRow["source"][] = ["profile_ref", "named_pile", "confirmed"];

function identityOf(v: unknown): string {
  if (typeof v !== "string" || !/^[\w:.-]{1,80}$/.test(v)) throw bad("That person didn't come through right.");
  return v;
}

function opened(who: Who, row: SignatureRow): number[] | null {
  try {
    return cleanSignature(JSON.parse(open("face-signature", who.id, row.signature_sealed)));
  } catch {
    return null; // sealed under an older key: it matches nobody, and "forget" still deletes it
  }
}

export async function listSignatures(who: Who): Promise<{ people: SavedPerson[] }> {
  // Grouping off means nothing is handed out, even if something was saved before.
  if (!(await accountOf(who)).face_grouping_at || !canSeal("face-signature")) return { people: [] };
  const by = new Map<string, SavedPerson>();
  for (const row of await table(who).list("media_face_signatures", {}, { order: "created_at" })) {
    const sig = opened(who, row);
    if (!sig) continue;
    const key = `${row.identity_id}|${row.model}`;
    const p = by.get(key) ?? { identityId: row.identity_id, model: row.model, signatures: [] };
    p.signatures.push(sig);
    by.set(key, p);
  }
  return { people: [...by.values()] };
}

export async function saveSignatures(who: Who, body: Record<string, unknown>): Promise<{ saved: number }> {
  if (body.consent !== true) throw bad("Say yes to remembering this face first.");
  if (typeof body.minor !== "boolean") throw bad("Tell us whether this is a child.");
  const identityId = identityOf(body.identityId);
  const model = body.model;
  if (model !== FACE_MODEL) throw bad("That face came from an old version of the app. Reload and try again.");
  const source = SOURCES.includes(body.source as SignatureRow["source"]) ? (body.source as SignatureRow["source"]) : "named_pile";
  const items = Array.isArray(body.items) && body.items.length >= 1 && body.items.length <= 48 ? body.items : null;
  if (!items) throw bad("No faces came through.");
  const fresh = items.map((it) => {
    const o = (it ?? {}) as { mediaId?: unknown; signature?: unknown };
    const signature = cleanSignature(o.signature);
    if (!signature) throw bad("A face didn't come through right.");
    return { mediaId: isId(o.mediaId) ? o.mediaId.toLowerCase() : null, signature };
  });

  const account = await accountOf(who);
  const button = { label: "Open settings", href: "/apps/images-videos/settings" };
  if (!account.face_grouping_at) throw new Fail(409, "faces_off", "Face grouping is switched off, so no face was saved.", button);
  if (body.minor && !account.minors_attested_at) throw new Fail(409, "guardian", "Only a parent or guardian can save a child's face. Confirm that first.", button);
  if (!canSeal("face-signature")) throw new Fail(503, "no_seal", "The key that locks faces away isn't set up yet, so this face stays on this device only.", button);

  const db = table(who);
  const old = await db.list("media_face_signatures", { identity_id: identityId, model }, { order: "created_at", desc: true });
  const have = old.map((row) => ({ row, signature: opened(who, row) })).filter((x): x is { row: SignatureRow; signature: number[] } => !!x.signature);
  // A repeat of the same request adds nothing.
  const novel = fresh.filter((f) => !have.some((h) => h.signature.join() === f.signature.join()));
  const all = [
    ...novel.map((f) => ({ signature: f.signature, mediaId: f.mediaId, id: null as string | null })),
    ...have.map((h) => ({ signature: h.signature, mediaId: null, id: h.row.id as string | null })),
  ];
  const keep = pickDiverse(all, MAX_PER_PERSON);
  const keptIds = new Set(keep.map((k) => k.id).filter(Boolean));
  const drop = old.filter((r) => !keptIds.has(r.id)).map((r) => r.id);
  if (drop.length) await db.remove("media_face_signatures", { id: { in: drop } });

  const add = keep.filter((k) => k.id === null);
  const wanted = add.map((a) => a.mediaId).filter((x): x is string => !!x);
  const mine = new Set(wanted.length ? (await who.db.list("media_files", { id: { in: wanted } })).map((f) => f.id) : []);
  await db.insert("media_face_signatures", add.map((a) => ({
    identity_id: identityId,
    model,
    source,
    media_id: a.mediaId && mine.has(a.mediaId) ? a.mediaId : null,
    signature_sealed: seal("face-signature", who.id, JSON.stringify(a.signature)),
  })));
  return { saved: keep.length };
}

/** "Forget this face". Works whatever the settings say. */
export async function forgetSignatures(who: Who, identity: unknown): Promise<{ removed: number }> {
  return { removed: await table(who).remove("media_face_signatures", { identity_id: identityOf(identity) }) };
}
