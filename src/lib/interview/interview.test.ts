import { describe, expect, it } from "vitest";
import {
  coverage,
  emptyRecordNames,
  factsFor,
  markAsked,
  markSettled,
  nextTopic,
  openTopics,
  progress,
  progressLine,
  type RecordNames,
} from "./coverage";
import { TOPIC_BY_ID, TOPICS, isTopic } from "./topics";
import { addTurn, coerceInterview, MAX_TURNS, ownerTurns, promptTurns, PROMPT_TURNS } from "./store";
import { emptyInterview, isNotApplicable, isSkip, isStop, type InterviewState } from "./types";
import { offlineSay } from "./prompt";

const NOW = "2026-12-09T12:00:00.000Z";

function names(over: Partial<RecordNames> = {}): RecordNames {
  return { ...emptyRecordNames(), ...over };
}

function state(over: Partial<InterviewState> = {}): InterviewState {
  return { ...emptyInterview(), ...over };
}

// ---------------------------------------------------------------------------
// The topic table
// ---------------------------------------------------------------------------

describe("topics", () => {
  it("asks for a name before anything else", () => {
    expect(TOPICS[0].id).toBe("name");
  });

  it("leaves how-to-work-with-me until last, when they are warmed up", () => {
    expect(TOPICS[TOPICS.length - 1].id).toBe("preferences");
  });

  it("gives every area a reason it can say out loud", () => {
    for (const t of TOPICS) {
      expect(t.why.length, t.id).toBeGreaterThan(10);
      expect(t.questions.length, t.id).toBeGreaterThan(0);
      expect(t.probes.length, t.id).toBeGreaterThan(0);
    }
  });

  it("covers every area the owner listed", () => {
    for (const id of ["name", "work", "business", "family", "vehicle", "website", "address", "goals", "preferences", "accounts", "contact", "dates", "interests"]) {
      expect(isTopic(id), id).toBe(true);
    }
  });

  it("refuses an id that is not a topic", () => {
    expect(isTopic("passwords")).toBe(false);
    expect(isTopic("__proto__")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Coverage — the thing that stops it asking twice
// ---------------------------------------------------------------------------

describe("coverage", () => {
  it("counts an area as covered off a single matching field label", () => {
    const n = names({ fieldLabels: ["Plate", "Mileage"] });
    expect(factsFor(TOPIC_BY_ID.vehicle, n)).toBeGreaterThan(0);
  });

  it("matches a label case-insensitively and as a substring", () => {
    const n = names({ fieldLabels: ["PREFERRED NAME"] });
    expect(factsFor(TOPIC_BY_ID.name, n)).toBeGreaterThan(0);
  });

  it("treats a business on the board as the answer to businesses", () => {
    const n = names({ profileNames: [{ displayName: "Honey Suite Studios", kind: "business" }] });
    expect(coverage(state(), n).find((p) => p.id === "business")?.state).toBe("answered");
  });

  it("treats a person on the board as the answer to family", () => {
    const n = names({ profileNames: [{ displayName: "My son", kind: "person" }] });
    expect(coverage(state(), n).find((p) => p.id === "family")?.state).toBe("answered");
  });

  it("does not ask about an area the record already fills", () => {
    const n = names({ fieldLabels: ["Email", "Phone"] });
    expect(openTopics(state(), n).map((t) => t.id)).not.toContain("contact");
  });

  it("keeps a waved-off area waved off even when an unrelated field matches", () => {
    // "I don't drive" settles vehicles. An insurance field appearing later for
    // a HOUSE must not drag the question back.
    const s = markSettled(state(), "vehicle", "na", NOW);
    const n = names({ fieldLabels: ["Insurance"] });
    expect(coverage(s, n).find((p) => p.id === "vehicle")?.state).toBe("na");
    expect(openTopics(s, n).map((t) => t.id)).not.toContain("vehicle");
  });

  it("keeps a skipped area out of the queue", () => {
    const s = markSettled(state(), "interests", "skipped", NOW);
    expect(openTopics(s, names()).map((t) => t.id)).not.toContain("interests");
  });
});

// ---------------------------------------------------------------------------
// What to ask next
// ---------------------------------------------------------------------------

describe("nextTopic", () => {
  it("opens on the name", () => {
    expect(nextTopic(state(), names())?.id).toBe("name");
  });

  it("moves past an area it already asked about rather than stalling", () => {
    const s = markAsked(state(), "name", NOW);
    expect(nextTopic(s, names())?.id).not.toBe("name");
  });

  it("comes back to an asked area once everything fresh is used up", () => {
    let s = state();
    for (const t of TOPICS) s = markAsked(s, t.id, NOW);
    // All asked, none answered: it should still offer something rather than null.
    expect(nextTopic(s, names())).not.toBeNull();
  });

  it("returns null when every area is settled", () => {
    let s = state();
    for (const t of TOPICS) s = markSettled(s, t.id, "skipped", NOW);
    expect(nextTopic(s, names())).toBeNull();
  });

  it("skips straight to what is missing when the record is half full", () => {
    const n = names({
      fieldLabels: ["First name", "Email", "Street", "Job title"],
      profileNames: [{ displayName: "Honey Suite Studios", kind: "business" }],
    });
    const open = openTopics(state(), n).map((t) => t.id);
    expect(open).not.toContain("name");
    expect(open).not.toContain("contact");
    expect(open).not.toContain("address");
    expect(open).not.toContain("work");
    expect(open).not.toContain("business");
    expect(open).toContain("vehicle");
  });
});

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

describe("progress", () => {
  it("is zero on a blank record", () => {
    expect(progress(state(), names())).toBe(0);
  });

  it("counts a waved-off area as settled, not as missing", () => {
    const s = markSettled(state(), "vehicle", "na", NOW);
    expect(progress(s, names())).toBeGreaterThan(0);
  });

  it("reaches one when everything is settled", () => {
    let s = state();
    for (const t of TOPICS) s = markSettled(s, t.id, "answered", NOW);
    expect(progress(s, names())).toBe(1);
  });

  it("says how many areas are covered in words", () => {
    expect(progressLine(state(), names())).toBe(`0 of ${TOPICS.length} areas covered`);
  });

  it("does not demote an answered area by asking about it again", () => {
    const n = names({ fieldLabels: ["Plate"] });
    const s = markAsked(state(), "vehicle", NOW);
    expect(coverage(s, n).find((p) => p.id === "vehicle")?.state).toBe("answered");
  });
});

// ---------------------------------------------------------------------------
// Reading the owner's intent
// ---------------------------------------------------------------------------

describe("intent", () => {
  it("reads a refusal", () => {
    for (const t of ["skip", "pass", "next", "no thanks", "not now", "rather not", "n/a", "nope", "later"]) {
      expect(isSkip(t), t).toBe(true);
    }
  });

  it("does not read an answer as a refusal", () => {
    // These start with words a loose regex would grab.
    for (const t of ["Nathan", "Noah is my son", "Passaic, New Jersey", "Nahla", "Later Gator LLC"]) {
      expect(isSkip(t), t).toBe(false);
    }
  });

  it("reads 'does not apply to me'", () => {
    for (const t of ["I don't drive", "no car", "I don't have kids", "doesn't apply", "no business"]) {
      expect(isNotApplicable(t), t).toBe(true);
    }
  });

  it("reads a request to stop", () => {
    for (const t of ["stop", "that's enough", "done", "enough", "no more"]) {
      expect(isStop(t), t).toBe(true);
    }
  });

  it("does not read a fact as a request to stop", () => {
    expect(isStop("Doneld is my brother")).toBe(false);
    expect(isStop("I'm a stop-motion animator")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The transcript
// ---------------------------------------------------------------------------

describe("store", () => {
  it("never grows past the cap, because it rides in the synced blob", () => {
    let s = state();
    for (let i = 0; i < MAX_TURNS + 25; i += 1) {
      s = addTurn(s, { role: i % 2 ? "owner" : "jarvis", text: `turn ${i}`, at: NOW });
    }
    expect(s.turns.length).toBe(MAX_TURNS);
    expect(s.turns[s.turns.length - 1].text).toBe(`turn ${MAX_TURNS + 24}`);
  });

  it("hands the model the recent thread, not the whole history", () => {
    let s = state();
    for (let i = 0; i < MAX_TURNS; i += 1) s = addTurn(s, { role: "owner", text: `t${i}`, at: NOW });
    expect(promptTurns(s).length).toBe(PROMPT_TURNS);
  });

  it("gives the fact detector the owner's words only, never its own questions", () => {
    const s = addTurn(
      addTurn(state(), { role: "jarvis", text: "Do you drive a van?", at: NOW }),
      { role: "owner", text: "No, a sedan", at: NOW },
    );
    expect(ownerTurns(s)).toEqual(["No, a sedan"]);
  });

  it("keeps a turn but drops a topic that is not a real topic", () => {
    const s = coerceInterview({
      version: 1,
      turns: [{ role: "owner", text: "hi", at: NOW, topic: "__proto__" }],
      topics: {},
    });
    expect(s.turns).toHaveLength(1);
    expect(s.turns[0].topic).toBeUndefined();
  });

  it("drops a progress row for an area that is not a topic", () => {
    const s = coerceInterview({
      version: 1,
      topics: {
        vehicle: { id: "vehicle", state: "na", facts: 0 },
        passwords: { id: "passwords", state: "answered", facts: 9 },
        __proto__: { id: "__proto__", state: "answered", facts: 9 },
      },
    });
    expect(Object.keys(s.topics)).toEqual(["vehicle"]);
    // The prototype was not touched on the way through.
    expect(({} as Record<string, unknown>).state).toBeUndefined();
  });

  it("drops a progress row whose state is not a real state", () => {
    const s = coerceInterview({ version: 1, topics: { vehicle: { id: "vehicle", state: "done", facts: 1 } } });
    expect(s.topics.vehicle).toBeUndefined();
  });

  it("drops an empty turn rather than sending a blank message to the model", () => {
    const s = coerceInterview({ version: 1, turns: [{ role: "owner", text: "   ", at: NOW }, { role: "owner", text: "ok", at: NOW }] });
    expect(s.turns).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// The keyless path — the interview has to work with no AI key at all
// ---------------------------------------------------------------------------

describe("offline", () => {
  it("asks the table's own question with no model reachable", () => {
    const out = offlineSay({ open: [TOPIC_BY_ID.name], known: { people: [], profilePaths: [], folders: [] }, firstRun: true });
    expect(out.topic).toBe("name");
    expect(out.say).toContain("name");
  });

  it("says who it is and that nothing is saved yet, on a first run", () => {
    const out = offlineSay({ open: [TOPIC_BY_ID.name], known: { people: [], profilePaths: [], folders: [] }, firstRun: true });
    expect(out.say).toMatch(/Jarvis/);
    expect(out.say).toMatch(/nothing is saved/i);
  });

  it("does not repeat the introduction once they are known", () => {
    const out = offlineSay({ open: [TOPIC_BY_ID.vehicle], known: { people: [], profilePaths: [], folders: [] }, firstRun: false });
    expect(out.say).not.toMatch(/I'm Jarvis/);
  });

  it("stops asking when there is nothing open", () => {
    const out = offlineSay({ open: [], known: { people: [], profilePaths: [], folders: [] }, firstRun: false });
    expect(out.topic).toBeUndefined();
  });
});

describe("offlineSay when nothing read the owner's answer", () => {
  const ctx = () => ({
    open: [TOPIC_BY_ID.vehicle],
    known: { people: [], profilePaths: [], folders: [] },
    firstRun: false,
  });

  it("says it did not read it, and asks nothing", () => {
    const out = offlineSay(ctx(), { unread: true });
    expect(out.say).toContain("did not reach me");
    // The whole point: no scripted question pretending to be a reply.
    expect(out.topic).toBeUndefined();
    expect(out.chips).toBeUndefined();
    expect(out.say).not.toContain("?");
  });

  it("promises the answer is kept, because the thread is re-read next turn", () => {
    expect(offlineSay(ctx(), { unread: true }).say).toMatch(/nothing is lost/i);
  });

  it("still asks the next question when there is nothing unread", () => {
    const out = offlineSay(ctx());
    expect(out.topic).toBe(TOPIC_BY_ID.vehicle.id);
    expect(out.say).toContain("?");
  });

  it("asks normally when unread is explicitly false", () => {
    expect(offlineSay(ctx(), { unread: false }).topic).toBe(TOPIC_BY_ID.vehicle.id);
  });
});
