import { describe, expect, it } from "vitest";
import { emptyRecord, type LifeRecord } from "@/lib/jarvis/record/types";
import { recognize } from "./recognize";
import { matchLocally } from "./match";
import { filledKeys, resolve } from "./resolve";
import { byAttention, plan } from "./fill";
import type { Proposal } from "./types";

// ---------------------------------------------------------------------------
// A real capture, from a real browser, pasted in whole.
//
// Every other test in this folder hands the pipeline a payload that I wrote,
// which means they agree with my idea of what a page looks like. This one is
// the bridge's own output, read out of Chromium against a job application
// built from ordinary markup — fieldsets with legends, a radio pair, two
// employer blocks with identical labels, a step line in a paragraph, a
// typeless <input>. It is here because that round trip is where the two
// halves of this feature can disagree without any test noticing:
//
//  - a typeless <input> arrives as kind "input", not "text"
//  - a <legend> was being attributed to every control that came AFTER its
//    fieldset, so the spouse block's heading landed on the five boxes below it
//
// Both were found this way and neither was visible from either side alone.
// When the bridge's reader changes, re-record this by running the extractor
// against the fixture page and pasting the result back in.
// ---------------------------------------------------------------------------

const CAPTURED = {
  tabId: "tab-2",
  url: "https://jobs.example.com/apply/warehouse",
  title: "Warehouse Associate — Application",
  step: { label: "Step 2 of 4", index: 2, total: 4 },
  fields: [
    { ref: "fref_1", key: "applicantFirstName", label: "First name", kind: "input", autocomplete: "given-name", required: true, section: "About you" },
    { ref: "fref_2", key: "applicantLastName", label: "Last name", kind: "input", autocomplete: "family-name", required: true, section: "About you" },
    { ref: "fref_3", key: "email", label: "Email", kind: "email", autocomplete: "email", section: "About you" },
    { ref: "fref_4", key: "phone", label: "Cell phone", kind: "tel", section: "About you" },
    { ref: "fref_5", key: "dob", label: "Date of birth", kind: "date", section: "About you" },
    { ref: "fref_6", key: "summary", label: "Tell us about yourself", kind: "textarea", section: "About you", maxLength: 100 },
    { ref: "fref_7", key: "employerName", label: "Employer", kind: "input", section: "Most recent employer" },
    { ref: "fref_8", key: "employerTitle", label: "Job title", kind: "input", section: "Most recent employer" },
    { ref: "fref_9", key: "employerFrom", label: "Start date", kind: "date", section: "Most recent employer" },
    { ref: "fref_10", key: "prevEmployerName", label: "Employer", kind: "input", section: "Previous employer" },
    { ref: "fref_11", key: "prevReason", label: "Reason for leaving", kind: "input", section: "Previous employer" },
    { ref: "fref_12", key: "spouseLastName", label: "Last name", kind: "input", section: "Spouse information" },
    { ref: "fref_13", key: "eduLevel", label: "Highest level of education", kind: "select", options: ["— choose —", "High school", "Associate", "Bachelor's"] },
    { ref: "fref_14", key: "maritalStatus", label: "Marital status", kind: "select", options: ["— choose —", "Single", "Married"] },
    { ref: "fref_15", key: "workAuth", label: "Yes", kind: "radio", groupName: "workAuth", section: "Are you authorized to work in the U.S.?" },
    { ref: "fref_16", key: "workAuth", label: "No", kind: "radio", groupName: "workAuth", section: "Are you authorized to work in the U.S.?" },
    { ref: "fref_17", key: "password", label: "Choose a password", kind: "password", autocomplete: "new-password" },
    { ref: "fref_18", key: "ssn", label: "Social Security Number", kind: "input" },
    { ref: "fref_19", key: "terms", label: "I agree to the Terms of Service", kind: "checkbox", groupName: "terms" },
    { ref: "fref_20", key: "q17", label: "Have you ever been bonded?", kind: "input" },
  ],
};

const RECORD: LifeRecord = {
  ...emptyRecord(),
  fields: {
    legal_first: { value: "Osh", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    legal_last: { value: "Carter", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    email: { value: "osh@example.com", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    phone_mobile: { value: "6145551234", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    dob: { value: "1990-04-17", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    ssn: { value: "123-45-6789", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    marital_status: { value: "Married", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    work_authorization: { value: "Yes", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
  },
  groups: {
    jobs: [
      { id: "j1", values: { employer: "Honey Suite Studios", title: "Owner", start: "2024-01-01" }, updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
      { id: "j2", values: { employer: "Riverside Print Co", title: "Press operator", reason_left: "Started my own shop" }, updatedAt: "2026-10-01T00:00:00.000Z", source: "you" },
    ],
    education: [{ id: "e1", values: { school: "Gahanna Lincoln High School", level: "High school" }, updatedAt: "2026-10-01T00:00:00.000Z", source: "you" }],
  },
};

function run() {
  const snap = recognize(CAPTURED);
  const { matches, ask } = matchLocally(snap.controls, new Map(), filledKeys(RECORD));
  const byRef = new Map(snap.controls.map((c) => [c.ref, c]));
  const proposals = [...matches, ...ask.map((c) => ({ ref: c.ref, controlKey: c.key, key: null, confidence: 0, how: "none" as const, why: "Left for JEV." }))]
    .map((m) => {
      const control = byRef.get(m.ref);
      return control ? resolve({ control, match: m, record: RECORD, nodes: null }) : null;
    })
    .filter((p): p is Proposal => p !== null)
    .sort(byAttention);
  return { snap, proposals, byRef, steps: plan("safe", proposals, byRef) };
}

const of = (ps: Proposal[], key: string) => ps.find((p) => p.controlKey === key);

describe("a capture from a real browser", () => {
  it("survives recognition with the step, the sections and the radio pair intact", () => {
    const { snap } = run();
    expect(snap.step).toEqual({ label: "Step 2 of 4", index: 2, total: 4 });
    // 20 controls in, 19 questions out: the radio pair becomes one.
    expect(snap.controls).toHaveLength(19);
    expect(snap.controls.filter((c) => c.kind === "radio")).toHaveLength(1);
    // A typeless <input> comes over as "input" and must land as text.
    expect(of(snap.controls as unknown as Proposal[], "applicantFirstName")).toBeUndefined();
    expect(snap.controls.find((c) => c.key === "applicantFirstName")?.kind).toBe("text");
    expect(snap.controls.find((c) => c.key === "summary")?.kind).toBe("longtext");
  });

  it("no control inherits a block it is not in", () => {
    const { snap } = run();
    const section = (key: string) => snap.controls.find((c) => c.key === key)?.section;
    expect(section("spouseLastName")).toBe("Spouse information");
    // The five boxes that merely come after the spouse block.
    for (const key of ["eduLevel", "maritalStatus", "password", "ssn", "q17"]) {
      expect(section(key)).toBeUndefined();
    }
  });

  it("answers what it knows, from the right employer entry", () => {
    const { proposals } = run();
    expect(of(proposals, "applicantFirstName")?.value).toBe("Osh");
    expect(of(proposals, "applicantLastName")?.value).toBe("Carter");
    expect(of(proposals, "email")?.value).toBe("osh@example.com");
    expect(of(proposals, "phone")?.value).toBe("6145551234");
    expect(of(proposals, "employerName")?.value).toBe("Honey Suite Studios");
    expect(of(proposals, "employerTitle")?.value).toBe("Owner");
    expect(of(proposals, "prevEmployerName")?.value).toBe("Riverside Print Co");
    expect(of(proposals, "prevReason")?.value).toBe("Started my own shop");
    expect(of(proposals, "eduLevel")?.value).toBe("High school");
    expect(of(proposals, "maritalStatus")?.value).toBe("Married");
    expect(of(proposals, "workAuth")?.value).toBe("Yes");
    // A real <input type="date"> wants the ISO form; a text box would not.
    expect(of(proposals, "dob")?.value).toBe("1990-04-17");
    expect(of(proposals, "employerFrom")?.value).toBe("2024-01-01");
  });

  it("leaves blank every box it has no business filling", () => {
    const { proposals, steps } = run();
    const blank = (key: string) => {
      const p = of(proposals, key);
      expect(p, key).toBeDefined();
      expect(p!.value, key).toBeUndefined();
      expect(steps.some((s) => s.ref === p!.ref), key).toBe(false);
    };
    blank("ssn");            // on file, never typed
    blank("password");       // a credential
    blank("terms");          // a legal agreement
    blank("spouseLastName"); // somebody else's
    blank("q17");            // nobody knows
    blank("summary");        // free prose
  });

  it("puts no secret into anything that leaves the tab", () => {
    const { proposals, steps } = run();
    const blob = JSON.stringify({ proposals, steps });
    expect(blob).not.toContain("123-45-6789");
    expect(of(proposals, "ssn")?.status).toBe("sensitive");
    expect(of(proposals, "ssn")?.token).toBe("{{ssn}}");
  });

  it("fills exactly the boxes it has an answer for, and nothing else", () => {
    const { proposals, steps } = run();
    // The whole plan, named. A count would pass just as well on the wrong
    // thirteen, and this is the list that matters most in the feature.
    expect(steps.map((s) => proposals.find((p) => p.ref === s.ref)!.controlKey).sort()).toEqual([
      "applicantFirstName",
      "applicantLastName",
      "dob",
      "eduLevel",
      "email",
      "employerFrom",
      "employerName",
      "employerTitle",
      "maritalStatus",
      "phone",
      "prevEmployerName",
      "prevReason",
      "workAuth",
    ]);
    // Nothing in the plan is a submit, a tick of terms, or a password.
    expect(steps.every((s) => s.ref !== "fref_17" && s.ref !== "fref_19")).toBe(true);
    // Everything filled has somewhere it came from.
    for (const s of steps) {
      const p = proposals.find((x) => x.ref === s.ref);
      expect(p?.origin, s.name).not.toBeNull();
    }
  });
});
