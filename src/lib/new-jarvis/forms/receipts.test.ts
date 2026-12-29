import { describe, expect, it } from "vitest";
import { keptToday, onSameDay, receiptLine, receiptsOf } from "./receipts";
import type { IntakeFact, IntakeStore } from "./intake";

// Invented people, shaped like a real board. Never the owner's own details.
function fact(over: Partial<IntakeFact> = {}): IntakeFact {
  return {
    id: "f1",
    profileName: "My Profile",
    kind: "person",
    section: "Details",
    k: "Date of birth",
    v: "March 14, 1990",
    why: "you told Jarvis in the Forms chat",
    at: "2026-12-28T19:41:00.000Z",
    state: "kept",
    ...over,
  };
}

function store(...facts: IntakeFact[]): IntakeStore {
  return { version: 1, facts };
}

describe("receiptLine — what actually happened, in one line", () => {
  it("an entry says the value and nothing else", () => {
    expect(receiptLine(fact())).toBe("Date of birth — March 14, 1990");
  });

  it("a kept removal says what came off, and off what", () => {
    expect(receiptLine(fact({ op: "remove", k: "Street address", profileName: "Harbor Prints" }))).toBe(
      "Street address taken off Harbor Prints",
    );
  });

  it("a refused removal says it is still there, so a no is never mistaken for a yes", () => {
    expect(
      receiptLine(fact({ op: "remove", state: "dropped", k: "Street address", profileName: "Harbor Prints" })),
    ).toBe("Street address left on Harbor Prints");
  });

  it("a rename says both names, so the change is readable after it happened", () => {
    expect(receiptLine(fact({ op: "rename", was: "My Son", v: "Leonard" }))).toBe("My Son is now Leonard");
  });

  it("a refused rename says the old name survived", () => {
    expect(receiptLine(fact({ op: "rename", state: "dropped", was: "My Son", v: "Leonard" }))).toBe(
      "My Son kept its name",
    );
  });

  it("a rename with no before-name still reads", () => {
    expect(receiptLine(fact({ op: "rename", v: "Leonard" }))).toBe("Renamed to Leonard");
  });
});

describe("receiptsOf — the record in the thread", () => {
  it("leaves pending cards out: they are still a question, not a receipt", () => {
    expect(receiptsOf(store(fact({ state: "pending" })))).toEqual([]);
  });

  it("keeps a refusal, said plainly as not saved", () => {
    const [r] = receiptsOf(store(fact({ state: "dropped" })));
    expect(r.state).toBe("dropped");
    expect(r.when.startsWith("not saved")).toBe(true);
  });

  it("reads oldest first, like the conversation it sits in", () => {
    const rs = receiptsOf(
      store(
        fact({ id: "b", k: "Email", at: "2026-12-28T19:33:00.000Z" }),
        fact({ id: "a", k: "Full name", at: "2026-12-28T19:29:00.000Z" }),
      ),
    );
    expect(rs.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("the limit keeps the RECENT ones, not the first of the day", () => {
    const many = Array.from({ length: 9 }, (_, i) =>
      fact({ id: `f${i}`, k: `Row ${i}`, at: `2026-12-28T19:${String(10 + i).padStart(2, "0")}:00.000Z` }),
    );
    const rs = receiptsOf(store(...many), 3);
    expect(rs.map((r) => r.id)).toEqual(["f6", "f7", "f8"]);
  });

  it("a limit of zero asks for nothing and gets nothing", () => {
    expect(receiptsOf(store(fact()), 0)).toEqual([]);
  });

  it("carries the profile through, so the receipt can open it", () => {
    const [r] = receiptsOf(store(fact({ profileId: "p-1", profileName: "Harbor Prints" })));
    expect(r.profileId).toBe("p-1");
    expect(r.profileName).toBe("Harbor Prints");
  });

  it("a broken timestamp loses the clock, never the line", () => {
    const [r] = receiptsOf(store(fact({ at: "not a date" })));
    expect(r.when).toBe("kept");
    expect(r.line).toBe("Date of birth — March 14, 1990");
  });
});

describe("keptToday — the header count", () => {
  const now = new Date("2026-12-28T21:00:00.000Z");

  it("counts what was kept today", () => {
    expect(keptToday(store(fact(), fact({ id: "f2", k: "Email" })), now)).toBe(2);
  });

  it("does not count a refusal as an achievement", () => {
    expect(keptToday(store(fact(), fact({ id: "f2", state: "dropped" })), now)).toBe(1);
  });

  it("does not count a card still waiting", () => {
    expect(keptToday(store(fact({ state: "pending" })), now)).toBe(0);
  });

  it("does not count yesterday", () => {
    expect(keptToday(store(fact({ at: "2026-12-27T19:41:00.000Z" })), now)).toBe(0);
  });

  it("survives a broken timestamp instead of throwing", () => {
    expect(keptToday(store(fact({ at: "" })), now)).toBe(0);
  });
});

describe("onSameDay", () => {
  // Built in LOCAL time on purpose: "today" is the day the owner is having,
  // not the day in UTC. A test written in Z passes or fails by timezone.
  const localNoon = new Date(2026, 11, 28, 12, 0, 0);

  it("is true within the same calendar day", () => {
    expect(onSameDay(new Date(2026, 11, 28, 1, 0, 0).toISOString(), localNoon)).toBe(true);
  });

  it("is true late on the same day", () => {
    expect(onSameDay(new Date(2026, 11, 28, 23, 30, 0).toISOString(), localNoon)).toBe(true);
  });

  it("is false for the night before", () => {
    expect(onSameDay(new Date(2026, 11, 27, 23, 30, 0).toISOString(), localNoon)).toBe(false);
  });

  it("is false for nonsense rather than throwing", () => {
    expect(onSameDay("tuesday", new Date())).toBe(false);
  });
});
