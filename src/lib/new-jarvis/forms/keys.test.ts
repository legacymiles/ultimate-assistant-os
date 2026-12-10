import { describe, expect, it } from "vitest";
import { isSensitive } from "@/lib/jarvis/record/types";
import { keyIsReal, keyIsSensitive } from "./keys";

// ---------------------------------------------------------------------------
// A regression test with a reason to exist.
//
// Every group field in the catalogue was being treated as a secret, because a
// dotted key handed to the Record's own `isSensitive` is an unknown key, and
// an unknown key is sensitive by design. The symptom was that "Employer" on a
// job application came back as "on file, but Jarvis never types it". Nothing
// threw, nothing failed a type check, and the safe default is what hid it.
// ---------------------------------------------------------------------------

describe("sensitivity across every key shape", () => {
  it("is false for an ordinary field, in all three shapes", () => {
    expect(keyIsSensitive("legal_last")).toBe(false);
    expect(keyIsSensitive("jobs.employer")).toBe(false);
    expect(keyIsSensitive("jobs.2.employer")).toBe(false);
    expect(keyIsSensitive("education.school")).toBe(false);
    expect(keyIsSensitive("references.phone")).toBe(false);
  });

  it("is true for a sensitive field, in all three shapes", () => {
    expect(keyIsSensitive("ssn")).toBe(true);
    expect(keyIsSensitive("license_number")).toBe(true);
    expect(keyIsSensitive("insurance_member_id")).toBe(true);
    expect(keyIsSensitive("household_members.ssn")).toBe(true);
    expect(keyIsSensitive("household_members.1.ssn")).toBe(true);
  });

  it("is true for anything it does not recognise", () => {
    expect(keyIsSensitive("made_up")).toBe(true);
    expect(keyIsSensitive("jobs.made_up")).toBe(true);
    expect(keyIsSensitive("not_a_group.employer")).toBe(true);
    expect(keyIsSensitive("")).toBe(true);
  });

  it("is the bug itself, written down: the catalogue's own check cannot read a dotted key", () => {
    // Not a complaint about `isSensitive` — this is correct and deliberate on
    // its part. It is why nothing in this folder may call it directly.
    expect(isSensitive("jobs.employer")).toBe(true);
    expect(keyIsSensitive("jobs.employer")).toBe(false);
  });

  it("knows which keys are real", () => {
    expect(keyIsReal("jobs.2.employer")).toBe(true);
    expect(keyIsReal("jobs.9.employer")).toBe(true);
    expect(keyIsReal("jobs.0.employer")).toBe(false);
    expect(keyIsReal("nonsense")).toBe(false);
  });
});
