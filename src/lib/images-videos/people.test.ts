import { describe, expect, it, vi } from "vitest";
import { applyChanges } from "@/lib/profiles/changes";
import { emptyProfiles } from "@/lib/profiles/seed";
import { ApiFailure } from "./client";
import { createPeople, type PeopleDeps } from "./people";
import { runSort } from "./sort/engine";
import { memoryKv, sortStore } from "./sort/store";
import { face, fakeAnalyzer, found, photo } from "./sort/testkit";

async function setup(opts: { noKey?: boolean; who?: Parameters<typeof found>[1] } = {}) {
  const store = sortStore(memoryKv());
  let data = emptyProfiles();
  let saved: { identityId: string; model: string; signatures: number[][] }[] = [];
  const server = {
    list: vi.fn(async () => saved),
    save: vi.fn(async (body: unknown) => {
      if (opts.noKey) throw new ApiFailure("No key yet.", "no_seal", 503, { label: "x" });
      const b = body as { identityId: string; model: string; items: { signature: number[] }[] };
      saved.push({ identityId: b.identityId, model: b.model, signatures: b.items.map((i) => i.signature) });
    }),
    forget: vi.fn(async (id: string) => { saved = saved.filter((s) => s.identityId !== id); }),
    attestMinors: vi.fn(async () => {}),
    patchPile: vi.fn(async () => {}),
  };
  const deps: PeopleDeps = { store, server, profiles: { read: async () => data, write: (d) => { data = d; } }, log: () => {} };
  const api = createPeople(deps);
  const files = [0, 1, 2].map((i) => photo(`${i}.jpg`));
  const { analyzer } = fakeAnalyzer(Object.fromEntries(files.map((f, i) => [f.name, () => ({ faces: [found(face(0, i), opts.who)] })])));
  for await (const u of runSort(files, () => {}, { faceGrouping: true }, { store, analyzer })) void u;
  const pile = (await api.current()).piles.find((p) => p.kind === "person")!;
  return { api, store, server, pile, data: () => data, saved: () => saved, profiles: (d: typeof data) => { data = d; } };
}
const req = { minor: false, remember: true, name: "Brandy" };

describe("naming a face", () => {
  it("creates the Profiles person, records consent and saves signatures", async () => {
    const t = await setup();
    const out = await t.api.nameFace({ ...req, pileId: t.pile.id });
    expect(out).toMatchObject({ status: "named", name: "Brandy", saved: "everywhere" });
    const id = t.saved()[0].identityId;
    expect(t.data().nodes[id].faceConsent).toMatchObject({ granted: true, by: "owner" });
    expect(t.saved()[0].signatures).toHaveLength(3);
    expect(t.server.patchPile).toHaveBeenCalledWith(t.pile.id, { label: "Brandy", identityId: id });
    expect((await t.api.people())[0]).toMatchObject({ name: "Brandy", remembered: "everywhere" });
    // The next intake says Brandy.
    const next = fakeAnalyzer({ "new.jpg": () => ({ faces: [found(face(0, 7))] }) });
    let labels: string[] = [];
    for await (const u of runSort([photo("new.jpg")], () => {}, { faceGrouping: true, known: await t.api.knownPeople() }, { store: t.store, analyzer: next.analyzer })) labels = u.piles.map((p) => p.label);
    expect(labels).toEqual(["Brandy"]);
  });
  it("asks which Brandy before using an existing one", async () => {
    const t = await setup();
    t.profiles(applyChanges(t.data(), [{ op: "add_node", ref: "new:b", parent: "root", name: "Brandy", kind: "person" }]).data);
    expect(await t.api.nameFace({ ...req, pileId: t.pile.id })).toMatchObject({ status: "which" });
    expect(t.server.save).not.toHaveBeenCalled();
  });
  it("keeps only the name without 'remember'", async () => {
    const t = await setup();
    expect(await t.api.nameFace({ ...req, remember: false, pileId: t.pile.id })).toMatchObject({ saved: "no" });
    expect(t.server.save).not.toHaveBeenCalled();
    expect((await t.store.faces()).every((f) => f.signature === null)).toBe(true);
    expect(Object.values(t.data().nodes).some((n) => n.faceConsent?.granted)).toBe(false);
    expect((await t.api.current()).piles[0].label).toBe("Brandy");
  });
  it("saves a child only with the guardian's yes", async () => {
    const t = await setup();
    expect(await t.api.nameFace({ ...req, minor: true, pileId: t.pile.id })).toEqual({ status: "needs_guardian" });
    expect(await t.api.nameFace({ ...req, minor: true, guardianConfirmed: false, pileId: t.pile.id })).toMatchObject({ saved: "no" });
    expect(t.server.save).not.toHaveBeenCalled();
    const u = await setup();
    await u.api.nameFace({ ...req, minor: true, guardianConfirmed: true, pileId: u.pile.id });
    expect(u.server.attestMinors).toHaveBeenCalled();
    expect(u.server.save).toHaveBeenCalled();
  });
  it("keeps signatures on the device when the server has no key", async () => {
    const t = await setup({ noKey: true });
    expect(await t.api.nameFace({ ...req, pileId: t.pile.id })).toMatchObject({ saved: "this_device", note: "No key yet." });
    expect((await t.api.knownPeople())[0].signatures).toHaveLength(3);
  });
  it("moves signatures when a wrong name is put right", async () => {
    const t = await setup();
    await t.api.nameFace({ ...req, pileId: t.pile.id });
    const wrong = t.saved()[0].identityId;
    const pile = (await t.api.current()).piles.find((p) => p.identityId === wrong)!;
    await t.api.nameFace({ ...req, name: "Nova", pileId: pile.id });
    expect(t.saved().map((s) => s.identityId)).not.toContain(wrong);
    expect(t.saved()[0].signatures).toHaveLength(3);
  });
  it("forgets everywhere, and drops anything whose consent was switched off", async () => {
    const t = await setup();
    await t.api.nameFace({ ...req, pileId: t.pile.id });
    const id = t.saved()[0].identityId;
    await t.api.forget(id);
    expect(t.saved()).toEqual([]);
    expect(await t.store.faces()).toEqual([]);
    expect(t.data().nodes[id].faceConsent?.granted).toBe(false);

    const u = await setup();
    await u.api.nameFace({ ...req, pileId: u.pile.id });
    const other = u.saved()[0].identityId;
    u.profiles(applyChanges(u.data(), [{ op: "patch_node", node: other, patch: { faceConsent: { granted: false, at: "x", by: "owner" } } }]).data);
    expect(await u.api.knownPeople()).toEqual([]);
    expect(u.saved()).toEqual([]);
  });
});

describe("questions", () => {
  async function halfAlike() {
    const t = await setup();
    await t.api.nameFace({ ...req, pileId: t.pile.id });
    // Likeness to the saved three: about 0.42, the band where we ask.
    const half = face(0, 9, Math.sqrt(1 - 0.5 ** 2));
    const a = fakeAnalyzer({ "q.jpg": () => ({ faces: [found(half)] }) });
    for await (const u of runSort([photo("q.jpg")], () => {}, { faceGrouping: true }, { store: t.store, analyzer: a.analyzer })) void u;
    const [q] = await t.api.questions();
    expect(q).toMatchObject({ kind: "is_person", name: "Brandy" });
    return { ...t, q };
  }
  it("remembers 'no, not Brandy'", async () => {
    const t = await halfAlike();
    await t.api.answer(t.q.id, "no");
    expect(await t.api.questions()).toEqual([]);
  });
  it("does not ask again for 30 days after 'I don't know'", async () => {
    const t = await halfAlike();
    await t.api.answer(t.q.id, "unsure");
    expect(await t.api.questions()).toEqual([]);
    const until = (await t.store.state()).snoozed[t.q.id];
    expect(until - Date.now()).toBeGreaterThan(29 * 864e5);
  });
  it("adds a signature on yes", async () => {
    const t = await halfAlike();
    await t.api.answer(t.q.id, "yes");
    expect(t.server.save).toHaveBeenCalledTimes(2);
    expect((await t.api.current()).piles.find((p) => p.label === "Brandy")!.items).toHaveLength(4);
  });
  it("splits a pile into two people for good", async () => {
    const t = await setup();
    const out = await t.api.splitPile(t.pile.id, [t.pile.items[0].mediaId]);
    expect(out.piles.find((p) => p.kind === "person")!.items).toHaveLength(2);
  });
});
