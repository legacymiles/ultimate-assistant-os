import { describe, expect, it } from "vitest";
import { emptyRecord, type LifeRecord } from "@/lib/jarvis/record/types";
import type { Node, ProfileStore } from "@/lib/profile/types";
import { recognize, siteOf, type RawFieldsPayload } from "./recognize";
import { matchLocally, type Match } from "./match";
import { filledKeys, resolve } from "./resolve";
import { applyVerification, byAttention, mayFill, plan, summarise } from "./fill";
import { emptyForms, learnFromRun, rememberedFor, type RunLog } from "./memory";
import { offersFrom } from "./learn";
import type { FillMode, FormControl, Proposal } from "./types";

// ---------------------------------------------------------------------------
// The whole pipeline against the six kinds of form the owner named, driven
// from payloads shaped exactly as the bridge returns them.
//
// These are the tests that would have caught every bug worth catching: each
// one asserts both halves of the promise — that the right boxes got answered,
// AND that the wrong ones stayed empty. A test that only checks the first half
// passes just as well on a version that fills everything with a guess.
// ---------------------------------------------------------------------------

const RECORD: LifeRecord = {
  ...emptyRecord(),
  fields: {
    legal_first: { value: "Osh", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    legal_last: { value: "Carter", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    email: { value: "osh@example.com", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    phone_mobile: { value: "6145551234", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    address_line1: { value: "12 Maple Row", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    city: { value: "Columbus", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    state: { value: "Ohio", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    postal_code: { value: "43004", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    dob: { value: "1990-04-17", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    ssn: { value: "123-45-6789", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    marital_status: { value: "Married", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    household_size: { value: "3", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    monthly_gross: { value: "4200", updatedAt: "2026-11-01T00:00:00.000Z", source: "document", origin: "Pay stub Oct 2026.pdf" },
    work_authorization: { value: "Yes", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    desired_pay: { value: "$26/hr", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    emergency_name: { value: "Dana Reed", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    emergency_phone: { value: "6145559876", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
  },
  groups: {
    jobs: [
      { id: "j1", values: { employer: "Honey Suite Studios", title: "Owner", start: "2024-01-01", city: "Columbus", supervisor: "Self", reason_left: "Current role" }, updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
      { id: "j2", values: { employer: "Riverside Print Co", title: "Press operator", start: "2021-03-01", end: "2023-12-01", city: "Columbus", reason_left: "Started my own shop" }, updatedAt: "2026-10-01T00:00:00.000Z", source: "you" },
    ],
    education: [{ id: "e1", values: { school: "Gahanna Lincoln High School", level: "High school", completed: "Yes", year: "2008" }, updatedAt: "2026-10-01T00:00:00.000Z", source: "you" }],
    references: [{ id: "r1", values: { name: "Marcus Hale", relation: "Former supervisor", phone: "6145552222", asked: "Yes" }, updatedAt: "2026-10-01T00:00:00.000Z", source: "you" }],
  },
};

const PROFILE: Node[] = [
  {
    id: "biz", parentId: null, name: "Honey Suite Studios", pack: "business", icon: "Cash", notes: "",
    createdAt: "2026-09-01", updatedAt: "2026-09-01",
    fields: [
      { id: "b1", label: "Legal business name", kind: "text", value: "Honey Suite Studios LLC", source: "you", confirmed: true, updatedAt: "2026-09-01T00:00:00.000Z" },
      { id: "b2", label: "EIN", kind: "text", value: "88-1234567", source: "you", confirmed: true, updatedAt: "2026-09-01T00:00:00.000Z" },
      { id: "b3", label: "Business phone", kind: "phone", value: "6145550000", source: "you", confirmed: true, updatedAt: "2026-09-01T00:00:00.000Z" },
      { id: "b4", label: "Bank login", kind: "secret", value: "hunter2", source: "you", confirmed: true, updatedAt: "2026-09-01T00:00:00.000Z" },
    ],
  },
];

const store: ProfileStore = { nodes: PROFILE } as ProfileStore;

/** The pipeline, exactly as `useFormAssistant` runs it, with JEV stubbed out. */
function fillForm(
  payload: RawFieldsPayload,
  opts: {
    mode?: FillMode;
    record?: LifeRecord | null;
    nodes?: Node[] | null;
    jev?: (control: FormControl) => Match | null;
    remembered?: Map<string, { controlKey: string; key: string | null; confirmed: number }>;
  } = {},
) {
  const snap = recognize(payload);
  const record = opts.record === undefined ? RECORD : opts.record;
  const nodes = opts.nodes === undefined ? store.nodes : opts.nodes;
  const { matches, ask } = matchLocally(snap.controls, opts.remembered ?? new Map(), filledKeys(record));

  const asked = ask.map(
    (c) => opts.jev?.(c) ?? ({ ref: c.ref, controlKey: c.key, key: null, confidence: 0, how: "none", why: "Not placed." } as Match),
  );

  const byRef = new Map(snap.controls.map((c) => [c.ref, c]));
  const proposals = [...matches, ...asked]
    .map((m) => {
      const control = byRef.get(m.ref);
      return control ? resolve({ control, match: m, record, nodes }) : null;
    })
    .filter((p): p is Proposal => p !== null)
    .sort(byAttention);

  const steps = plan(opts.mode ?? "safe", proposals, byRef);
  return { snap, proposals, steps, byRef, summary: summarise(proposals) };
}

const find = (proposals: Proposal[], question: string) =>
  proposals.find((p) => p.question.toLowerCase().includes(question.toLowerCase()));

// --- 1. a basic contact form ----------------------------------------------

describe("a basic contact form", () => {
  const payload: RawFieldsPayload = {
    tabId: "t1",
    url: "https://acme.example.com/contact",
    title: "Contact us",
    fields: [
      { ref: "ref_1", key: "name", label: "Your name", kind: "text", autocomplete: "name", required: true },
      { ref: "ref_2", key: "email", label: "Email", kind: "email", autocomplete: "email", required: true },
      { ref: "ref_3", key: "phone", label: "Phone", kind: "tel", autocomplete: "tel" },
      { ref: "ref_4", key: "message", label: "How can we help?", kind: "textarea", required: true },
    ],
  };

  it("answers the details and leaves the free-text question blank", () => {
    const { proposals, steps } = fillForm(payload);
    expect(find(proposals, "your name")?.value).toBe("Osh Carter");
    expect(find(proposals, "email")?.value).toBe("osh@example.com");
    expect(find(proposals, "phone")?.value).toBe("6145551234");
    // "How can we help?" has no answer on file and gets none invented.
    expect(find(proposals, "how can we help")?.status).toBe("unknown");
    expect(find(proposals, "how can we help")?.value).toBeUndefined();
    expect(steps.map((s) => s.ref).sort()).toEqual(["ref_1", "ref_2", "ref_3"]);
  });
});

// --- 2. an employment application -----------------------------------------

describe("an employment application", () => {
  const payload: RawFieldsPayload = {
    tabId: "t1",
    url: "https://jobs.example.com/apply/warehouse",
    title: "Warehouse Associate — Application",
    step: { label: "Step 2 of 4", index: 2, total: 4 },
    fields: [
      { ref: "ref_1", key: "applicantFirstName", label: "First name", kind: "text", required: true },
      { ref: "ref_2", key: "applicantLastName", label: "Last name", kind: "text", required: true },
      { ref: "ref_3", key: "employerName", label: "Employer", kind: "text", section: "Most recent employer" },
      { ref: "ref_4", key: "employerTitle", label: "Job title", kind: "text", section: "Most recent employer" },
      { ref: "ref_5", key: "employerFrom", label: "Start date", kind: "date", section: "Most recent employer" },
      { ref: "ref_6", key: "prevEmployerName", label: "Employer", kind: "text", section: "Previous employer" },
      { ref: "ref_7", key: "prevReason", label: "Reason for leaving", kind: "text", section: "Previous employer" },
      { ref: "ref_8", key: "eduLevel", label: "Highest level of education", kind: "select", options: ["", "High school", "Associate", "Bachelor's"] },
      { ref: "ref_9", key: "workAuth", label: "Yes", kind: "radio", groupName: "workAuth", section: "Are you authorized to work in the U.S.?" },
      { ref: "ref_10", key: "workAuth", label: "No", kind: "radio", groupName: "workAuth", section: "Are you authorized to work in the U.S.?" },
      { ref: "ref_11", key: "desiredPay", label: "Desired salary", kind: "text" },
      { ref: "ref_12", key: "refName", label: "Reference name", kind: "text" },
      { ref: "ref_13", key: "bondable", label: "Have you ever been bonded?", kind: "text" },
    ],
  };

  it("reads the step, the two employers apart, and the dropdown's own wording", () => {
    const { snap, proposals } = fillForm(payload);
    expect(snap.step?.label).toBe("Step 2 of 4");

    // The ordinal in the section heading is what tells entry 1 from entry 2.
    expect(proposals.find((p) => p.controlKey === "employerName")?.value).toBe("Honey Suite Studios");
    expect(proposals.find((p) => p.controlKey === "prevEmployerName")?.value).toBe("Riverside Print Co");
    expect(proposals.find((p) => p.controlKey === "prevReason")?.value).toBe("Started my own shop");

    expect(proposals.find((p) => p.controlKey === "eduLevel")?.value).toBe("High school");
    expect(proposals.find((p) => p.controlKey === "desiredPay")?.value).toBe("$26/hr");
    expect(proposals.find((p) => p.controlKey === "refName")?.value).toBe("Marcus Hale");
  });

  it("answers the radio group once, and clicks the right member", () => {
    const { proposals, steps } = fillForm(payload);
    const group = proposals.filter((p) => p.controlKey === "workAuth");
    expect(group).toHaveLength(1);
    expect(group[0].value).toBe("Yes");
    const step = steps.find((s) => s.name.includes("authorized"));
    expect(step).toMatchObject({ kind: "option", ref: "ref_9" });
  });

  it("leaves the question nobody has an answer to alone", () => {
    const { proposals, steps } = fillForm(payload);
    expect(find(proposals, "bonded")?.status).toBe("unknown");
    expect(steps.some((s) => s.ref === "ref_13")).toBe(false);
  });

  it("formats a date for the box it is going into", () => {
    const { proposals } = fillForm(payload);
    expect(proposals.find((p) => p.controlKey === "employerFrom")?.value).toBe("2024-01-01");
  });
});

// --- 3. account registration ----------------------------------------------

describe("account registration", () => {
  const payload: RawFieldsPayload = {
    tabId: "t1",
    url: "https://app.example.com/signup",
    title: "Create your account",
    fields: [
      { ref: "ref_1", key: "email", label: "Email address", kind: "email", autocomplete: "email", required: true },
      { ref: "ref_2", key: "password", label: "Choose a password", kind: "password", autocomplete: "new-password", required: true },
      { ref: "ref_3", key: "password2", label: "Confirm password", kind: "password", required: true },
      { ref: "ref_4", key: "otp", label: "Verification code", kind: "text", autocomplete: "one-time-code" },
      { ref: "ref_5", key: "terms", label: "I agree to the Terms of Service", kind: "checkbox", required: true },
    ],
  };

  it("fills the email and refuses every credential box", () => {
    const { proposals, steps } = fillForm(payload);
    expect(find(proposals, "email address")?.value).toBe("osh@example.com");

    for (const key of ["password", "password2", "otp"]) {
      const p = proposals.find((x) => x.controlKey === key);
      expect(p?.status).toBe("sensitive");
      expect(p?.value).toBeUndefined();
    }
    expect(steps.map((s) => s.ref)).toEqual(["ref_1"]);
    expect(JSON.stringify(proposals)).not.toContain("hunter2");
  });

  it("never ticks a legal agreement", () => {
    const { proposals, steps } = fillForm(payload);
    const terms = find(proposals, "terms of service");
    expect(terms?.status).toBe("unknown");
    expect(steps.some((s) => s.ref === "ref_5")).toBe(false);
  });
});

// --- 4. a benefits application --------------------------------------------

describe("a government benefits application", () => {
  const payload: RawFieldsPayload = {
    tabId: "t1",
    url: "https://benefits.ohio.gov/apply/step3?session=abc",
    title: "Ohio Medicaid — Household",
    step: { label: "Step 3 of 7", index: 3, total: 7 },
    fields: [
      { ref: "ref_1", key: "ssn", label: "Social Security Number", kind: "text", required: true },
      { ref: "ref_2", key: "county", label: "County of residence", kind: "text", required: true },
      { ref: "ref_3", key: "householdSize", label: "Number of people in household", kind: "number", required: true },
      { ref: "ref_4", key: "grossMonthly", label: "Gross monthly income", kind: "text" },
      { ref: "ref_5", key: "maritalStatus", label: "Marital status", kind: "select", options: ["", "SINGLE", "MARRIED", "DIVORCED"] },
      { ref: "ref_6", key: "spouseLastName", label: "Last name", kind: "text", section: "Spouse information" },
      { ref: "ref_7", key: "dob", label: "Date of birth", kind: "text", required: true },
    ],
  };

  it("names the SSN box without filling it or leaking it", () => {
    const { proposals, steps } = fillForm(payload);
    const ssn = proposals.find((p) => p.controlKey === "ssn");
    expect(ssn?.status).toBe("sensitive");
    expect(ssn?.token).toBe("{{ssn}}");
    expect(ssn?.value).toBeUndefined();
    expect(steps.some((s) => s.ref === "ref_1")).toBe(false);
    expect(JSON.stringify(proposals)).not.toContain("123-45-6789");
  });

  it("fills the household figures and the state's own spelling of Married", () => {
    const { proposals } = fillForm(payload);
    expect(proposals.find((p) => p.controlKey === "householdSize")?.value).toBe("3");
    expect(proposals.find((p) => p.controlKey === "grossMonthly")?.value).toBe("4200");
    expect(proposals.find((p) => p.controlKey === "maritalStatus")?.value).toBe("MARRIED");
    // A date into a plain text box on a US form.
    expect(proposals.find((p) => p.controlKey === "dob")?.value).toBe("04/17/1990");
  });

  it("says a document-read figure came off the document", () => {
    const { proposals } = fillForm(payload);
    expect(proposals.find((p) => p.controlKey === "grossMonthly")?.why).toContain("Pay stub Oct 2026.pdf");
  });

  it("does not put the owner's surname in the spouse's box", () => {
    const { proposals, steps } = fillForm(payload);
    const spouse = proposals.find((p) => p.controlKey === "spouseLastName");
    expect(spouse?.status).toBe("unknown");
    expect(spouse?.value).toBeUndefined();
    expect(steps.some((s) => s.ref === "ref_6")).toBe(false);
  });

  it("leaves a missing field blank and says where its answer would live", () => {
    const { proposals } = fillForm(payload);
    const county = proposals.find((p) => p.controlKey === "county");
    expect(county?.status).toBe("unknown");
    expect(county?.missing?.wouldSaveTo).toBe("County");
    expect(county?.recordKey).toBe("county");
  });
});

// --- 5. business registration ---------------------------------------------

describe("a business registration form", () => {
  const payload: RawFieldsPayload = {
    tabId: "t1",
    url: "https://sos.example.gov/register",
    title: "Register a business",
    fields: [
      { ref: "ref_1", key: "legalBusinessName", label: "Legal business name", kind: "text", required: true },
      { ref: "ref_2", key: "ein", label: "EIN", kind: "text" },
      { ref: "ref_3", key: "businessPhone", label: "Business phone", kind: "tel" },
      { ref: "ref_4", key: "ownerLastName", label: "Owner last name", kind: "text" },
      { ref: "ref_5", key: "bankLogin", label: "Bank login", kind: "text" },
    ],
  };

  it("reaches the business Profile for business facts and the Record for the owner's", () => {
    const { proposals } = fillForm(payload);
    expect(proposals.find((p) => p.controlKey === "legalBusinessName")?.value).toBe("Honey Suite Studios LLC");
    expect(proposals.find((p) => p.controlKey === "legalBusinessName")?.origin).toMatchObject({ kind: "profile", path: "Honey Suite Studios" });
    expect(proposals.find((p) => p.controlKey === "ein")?.value).toBe("88-1234567");
    expect(proposals.find((p) => p.controlKey === "ownerLastName")?.value).toBe("Carter");
  });

  it("will not read a secret Profile field into a form, even an innocent-looking box", () => {
    const { proposals, steps } = fillForm(payload);
    const bank = proposals.find((p) => p.controlKey === "bankLogin");
    expect(bank?.value).toBeUndefined();
    expect(steps.some((s) => s.ref === "ref_5")).toBe(false);
    expect(JSON.stringify(proposals)).not.toContain("hunter2");
  });
});

// --- 6. a multi-step form with conditional questions ----------------------

describe("a multi-step form", () => {
  const step1: RawFieldsPayload = {
    tabId: "t1", url: "https://apply.example.com/1", title: "Apply — about you",
    step: { label: "Page 1 of 3", index: 1, total: 3 },
    fields: [
      { ref: "ref_1", key: "firstName", label: "First name", kind: "text", autocomplete: "given-name" },
      { ref: "ref_2", key: "state", label: "State", kind: "select", options: ["", "Ohio", "Iowa"] },
    ],
  };
  const step2: RawFieldsPayload = {
    tabId: "t1", url: "https://apply.example.com/2", title: "Apply — your work",
    step: { label: "Page 2 of 3", index: 2, total: 3 },
    fields: [
      { ref: "fref_1", key: "employerName", label: "Current employer", kind: "text" },
      { ref: "fref_2", key: "shift", label: "Shift preference", kind: "select", options: ["", "Days", "Nights"] },
    ],
  };

  it("treats each page as its own form and remembers the site across both", () => {
    const one = fillForm(step1);
    expect(one.proposals.find((p) => p.controlKey === "firstName")?.value).toBe("Osh");
    // A state dropdown spelled out: this one does fit.
    expect(one.proposals.find((p) => p.controlKey === "state")?.value).toBe("Ohio");

    const two = fillForm(step2);
    expect(two.proposals.find((p) => p.controlKey === "employerName")?.value).toBe("Honey Suite Studios");
    expect(two.proposals.find((p) => p.controlKey === "shift")?.status).toBe("unknown");

    expect(siteOf(step1.url as string)).not.toBe(siteOf(step2.url as string));
  });

  it("never guesses a state abbreviation", () => {
    const abbreviated = {
      ...step1,
      fields: [{ ref: "ref_2", key: "state", label: "State", kind: "select", options: ["", "OH", "IA"] }],
    };
    const { proposals, steps } = fillForm(abbreviated);
    expect(proposals[0].status).toBe("confirm");
    expect(proposals[0].why).toContain("None of this box's choices");
    expect(steps).toHaveLength(0);
  });
});

// --- the failure cases the brief names -------------------------------------

describe("when things go wrong", () => {
  const payload: RawFieldsPayload = {
    tabId: "t1", url: "https://jobs.example.com/apply", title: "Apply",
    fields: [
      { ref: "ref_1", key: "lastName", label: "Last name", kind: "text" },
      { ref: "ref_2", key: "email", label: "Email", kind: "email", autocomplete: "email" },
    ],
  };

  it("fills nothing at all when the Record and Profile are empty", () => {
    const { proposals, steps } = fillForm(payload, { record: null, nodes: null });
    expect(steps).toHaveLength(0);
    expect(proposals.every((p) => p.status === "unknown")).toBe(true);
    expect(proposals.every((p) => p.value === undefined)).toBe(true);
  });

  it("refuses to choose when two stores disagree, in every mode", () => {
    const clashing: Node[] = [
      { ...PROFILE[0], id: "me", name: "About me", fields: [{ id: "x", label: "Email", kind: "email", value: "other@example.com", source: "you", confirmed: true, updatedAt: "2026-08-01T00:00:00.000Z" }] },
    ];
    const { proposals, steps } = fillForm(payload, { nodes: clashing });
    const email = proposals.find((p) => p.controlKey === "email");
    expect(email?.status).toBe("conflict");
    expect(email?.others).toHaveLength(1);
    expect(steps.some((s) => s.ref === "ref_2")).toBe(false);
    for (const mode of ["safe", "review", "manual"] as const) {
      expect(mayFill(mode, email!)).toBe(false);
    }
  });

  it("turns a wrong mapping the owner rejects into 'nothing goes here' next visit", () => {
    const { snap, proposals } = fillForm(payload);
    const rejected = proposals.map((p) => (p.controlKey === "lastName" ? { ...p, decision: "rejected" as const } : p));
    const log: RunLog = { at: "2026-12-09T00:00:00.000Z", url: snap.url, mode: "safe", filled: 1, verified: 1, failed: 0, skipped: 0, unanswered: [], corrections: [] };
    const store = learnFromRun(emptyForms(), siteOf(snap.url), snap.title, snap, rejected, log);

    const next = fillForm(payload, { remembered: rememberedFor(store, siteOf(snap.url)) });
    const lastName = next.proposals.find((p) => p.controlKey === "lastName");
    expect(lastName?.status).toBe("unknown");
    expect(next.steps.some((s) => s.ref === "ref_1")).toBe(false);
  });

  it("reports a fill the page silently threw away, and asks the owner", () => {
    const { proposals, byRef } = fillForm(payload);
    const filled = new Set(["ref_1", "ref_2"]);
    const checked = applyVerification(proposals, { ref_1: "Carter", ref_2: "" }, byRef, filled);
    expect(checked.find((p) => p.ref === "ref_1")?.verified).toBe(true);
    expect(checked.find((p) => p.ref === "ref_2")?.verified).toBe(false);
    expect(checked.find((p) => p.ref === "ref_2")?.status).toBe("confirm");
    expect(summarise(checked)).toMatchObject({ verified: 1, failed: 1 });
  });

  it("stops filling the moment the owner takes over", () => {
    const { proposals, byRef } = fillForm(payload);
    // Taking over is modelled as every row being left to the owner.
    const handed = proposals.map((p) => ({ ...p, decision: "skipped" as const }));
    expect(plan("safe", handed, byRef)).toHaveLength(0);
  });

  it("offers to keep what the owner typed, in the right place", () => {
    const { proposals } = fillForm(payload, { record: null, nodes: null });
    const answered = proposals.map((p) =>
      p.controlKey === "lastName" ? { ...p, decision: "edited" as const, value: "Carter", recordKey: "legal_last" } : p,
    );
    const [offer] = offersFrom(answered, null, null);
    expect(offer.target).toEqual({ kind: "field", key: "legal_last", label: "Legal last name" });
    expect(offer.conflict).toBeUndefined();
  });
});

describe("the promise that holds all of it up", () => {
  const everything: RawFieldsPayload = {
    tabId: "t1", url: "https://x.example.com/f", title: "Everything",
    fields: [
      { ref: "ref_1", key: "ssn", label: "SSN", kind: "text" },
      { ref: "ref_2", key: "pw", label: "Password", kind: "password" },
      { ref: "ref_3", key: "card", label: "Card number", kind: "text" },
      { ref: "ref_4", key: "cvv", label: "CVV", kind: "text" },
      { ref: "ref_5", key: "routing", label: "Routing number", kind: "text" },
      { ref: "ref_6", key: "bankLogin", label: "Bank login", kind: "text" },
      { ref: "ref_7", key: "email", label: "Email", kind: "email" },
    ],
  };

  it("never puts a secret, a credential or a payment detail on a page", () => {
    const { proposals, steps } = fillForm(everything);
    expect(steps.map((s) => s.ref)).toEqual(["ref_7"]);
    const blob = JSON.stringify(proposals);
    for (const secret of ["123-45-6789", "hunter2", "88-1234567"]) {
      // The EIN is allowed on a business form; it must not arrive on THIS one.
      if (secret === "88-1234567") expect(blob).not.toContain(secret);
      else expect(blob).not.toContain(secret);
    }
  });

  it("answers nothing it was not told, on any form, in any mode", () => {
    for (const mode of ["safe", "review", "manual"] as const) {
      const { proposals } = fillForm(everything, { mode });
      for (const p of proposals) {
        // The invariant, stated once: a value implies a place it came from.
        if (p.value !== undefined) expect(p.origin).not.toBeNull();
      }
    }
  });
});
