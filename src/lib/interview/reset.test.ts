import { describe, expect, it } from "vitest";
import { clearGuesses, hasOwnFacts, isGuess, planReset, resetSummary } from "./reset";
import { emptyStore } from "@/lib/profile/model";
import type { Field, Node, ProfileStore } from "@/lib/profile/types";
import type { ProfileNode, ProfilesData } from "@/lib/profiles/types";

const field = (label: string, value: string, source: Field["source"], confirmed: boolean): Field => ({
  id: `f-${label}`,
  label,
  kind: "text",
  value,
  source,
  confirmed,
  updatedAt: "2026-12-09",
});

const node = (id: string, name: string, fields: Field[]): Node => ({
  id,
  parentId: null,
  name,
  pack: "",
  icon: "Folder",
  fields,
  notes: "",
  createdAt: "2026-12-09",
  updatedAt: "2026-12-09",
});

const tree = (nodes: Node[]): ProfileStore => ({ ...emptyStore(), nodes });

const boardNode = (id: string, name: string, example?: boolean): ProfileNode => ({
  id,
  name,
  kind: "person",
  label: "Person",
  sub: "an example",
  children: [],
  links: [],
  sections: [],
  media: [],
  ...(example ? { example: true } : {}),
});

const board = (nodes: ProfileNode[]): ProfilesData => ({
  version: 1,
  nodes: Object.fromEntries(nodes.map((n) => [n.id, n])),
  memory: [],
  log: [],
  examples: true,
  settings: { mask: true, brain: "auto" },
});

describe("isGuess — the predicate everything else rests on", () => {
  it("is a guess when the AI drafted it and nobody agreed", () => {
    expect(isGuess({ source: "ai", confirmed: false })).toBe(true);
  });

  it("is NOT a guess once the owner confirmed it, however it started", () => {
    // This is the one that matters. An AI draft the owner ticked is now their
    // own answer, and clearing it would delete a fact they explicitly agreed
    // to — the opposite of what "remove the mock data" asked for.
    expect(isGuess({ source: "ai", confirmed: true })).toBe(false);
  });

  it("is never a guess when the owner typed it", () => {
    expect(isGuess({ source: "you", confirmed: false })).toBe(false);
    expect(isGuess({ source: "you", confirmed: true })).toBe(false);
  });

  it("is never a guess when it was read off a document", () => {
    expect(isGuess({ source: "import", confirmed: false })).toBe(false);
  });
});

describe("planReset — nothing disappears unseen", () => {
  const t = tree([
    node("n1", "Vehicles", [
      field("Vehicle", "2019 Ford Transit", "ai", false),
      field("Plate", "ABC 1234", "you", true),
    ]),
    node("n2", "Work", [field("Employer", "Invented Corp", "ai", false)]),
  ]);
  const b = board([boardNode("root", "Profiles"), boardNode("x1", "Lily", true), boardNode("x2", "My real son")]);

  it("names every value it would remove, with where it lives", () => {
    const plan = planReset(t, b);
    expect(plan.fields.map((f) => f.value).sort()).toEqual(["2019 Ford Transit", "Invented Corp"]);
    expect(plan.fields[0].where).toContain("Vehicles");
  });

  it("counts what survives, so the button can say so honestly", () => {
    expect(planReset(t, b).keeping).toBe(1);
  });

  it("lists seeded example profiles and leaves the owner's own alone", () => {
    const plan = planReset(t, b);
    expect(plan.profiles.map((p) => p.where)).toEqual(["Lily"]);
  });

  it("never lists the home folder as something to delete", () => {
    const plan = planReset(t, board([{ ...boardNode("root", "Profiles"), example: true }]));
    expect(plan.profiles).toEqual([]);
  });

  it("ignores an empty field rather than reporting a deletion of nothing", () => {
    const plan = planReset(tree([node("n1", "Vehicles", [field("Vehicle", "  ", "ai", false)])]), board([]));
    expect(plan.fields).toEqual([]);
  });
});

describe("clearGuesses", () => {
  const t = tree([
    node("n1", "Vehicles", [
      field("Vehicle", "2019 Ford Transit", "ai", false),
      field("Plate", "ABC 1234", "you", true),
    ]),
  ]);

  it("removes the guess and keeps what the owner confirmed", () => {
    const out = clearGuesses(t);
    expect(out.nodes[0].fields.map((f) => f.label)).toEqual(["Plate"]);
  });

  it("keeps the folder, because an empty folder is the prompt that fills it", () => {
    const out = clearGuesses(tree([node("n1", "Vehicles", [field("Vehicle", "made up", "ai", false)])]));
    expect(out.nodes).toHaveLength(1);
    expect(out.nodes[0].name).toBe("Vehicles");
  });

  it("empties the confirm queue, which pointed at fields that are now gone", () => {
    const withQueue: ProfileStore = { ...t, queue: [{ id: "q", kind: "unconfirmed", nodeId: "n1", fieldId: "f-Vehicle", label: "Vehicle", value: "x", path: "Vehicles" } as never] };
    expect(clearGuesses(withQueue).queue).toEqual([]);
  });

  it("drops the undo marks, so nothing offers to restore what this just removed", () => {
    const withWrites: ProfileStore = { ...t, writes: [{ id: "w", at: "2026-12-09", where: "Vehicles · Vehicle", nodeId: "n1", fieldId: "f-Vehicle", before: "" }] };
    expect(clearGuesses(withWrites).writes).toEqual([]);
  });

  it("does not touch a store that holds nothing but the owner's own answers", () => {
    const own = tree([node("n1", "Vehicles", [field("Plate", "ABC 1234", "you", true)])]);
    expect(clearGuesses(own).nodes).toEqual(own.nodes);
  });
});

describe("how it describes itself", () => {
  it("counts both kinds and what survives", () => {
    const t = tree([node("n1", "Work", [field("Employer", "Invented Corp", "ai", false), field("Title", "CEO", "you", true)])]);
    const b = board([boardNode("x1", "Lily", true)]);
    expect(resetSummary(planReset(t, b))).toBe("Clears 1 unconfirmed answer and 1 example profile, and keeps the 1 answer you confirmed.");
  });

  // "keeps the 0 you confirmed" is what the real card printed. Nobody reads
  // that as a sentence, so the zero case gets its own words.
  it("does not say it keeps zero when nothing is confirmed yet", () => {
    const t = tree([node("n1", "Me", [field("Name", "Guess", "ai", false)])]);
    const line = resetSummary(planReset(t, board([])));
    expect(line).toBe("Clears 1 unconfirmed answer. Nothing you confirmed yourself is touched.");
    expect(line).not.toContain("the 0");
  });

  it("says plainly when there is nothing to clear", () => {
    const t = tree([node("n1", "Work", [field("Title", "CEO", "you", true)])]);
    expect(resetSummary(planReset(t, board([])))).toContain("Nothing to clear");
  });

  it("knows whether the owner has anything of their own yet", () => {
    expect(hasOwnFacts(tree([node("n1", "W", [field("A", "x", "ai", false)])]))).toBe(false);
    expect(hasOwnFacts(tree([node("n1", "W", [field("A", "x", "you", true)])]))).toBe(true);
  });
});
