"use client";

// ---------------------------------------------------------------------------
// Who is who. People live in Profiles (src/lib/identity) and nowhere else; this
// file only links piles of faces to them.
//
// The rules (decision 6 of the plan):
//   - nothing is measured unless face grouping is on;
//   - unnamed signatures stay in this browser, 30 days at most;
//   - a signature is saved only when the person is named AND remembered;
//   - a child's only after "I am their parent or guardian";
//   - "forget" deletes here, on the server, and switches consent off.
// ---------------------------------------------------------------------------

import { applyChanges } from "@/lib/profiles/changes";
import { emptyProfiles } from "@/lib/profiles/seed";
import type { ProfilesData } from "@/lib/profiles/types";
import { buildIdentities, matchName, ROOT_ID, type IdentityCard } from "@/lib/identity/registry";
import { consentedIds, FACE_MODEL, likeness, mayKeep, pickDiverse, type KnownPerson } from "@/lib/identity/signatures";
import { loadLocal, reconcile, saveLocal, saveSynced } from "@/lib/sync/appState";
import { reportCaught } from "@/lib/site-errors/client";
import { api, ApiFailure } from "./client";
import { buildPiles, type Built } from "./sort/piles";
import { idbKv, sortStore, type SortStore } from "./sort/store";
import type { FaceRecord, SortState } from "./sort/types";
import type { NewPile } from "./types";

const PROFILES_KEY = "profiles:v1";

export interface PersonSummary {
  identityId: string;
  name: string;
  /** Recognition is allowed for them in Profiles. */
  consent: boolean;
  /** Where their face is kept, if anywhere. */
  remembered: "everywhere" | "this_device" | "no";
}

export interface NameRequest {
  pileId: string;
  name: string;
  minor: boolean;
  remember: boolean;
  /** Required (true or false) when remembering a child. */
  guardianConfirmed?: boolean;
  /** The answer to "the Brandy you already have?": that person's id, or "new". */
  identityId?: string | "new";
}

export type NameResult =
  | { status: "which"; name: string; candidates: { identityId: string; name: string; about: string }[] }
  | { status: "needs_guardian" }
  | { status: "named"; identityId: string; name: string; saved: "everywhere" | "this_device" | "no"; note: string | null; piles: NewPile[] };

export interface PeopleDeps {
  store: SortStore;
  profiles: { read(): Promise<ProfilesData>; write(d: ProfilesData): void };
  server: {
    list(): Promise<{ identityId: string; model: string; signatures: number[][] }[]>;
    save(body: unknown): Promise<void>;
    forget(identityId: string): Promise<void>;
    attestMinors(): Promise<void>;
    patchPile(pileId: string, body: unknown): Promise<void>;
  };
  log(err: unknown, where: string): void;
  now?: () => number;
}

export function createPeople(deps: PeopleDeps) {
  const { store, server } = deps;
  const now = deps.now ?? Date.now;

  /** Saved people whose consent still stands. Anything saved without it is deleted on sight. */
  async function knownPeople(): Promise<KnownPerson[]> {
    const data = await deps.profiles.read();
    const allowed = consentedIds(data);
    const names = new Map(buildIdentities(data).map((c) => [c.id, c.name]));
    const by = new Map<string, number[][]>();
    let listed = true;
    const saved = await server.list().catch((err) => {
      listed = false;
      deps.log(err, "images-videos/people/list");
      return [];
    });
    for (const p of saved) {
      if (p.model !== FACE_MODEL) continue;
      if (allowed.has(p.identityId)) by.set(p.identityId, p.signatures);
      else if (listed) await server.forget(p.identityId).catch((err) => deps.log(err, "images-videos/people/revoke"));
    }
    for (const p of await store.localKnown()) {
      if (!allowed.has(p.identityId)) await store.delLocalKnown(p.identityId);
      else by.set(p.identityId, [...(by.get(p.identityId) ?? []), ...p.signatures]);
    }
    return [...by].map(([identityId, signatures]) => ({ identityId, name: names.get(identityId)!, signatures }));
  }

  async function people(): Promise<PersonSummary[]> {
    const data = await deps.profiles.read();
    const known = new Set((await knownPeople()).map((k) => k.identityId));
    const local = new Set((await store.localKnown()).map((k) => k.identityId));
    return buildIdentities(data).map((c) => ({
      identityId: c.id,
      name: c.name,
      consent: c.consent,
      remembered: !known.has(c.id) ? "no" : local.has(c.id) ? "this_device" : "everywhere",
    }));
  }

  /** The piles and open questions as this device has them now. */
  async function current(known?: KnownPerson[]): Promise<Built & { state: SortState }> {
    const state = await store.state();
    const built = buildPiles(await store.files(), await store.faces(), known ?? (await knownPeople()), state, now());
    await store.putState(state);
    return { ...built, state };
  }

  async function facesOfPile(pileId: string): Promise<FaceRecord[]> {
    const { state } = await current();
    return (await store.faces()).filter((f) => state.pileOf[f.id] === pileId);
  }

  /** Save signatures for a consenting person: on the server, or here if it has no key. */
  async function keep(identityId: string, name: string, faces: FaceRecord[], minor: boolean, source: "named_pile" | "confirmed"): Promise<{ saved: "everywhere" | "this_device"; note: string | null }> {
    const items = pickDiverse(
      faces.filter((f) => f.signature && f.founds).map((f) => ({ mediaId: f.mediaId, signature: f.signature! })),
    );
    if (!items.length) return { saved: "this_device", note: "These faces are too small or blurry to remember." };
    try {
      await server.save({ identityId, model: FACE_MODEL, source, items, consent: true, minor });
      return { saved: "everywhere", note: null };
    } catch (err) {
      if (!(err instanceof ApiFailure) || err.code !== "no_seal") throw err;
      const old = (await store.localKnown()).find((k) => k.identityId === identityId)?.signatures ?? [];
      const merged = pickDiverse([...items, ...old.map((signature) => ({ signature }))]).map((i) => i.signature);
      await store.putLocalKnown({ identityId, name, signatures: merged });
      return { saved: "this_device", note: err.message };
    }
  }

  function findCandidates(name: string, cards: IdentityCard[]): IdentityCard[] {
    const one = matchName(name, cards, true);
    if (one.card) return [one.card];
    if (!one.ambiguous) return [];
    const want = name.toLowerCase().trim();
    return cards.filter((c) => c.name.toLowerCase().split(/\s+/).includes(want) || c.aliases.includes(want));
  }

  /** A wrong name put right: these faces stop counting for the person who had them. */
  async function takeBack(identityId: string, faces: FaceRecord[]): Promise<void> {
    const mine = faces.filter((f) => f.signature).map((f) => f.signature!);
    const without = (list: number[][]) => list.filter((s) => !mine.some((m) => likeness(s, m) > 0.999));
    const local = (await store.localKnown()).find((k) => k.identityId === identityId);
    if (local) {
      const left = without(local.signatures);
      if (left.length) await store.putLocalKnown({ ...local, signatures: left });
      else await store.delLocalKnown(identityId);
    }
    const saved = (await server.list()).filter((p) => p.identityId === identityId && p.model === FACE_MODEL).flatMap((p) => p.signatures);
    const left = without(saved);
    if (left.length === saved.length) return;
    await server.forget(identityId);
    if (left.length) await server.save({ identityId, model: FACE_MODEL, source: "confirmed", items: left.map((signature) => ({ mediaId: null, signature })), consent: true, minor: false });
  }

  async function nameFace(q: NameRequest): Promise<NameResult> {
    const name = q.name.trim();
    if (!name) throw new ApiFailure("Type their name first.", "bad_request", 400, { label: "Try again", action: "retry" });
    let data = await deps.profiles.read();
    const cards = buildIdentities(data);
    const found = findCandidates(name, cards);
    if (!q.identityId && found.length)
      return { status: "which", name, candidates: found.map((c) => ({ identityId: c.id, name: c.name, about: c.path })) };
    const verdict = mayKeep(q);
    if (verdict === "ask_guardian") return { status: "needs_guardian" };

    const faces = await facesOfPile(q.pileId);
    let card = q.identityId && q.identityId !== "new" ? cards.find((c) => c.id === q.identityId) : undefined;
    if (!card) {
      const made = applyChanges(data, [{ op: "add_node", ref: "new:iv", parent: ROOT_ID, name, kind: "person" }]);
      data = made.data;
      const id = data.nodes[ROOT_ID].children.at(-1)!;
      deps.profiles.write(data);
      card = buildIdentities(data).find((c) => c.id === id)!;
    }
    const identityId = card.id;
    for (const old of new Set(faces.map((f) => f.identityId)))
      if (old && old !== identityId) await takeBack(old, faces.filter((f) => f.identityId === old));

    let saved: "everywhere" | "this_device" | "no" = "no";
    let note: string | null = null;
    if (verdict === "keep") {
      deps.profiles.write(applyChanges(data, [{ op: "patch_node", node: identityId, patch: { faceConsent: { granted: true, at: new Date(now()).toISOString(), by: "owner" } } }]).data);
      if (q.minor) await server.attestMinors();
      ({ saved, note } = await keep(identityId, card.name, faces, q.minor, "named_pile"));
    } else if (q.minor && q.remember) note = "Only a parent or guardian can save a child's face, so just the name was kept.";

    // The name stays on these faces. Without "remember" their numbers are thrown away.
    await store.putFaces(faces.map((f) => ({ ...f, identityId, signature: verdict === "keep" ? f.signature : null })));
    const state = await store.state();
    state.names[identityId] = card.name;
    delete state.labels[q.pileId];
    await store.putState(state);
    await server.patchPile(q.pileId, { label: card.name, identityId }).catch((err) => {
      deps.log(err, "images-videos/people/pile");
      note = [note, "The pile will pick up the name when you're back online."].filter(Boolean).join(" ");
    });
    const after = await current();
    return { status: "named", identityId, name: card.name, saved, note, piles: after.piles };
  }

  async function questions() {
    return (await current()).questions;
  }

  async function answer(questionId: string, reply: "yes" | "no" | "unsure"): Promise<Built> {
    const { questions: open, state } = await current();
    const q = open.find((x) => x.id === questionId);
    if (!q) return current();
    if (reply === "unsure") state.snoozed[q.id] = now() + 30 * 24 * 60 * 60 * 1000;
    else if (q.kind === "same_group") {
      (reply === "yes" ? state.together : state.apart).push([q.faceIds[0], q.otherFaceIds[0]]);
      // "Not the same" has to hold for every pair, not just the first faces.
      if (reply === "no") for (const a of q.faceIds) for (const b of q.otherFaceIds) state.apart.push([a, b]);
    } else if (reply === "no") {
      for (const faceId of q.faceIds) state.rejected.push({ identityId: q.identityId!, faceId });
    }
    await store.putState(state);
    if (reply === "yes" && q.kind === "is_person") {
      const faces = (await store.faces()).filter((f) => q.faceIds.includes(f.id));
      const data = await deps.profiles.read();
      const card = buildIdentities(data).find((c) => c.id === q.identityId);
      if (card?.consent) {
        await store.putFaces(faces.map((f) => ({ ...f, identityId: card.id })));
        // A child's saved face already needed the guardian's yes; the server checks it again.
        await keep(card.id, card.name, faces, false, "confirmed");
      }
    }
    return current();
  }

  /** "These are two people": the chosen photos leave the group for good. */
  async function splitPile(pileId: string, mediaIds: string[]): Promise<Built> {
    const faces = await facesOfPile(pileId);
    const out = faces.filter((f) => mediaIds.includes(f.mediaId));
    const stay = faces.filter((f) => !mediaIds.includes(f.mediaId));
    const state = await store.state();
    for (const a of out) {
      for (const b of stay) state.apart.push([a.id, b.id]);
      for (const b of out) if (a.id < b.id) state.together.push([a.id, b.id]);
      delete state.pileOf[a.id];
    }
    await store.putState(state);
    await store.putFaces(out.map((f) => ({ ...f, identityId: null })));
    return current();
  }

  async function forget(identityId: string): Promise<void> {
    // The server first: if it cannot be reached, say so and change nothing.
    await server.forget(identityId);
    await store.delLocalKnown(identityId);
    for (const f of await store.faces()) if (f.identityId === identityId) await store.delFace(f.id);
    const data = await deps.profiles.read();
    if (data.nodes[identityId])
      deps.profiles.write(applyChanges(data, [{ op: "patch_node", node: identityId, patch: { faceConsent: { granted: false, at: new Date(now()).toISOString(), by: "owner" } } }]).data);
  }

  return { knownPeople, people, current, nameFace, questions, answer, splitPile, forget };
}

/**
 * Profiles as this account has them. An account with no Profiles yet (a client,
 * the sample preview) gets an empty one, built by the same functions. A blank
 * one is never pushed over the account's copy.
 */
function browserProfiles(): PeopleDeps["profiles"] {
  let born = false;
  return {
    async read() {
      await reconcile(PROFILES_KEY).catch((err) => reportCaught(err, "images-videos/people/profiles"));
      const d = loadLocal<ProfilesData | null>(PROFILES_KEY, null);
      born = !d?.nodes?.[ROOT_ID];
      return born ? emptyProfiles() : d!;
    },
    write(d) {
      if (born) saveLocal(PROFILES_KEY, d);
      else saveSynced(PROFILES_KEY, d);
      born = false;
      window.dispatchEvent(new Event("profiles:external-change"));
    },
  };
}

let shared: ReturnType<typeof createPeople> | null = null;
function browser() {
  return (shared ??= createPeople({
    store: sortStore(idbKv()),
    profiles: browserProfiles(),
    server: {
      list: async () => (await api.get<{ people: { identityId: string; model: string; signatures: number[][] }[] }>("faces")).people,
      save: async (body) => void (await api.post("faces", body)),
      forget: async (id) => void (await api.del(`faces?identity=${encodeURIComponent(id)}`)),
      attestMinors: async () => void (await api.patch("me", { minorsAttested: true })),
      patchPile: async (id, body) => void (await api.patch(`piles/${id}`, body)),
    },
    log: reportCaught,
  }));
}

export const people = () => browser().people();
export const knownPeople = () => browser().knownPeople();
export const nameFace = (q: NameRequest) => browser().nameFace(q);
export const questions = () => browser().questions();
export const answer = (questionId: string, reply: "yes" | "no" | "unsure") => browser().answer(questionId, reply);
export const splitPile = (pileId: string, mediaIds: string[]) => browser().splitPile(pileId, mediaIds);
export const forget = (identityId: string) => browser().forget(identityId);
