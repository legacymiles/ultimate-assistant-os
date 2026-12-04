import { describe, expect, it } from "vitest";
import { applyChanges } from "@/lib/profiles/changes";
import { emptyProfiles, ROOT } from "@/lib/profiles/seed";
import type { Media, ProfilesData } from "@/lib/profiles/types";
import { buildIdentities, enrolledRefs } from "./registry";
import { candidates, confirmChanges, confirmSummary, isCandidate, pending, pendingCount, screenChanges, suggested, unread, SCREEN_BATCH } from "./enroll";

const PIC = "data:image/jpeg;base64,AAAA";
const photo = (id: string, extra: Partial<Media> = {}): Media => ({ id, kind: "photo", src: PIC, caption: id, ...extra });

/** Leo, four photos dropped in his profile the ordinary way: nothing flagged. */
function world(): ProfilesData {
  const r = applyChanges(emptyProfiles(), [
    { op: "add_node", ref: "s", parent: ROOT, name: "Leo", kind: "person", label: "Son" },
    { op: "add_node", ref: "x", parent: ROOT, name: "Northside Prints", kind: "thing" },
  ]);
  const d = r.data;
  d.nodes[r.created.s] = {
    ...d.nodes[r.created.s],
    media: [photo("p1"), photo("p2"), photo("p3"), photo("logo"), photo("vid", { kind: "video" }), photo("lib", { fromRecall: true })],
  };
  d.nodes[r.created.x] = { ...d.nodes[r.created.x], media: [photo("t1")] };
  return d;
}
const leoId = (d: ProfilesData) => Object.values(d.nodes).find((n) => n.name === "Leo")!.id;

describe("auto-enrolment candidates", () => {
  it("offers the photos a profile already holds — the backlog catches itself up", () => {
    const d = world();
    const q = pending(d);
    expect(q).toHaveLength(1);
    expect(q[0].name).toBe("Leo");
    // The video and the library read-back are not face material; the four photos are.
    expect(q[0].media.map((m) => m.id)).toEqual(["p1", "p2", "p3", "logo"]);
    expect(pendingCount(d)).toBe(4);
  });

  it("never offers a thing's photos, only a person's", () => {
    expect(pending(world()).map((p) => p.name)).not.toContain("Northside Prints");
    expect(candidates(Object.values(world().nodes).find((n) => n.kind === "thing")!)).toEqual([]);
  });

  it("stops offering a photo once it is a reference or was turned down", () => {
    expect(isCandidate(photo("a", { ref: true }))).toBe(false);
    expect(isCandidate(photo("a", { faceAsk: { state: "declined", at: "now" } }))).toBe(false);
    expect(isCandidate(photo("a", { faceAsk: { state: "pending", read: "notface", at: "now" } }))).toBe(true);
  });

  it("reads each photo once: a screened photo is not screened again", () => {
    const d = world();
    const id = leoId(d);
    expect(unread(d.nodes[id]).map((m) => m.id)).toEqual(["p1", "p2", "p3", "logo"]);
    const after = applyChanges(d, screenChanges(id, [{ mediaId: "p1", read: "face", why: "clear, well lit" }])).data;
    expect(unread(after.nodes[id]).map((m) => m.id)).toEqual(["p2", "p3", "logo"]);
    expect(after.nodes[id].media.find((m) => m.id === "p1")!.faceAsk).toMatchObject({ state: "pending", read: "face", why: "clear, well lit" });
  });

  it("screens at most a batch at a time, so a big gallery is not one huge call", () => {
    const d = world();
    const id = leoId(d);
    d.nodes[id] = { ...d.nodes[id], media: Array.from({ length: 40 }, (_, i) => photo(`m${i}`)) };
    expect(unread(d.nodes[id])).toHaveLength(SCREEN_BATCH);
  });

  it("pre-ticks a clear face, and leaves a logo or a group shot for the owner to decide", () => {
    expect(suggested(photo("a", { faceAsk: { state: "pending", read: "face", at: "n" } }))).toBe(true);
    expect(suggested(photo("a", { faceAsk: { state: "pending", read: "notface", at: "n" } }))).toBe(false);
    expect(suggested(photo("a", { faceAsk: { state: "pending", read: "group", at: "n" } }))).toBe(false);
    // Unread, or a read that gave up: the owner is looking at the picture itself.
    expect(suggested(photo("a"))).toBe(true);
    expect(suggested(photo("a", { faceAsk: { state: "pending", read: "unknown", at: "n" } }))).toBe(true);
  });
});

describe("confirming", () => {
  it("turns a yes into a working reference AND switches recognition on", () => {
    const d = world();
    const id = leoId(d);
    expect(enrolledRefs(d.nodes[id])).toEqual([]);
    const next = applyChanges(d, confirmChanges(d.nodes[id], ["p1", "p2"], ["logo"])).data;
    // The photo is a reference, consent is on, so recognition actually has it.
    expect(enrolledRefs(next.nodes[id]).map((m) => m.id)).toEqual(["p1", "p2"]);
    expect(next.nodes[id].faceConsent).toMatchObject({ granted: true, by: "owner" });
    expect(buildIdentities(next).find((c) => c.name === "Leo")!.enrolled).toBe(true);
  });

  it("remembers a no, and never offers that photo again", () => {
    const d = world();
    const id = leoId(d);
    const next = applyChanges(d, confirmChanges(d.nodes[id], [], ["logo"])).data;
    expect(next.nodes[id].media.find((m) => m.id === "logo")!.faceAsk).toMatchObject({ state: "declined" });
    expect(candidates(next.nodes[id]).map((m) => m.id)).toEqual(["p1", "p2", "p3"]);
    // Nothing was accepted, so nothing switched their face recognition on.
    expect(next.nodes[id].faceConsent).toBeUndefined();
  });

  it("does not switch consent on by itself when the owner only declines", () => {
    const d = world();
    const changes = confirmChanges(d.nodes[leoId(d)], [], ["p1", "p2", "p3", "logo"]);
    expect(changes.some((c) => c.op === "patch_node")).toBe(false);
  });

  it("leaves consent alone when it is already granted", () => {
    const d = world();
    const id = leoId(d);
    d.nodes[id] = { ...d.nodes[id], faceConsent: { granted: true, at: "x", by: "owner" } };
    expect(confirmChanges(d.nodes[id], ["p1"], []).some((c) => c.op === "patch_node")).toBe(false);
  });

  it("ignores a photo that is not a candidate, and a decline that is also an accept", () => {
    const d = world();
    const id = leoId(d);
    d.nodes[id] = { ...d.nodes[id], media: [photo("p1", { ref: true }), photo("p2"), photo("lib", { fromRecall: true })] };
    const changes = confirmChanges(d.nodes[id], ["p1", "p2", "lib", "nope"], ["p2"]);
    expect(changes.filter((c) => c.op === "patch_media").map((c) => c.op === "patch_media" && c.media)).toEqual(["p2"]);
    expect(changes.find((c) => c.op === "patch_media" && c.media === "p2")).toMatchObject({ patch: { ref: true } });
  });

  it("clears the question once the photo is a reference", () => {
    const d = world();
    const id = leoId(d);
    const screened = applyChanges(d, screenChanges(id, [{ mediaId: "p1", read: "face", why: "clear" }])).data;
    const next = applyChanges(screened, confirmChanges(screened.nodes[id], ["p1"], [])).data;
    const m = next.nodes[id].media.find((x) => x.id === "p1")!;
    expect(m.ref).toBe(true);
    expect(m.faceAsk).toBeUndefined();
  });

  it("empties the queue for that person once every photo is answered", () => {
    const d = world();
    const id = leoId(d);
    const next = applyChanges(d, confirmChanges(d.nodes[id], ["p1", "p2", "p3"], ["logo"])).data;
    expect(pending(next)).toEqual([]);
  });

  it("says plainly what a yes will do, including the first-time switch-on", () => {
    const d = world();
    const q = pending(d)[0];
    expect(confirmSummary(q, ["p1", "p2"])).toContain("face recognition switches on");
    expect(confirmSummary(q, [])).toContain("stays as they are");
    expect(confirmSummary({ ...q, consent: true, refCount: 2 }, ["p1"])).toBe(
      "1 photo joins Leo's 2 existing references. Camera Autopilot uses the clearest six.",
    );
    expect(confirmSummary({ ...q, consent: true, refCount: 1 }, ["p1", "p2"])).toBe(
      "2 photos join Leo's 1 existing reference. Camera Autopilot uses the clearest six.",
    );
  });
});
