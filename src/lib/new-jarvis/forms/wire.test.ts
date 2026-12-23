import { describe, expect, it } from "vitest";
import { confirmRequest, forPrompt, splitAsk } from "./match";
import { recognize } from "./recognize";
import { stepFor } from "./fill";
import { refForOption } from "./recognize";
import { offerList } from "./resolve";
import { emptyRecord, type LifeRecord } from "@/lib/jarvis/record/types";
import type { FormControl } from "./types";

// ---------------------------------------------------------------------------
// What is allowed to leave the owner's machine.
//
// One request goes out in this whole feature: the batch of boxes the local
// passes could not place, sent to JEV to choose from a list of field names.
// Two functions decide what is in it — `forPrompt` for the page's side and
// `offerList` for ours — and between them they are the reason a form filler
// that reads the owner's entire personal record does not post any of it.
//
// They had no test. Everything else here was covered and these two were not,
// which is the wrong way round: a mistake in either is silent, is a privacy
// leak rather than a wrong answer, and would be found by nobody.
// ---------------------------------------------------------------------------

const RECORD: LifeRecord = {
  ...emptyRecord(),
  fields: {
    legal_last: { value: "Carter", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    ssn: { value: "123-45-6789", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    email: { value: "osh@example.com", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
  },
  groups: {
    jobs: [{ id: "j1", values: { employer: "Honey Suite Studios" }, updatedAt: "2026-11-01T00:00:00.000Z", source: "you" }],
  },
};

describe("the page's side of the request", () => {
  // A form the owner has already half-filled, which is the ordinary case: they
  // typed their address, then asked Jarvis to do the rest.
  const snap = recognize({
    url: "https://x.example.com/f",
    title: "A form",
    fields: [
      { ref: "r1", key: "q1", label: "Prior address", kind: "text", value: "12 Maple Row, Columbus" },
      { ref: "r2", key: "q2", label: "Who referred you?", kind: "select", options: Array.from({ length: 40 }, (_, i) => `Option ${i}`) },
      { ref: "r3", key: "q3", label: "Account PIN", kind: "text", value: "4821" },
    ],
  });

  it("sends the question and never the answer already in the box", () => {
    const sent = snap.controls.map(forPrompt);
    const blob = JSON.stringify(sent);
    expect(blob).not.toContain("12 Maple Row");
    expect(blob).not.toContain("4821");
    // Not even masked or truncated: the field is simply not there.
    for (const c of sent) {
      expect(Object.keys(c)).not.toContain("preview");
      expect(Object.keys(c)).not.toContain("filled");
      expect(Object.keys(c)).not.toContain("secret");
      expect(Object.keys(c)).not.toContain("value");
    }
  });

  it("keeps a long option list from becoming the payload", () => {
    const sent = snap.controls.map(forPrompt).find((c) => c.key === "q2");
    expect(sent?.options).toHaveLength(12);
  });

  it("drops nothing the matcher needs to do its job", () => {
    const sent = snap.controls.map(forPrompt);
    expect(sent.map((c) => c.label)).toEqual(["Prior address", "Who referred you?", "Account PIN"]);
    expect(sent.map((c) => c.ref)).toEqual(["r1", "r2", "r3"]);
  });

  it("is the only shape that can be sent, whatever the control carried", () => {
    // A hostile or buggy reader that puts a value on a control cannot smuggle
    // it through, because forPrompt names what it copies rather than deleting
    // what it does not want.
    const sneaky = { ...snap.controls[0], secretValue: "123-45-6789", preview: "••6789" } as unknown as FormControl;
    expect(JSON.stringify(forPrompt(sneaky))).not.toContain("6789");
  });
});

describe("our side of the request", () => {
  it("offers names and labels, and not one value", () => {
    const offer = offerList(RECORD);
    const blob = JSON.stringify(offer);
    expect(blob).not.toContain("Carter");
    expect(blob).not.toContain("osh@example.com");
    expect(blob).not.toContain("Honey Suite Studios");
    expect(blob).not.toContain("123-45-6789");
  });

  it("leaves a sensitive field off the list entirely, not merely valueless", () => {
    const offer = offerList(RECORD);
    const keys = offer.map((o) => o.key);
    expect(keys).toContain("legal_last");
    expect(keys).toContain("email");
    // JEV is never told the owner has an SSN on file, because being asked to
    // consider it is the first step to it being asked for.
    expect(keys).not.toContain("ssn");
  });

  it("offers a group field under the key the matcher will produce", () => {
    const keys = offerList(RECORD).map((o) => o.key);
    expect(keys).toContain("jobs.employer");
  });
});

// The free yes/no pass is a SECOND request leaving the machine, so it is held
// to the same rule as the first: it names a saved detail, never its value.
describe("the free pass's request", () => {
  const control: FormControl = {
    ref: "r1",
    key: "employerName",
    label: "Employer name",
    section: "Previous employer",
    kind: "text",
    filled: false,
    preview: "••Studios",
    secret: false,
  };

  it("names one saved detail by its label, and carries no value of theirs", () => {
    const { confirm } = splitAsk([control], new Set(offerList(RECORD).map((o) => o.key)));
    expect(confirm).toHaveLength(1);
    const blob = JSON.stringify(confirmRequest(confirm, "Apply"));
    expect(blob).toContain("Employer");
    expect(blob).not.toContain("Honey Suite Studios");
    expect(blob).not.toContain("Carter");
    // Not even the masked preview, which still says how long a value is.
    expect(blob).not.toContain("Studios");
  });

  it("cannot shortlist a sensitive field, because it is not on the offer list", () => {
    const ssnBox: FormControl = { ...control, ref: "r2", key: "ssn", label: "Social security number", section: "" };
    const { confirm } = splitAsk([ssnBox], new Set(offerList(RECORD).map((o) => o.key)));
    expect(confirm).toEqual([]);
  });
});

// ---------------------------------------------------------------------------

describe("a radio group it cannot place", () => {
  const control: FormControl = {
    ref: "r_yes",
    key: "workAuth",
    label: "Are you authorized to work in the U.S.?",
    kind: "radio",
    filled: false,
    preview: "",
    secret: false,
    options: ["Yes", "No"],
    refsByOption: { Yes: "r_yes", No: "r_no" },
  };

  const row = (value: string, decision?: "approved" | "edited") => ({
    ref: "r_yes",
    controlKey: "workAuth",
    question: control.label,
    kind: "radio" as const,
    status: "confirmed" as const,
    value,
    origin: { kind: "user" as const, label: "typed in the panel", at: "2026-12-09T00:00:00.000Z" },
    confidence: 1,
    why: "",
    ...(decision ? { decision } : {}),
  });

  it("clicks the member that matches", () => {
    expect(stepFor(row("No"), control)).toMatchObject({ kind: "option", ref: "r_no", shape: "radio" });
  });

  it("clicks nothing when the answer is not one of the choices", () => {
    // The reachable path: the owner approves or edits a row whose saved answer
    // is not on this page's list. The fallback used to be control.ref, which
    // is the FIRST member — so "Authorized" would have ticked "Yes".
    expect(stepFor(row("Authorized", "approved"), control)).toBeNull();
    expect(stepFor(row("Permanent resident", "edited"), control)).toBeNull();
    expect(refForOption(control, "Authorized")).toBe("");
  });
});
