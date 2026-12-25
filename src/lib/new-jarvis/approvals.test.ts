import { describe, expect, it } from "vitest";
import {
  approvalAnswers,
  approvalHeading,
  approvalTone,
  chimeToneFor,
  memoryFromProposal,
  pendingApprovals,
  stackBehind,
  withoutProposal,
} from "./approvals";
import { newBlock, type Block, type Gate } from "./types";
import type { JarvisStore, MemoryProposal } from "@/lib/jarvis/types";
import type { IntakeFact } from "./forms/intake";

function card(over: Partial<IntakeFact> = {}): IntakeFact {
  return {
    id: "f1",
    profileId: "shop",
    profileName: "Northside Prints",
    kind: "business",
    section: "Details",
    k: "EIN",
    v: "88-1234567",
    why: "You told Jarvis in the Forms chat.",
    at: "2026-12-24T10:00:00.000Z",
    state: "pending",
    ...over,
  };
}

function block(command: string, gate: Partial<Gate> | null = null): Block {
  const b = newBlock({ command, mode: "do" });
  return gate
    ? { ...b, gate: { stepId: "s1", summary: "Delete the folder", why: "To finish the job", risk: "act", kind: "files", ...gate } }
    : b;
}

function proposal(id: string, at: string, title = "He drinks tea"): MemoryProposal {
  return { id, title, content: `${title}, always`, source: "chat", origin: "from this chat", conversationId: "c1", createdAt: at };
}

describe("pendingApprovals", () => {
  it("is empty when nothing is waiting", () => {
    expect(pendingApprovals([block("hello")], [])).toEqual([]);
  });

  it("finds a gate wherever its turn has scrolled to", () => {
    // The bug this replaces: the gate card lived inside the block, so a gate
    // on an older turn could not be seen at all.
    const blocks = [block("newest"), block("older", {}), block("oldest")];
    const got = pendingApprovals(blocks, []);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ kind: "gate", blockId: blocks[1].id, title: "Delete the folder", context: "older" });
  });

  it("puts gates before memories — a gate has a run stopped behind it", () => {
    const got = pendingApprovals([block("do it", {})], [proposal("p1", "2026-12-15T10:00:00.000Z")]);
    expect(got.map((a) => a.kind)).toEqual(["gate", "memory"]);
  });

  it("asks about the newest proposal first", () => {
    const got = pendingApprovals(
      [],
      [proposal("old", "2026-12-14T10:00:00.000Z", "Old"), proposal("new", "2026-12-15T10:00:00.000Z", "New")],
    );
    expect(got.map((a) => a.title)).toEqual(["New", "Old"]);
  });

  it("answers the newest turn's gate first when two are open", () => {
    const older = block("older", { stepId: "a", summary: "First" });
    const newer = block("newer", { stepId: "b", summary: "Second" });
    // The shell keeps blocks newest-first.
    expect(pendingApprovals([newer, older], []).map((a) => a.title)).toEqual(["Second", "First"]);
  });

  it("gives every waiting thing its own stable id", () => {
    const blocks = [block("one", { stepId: "x" })];
    const first = pendingApprovals(blocks, [proposal("p1", "2026-12-15T10:00:00.000Z")]);
    const again = pendingApprovals(blocks, [proposal("p1", "2026-12-15T10:00:00.000Z")]);
    expect(first.map((a) => a.id)).toEqual(again.map((a) => a.id));
    expect(new Set(first.map((a) => a.id)).size).toBe(2);
  });

  it("carries the kind an 'always allow' would be filed under, and leaves it empty when there is none", () => {
    expect(pendingApprovals([block("a", { kind: "files" })], [])[0]).toMatchObject({ gateKind: "files" });
    expect(pendingApprovals([block("a", { kind: "" })], [])[0]).toMatchObject({ gateKind: "" });
  });
});

describe("how loudly it asks", () => {
  it("never dresses a grave act up as an ordinary question", () => {
    const grave = pendingApprovals([block("wipe it", { risk: "grave" })], [])[0];
    expect(approvalTone(grave)).toBe("grave");
    expect(approvalHeading(grave)).toBe("This one cannot be undone");
  });

  it("treats a read and a memory as the calm case", () => {
    expect(approvalTone(pendingApprovals([block("look", { risk: "read" })], [])[0])).toBe("ask");
    expect(approvalTone(pendingApprovals([], [proposal("p1", "2026-12-15T10:00:00.000Z")])[0])).toBe("ask");
    expect(approvalHeading(pendingApprovals([], [proposal("p1", "2026-12-15T10:00:00.000Z")])[0])).toBe("Remember this?");
  });
});

describe("answering a memory proposal", () => {
  const store = (proposals: MemoryProposal[]) => ({ proposals } as unknown as JarvisStore);

  it("keeps the proposal's own words, source and time", () => {
    const p = proposal("p1", "2026-12-15T10:00:00.000Z");
    expect(memoryFromProposal(p)).toEqual({
      source: "chat",
      title: "He drinks tea",
      content: "He drinks tea, always",
      origin: "from this chat",
      capturedAt: "2026-12-15T10:00:00.000Z",
    });
  });

  it("takes it out of the queue whichever way it was answered", () => {
    const s = store([proposal("p1", "2026-12-15T10:00:00.000Z"), proposal("p2", "2026-12-15T11:00:00.000Z")]);
    expect(withoutProposal(s, "p1").proposals.map((p) => p.id)).toEqual(["p2"]);
  });

  it("leaves the store alone when the id is not there", () => {
    const s = store([proposal("p1", "2026-12-15T10:00:00.000Z")]);
    expect(withoutProposal(s, "nope")).toBe(s);
  });
});

describe("the deck behind the top card", () => {
  const four = () =>
    pendingApprovals(
      [block("a", { stepId: "1", summary: "First" }), block("b", { stepId: "2", summary: "Second" })],
      [proposal("p2", "2026-12-15T11:00:00.000Z", "Newer"), proposal("p1", "2026-12-15T10:00:00.000Z", "Older")],
    );

  it("peeks at the two behind the one being asked, never the one on top", () => {
    const all = four();
    const peeks = stackBehind(all);
    expect(peeks.map((a) => a.title)).toEqual(["Second", "Newer"]);
    expect(peeks).not.toContain(all[0]);
  });

  it("shows nothing behind when only one thing is waiting", () => {
    expect(stackBehind(pendingApprovals([block("a", {})], []))).toEqual([]);
  });

  it("never grows past the deck it is given", () => {
    expect(stackBehind(four(), 10)).toHaveLength(3);
    expect(stackBehind(four(), 0)).toEqual([]);
    expect(stackBehind(four(), -1)).toEqual([]);
  });
});

describe("chimeToneFor", () => {
  it("sounds a memory, an ordinary ask and an undoable act differently", () => {
    expect(chimeToneFor(pendingApprovals([], [proposal("p1", "2026-12-15T10:00:00.000Z")])[0])).toBe("memory");
    expect(chimeToneFor(pendingApprovals([block("a", { risk: "act" })], [])[0])).toBe("ask");
    expect(chimeToneFor(pendingApprovals([block("a", { risk: "grave" })], [])[0])).toBe("grave");
  });
});


// ---------------------------------------------------------------------------
// The Forms cards, in the ONE popup.
//
// Owner, 2026-12-24: *"the accept or deny for entries and deletions should be
// only 1 and it should be a popup in the chat. i had to go search to find it
// before."* These hold the queue to that: both kinds arrive here, they are
// worded as themselves, and a card that has been answered leaves.
// ---------------------------------------------------------------------------
describe("profile cards in the one queue", () => {
  it("asks about a detail the chat was told, naming the profile", () => {
    const [a] = pendingApprovals([], [], [card()]);
    expect(a.kind).toBe("profile");
    expect(approvalHeading(a)).toBe("Add this to Northside Prints?");
    expect(a.title).toBe("EIN — 88-1234567");
    expect(approvalAnswers(a)).toEqual({ yes: "Keep it", no: "Not that" });
    expect(approvalTone(a)).toBe("ask");
  });

  it("asks about a deletion in the same place, worded as a deletion", () => {
    const [a] = pendingApprovals([], [], [card({ op: "remove", itemId: "i5" })]);
    expect(approvalHeading(a)).toBe("Take this off Northside Prints?");
    expect(approvalAnswers(a)).toEqual({ yes: "Yes, take it off", no: "No, keep it" });
    // Not grave — Profiles keeps the undo — but not a plain yes either.
    expect(approvalTone(a)).toBe("careful");
    expect(a.why).toContain("Forms stop filling from it");
  });

  it("never shows the value of a row the owner keeps back", () => {
    const [a] = pendingApprovals([], [], [card({ op: "remove", itemId: "i3", k: "Social Security number", v: "" })]);
    expect(a.title).toBe("Social Security number");
    expect(a.why).toContain("kept back");
  });

  it("says when a card was re-aimed, instead of leaving it a mystery", () => {
    const [a] = pendingApprovals([], [], [card({ movedFrom: "my shop" })]);
    expect(a.context).toContain("Moved here from my shop");
  });

  it("leaves the queue once it is answered", () => {
    expect(pendingApprovals([], [], [card({ state: "kept" }), card({ id: "f2", state: "dropped" })])).toEqual([]);
  });

  it("comes after a stopped run and before a memory, and never changes a gate", () => {
    const list = pendingApprovals(
      [block("a", { risk: "act" })],
      [proposal("p1", "2026-12-24T10:00:00.000Z")],
      [card()],
    );
    expect(list.map((a) => a.kind)).toEqual(["gate", "profile", "memory"]);
    expect(approvalAnswers(list[0])).toEqual({ yes: "Do it", no: "No" });
    expect(approvalAnswers(list[2])).toEqual({ yes: "Save it", no: "Not that" });
  });

  it("is unchanged for every chat that has no Forms cards", () => {
    expect(pendingApprovals([block("a", { risk: "act" })], [])).toHaveLength(1);
  });
});
