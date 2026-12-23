import { describe, expect, it } from "vitest";
import { emptyRecord, type LifeRecord } from "@/lib/jarvis/record/types";
import type { Node } from "@/lib/profile/types";
import { filledKeys, fitOption, formatFor, fromProfile, fromProfilesBoard, fromRecord, offerList, resolve, sureness } from "./resolve";
import type { Item, ProfileNode, ProfilesData } from "@/lib/profiles/types";
import { applyVerification, landed, mayFill, plan, stepFor, summarise } from "./fill";
import { changedSince, emptyForms, learnFromRun, rememberedFor, type RunLog } from "./memory";
import { applyToRecord, asDraft, offersFrom, standingConflicts } from "./learn";
import { fromPage, type Match } from "./match";
import type { FormControl, Proposal } from "./types";

const record = (over: Partial<LifeRecord> = {}): LifeRecord => ({
  ...emptyRecord(),
  fields: {
    legal_first: { value: "Osh", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    legal_last: { value: "Carter", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    email: { value: "osh@example.com", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    phone_mobile: { value: "6145551234", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    ssn: { value: "123-45-6789", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    marital_status: { value: "Married", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    dob: { value: "1990-04-17", updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
    summary: { value: "x".repeat(300), updatedAt: "2026-11-01T00:00:00.000Z", source: "jarvis" },
  },
  groups: {
    jobs: [
      { id: "j1", values: { employer: "Honey Suite Studios", title: "CEO", start: "2024-01-01" }, updatedAt: "2026-11-01T00:00:00.000Z", source: "you" },
      { id: "j2", values: { employer: "Older Co", title: "Clerk" }, updatedAt: "2026-10-01T00:00:00.000Z", source: "document", origin: "W-2 2024.pdf" },
    ],
  },
  ...over,
});

const nodes: Node[] = [
  {
    id: "n1", parentId: null, name: "About me", pack: "", icon: "Folder", notes: "",
    createdAt: "2026-10-01", updatedAt: "2026-10-01",
    fields: [
      { id: "f1", label: "Email", kind: "email", value: "old@example.com", source: "you", confirmed: true, updatedAt: "2026-09-01T00:00:00.000Z" },
      { id: "f2", label: "Door code", kind: "secret", value: "4821", source: "you", confirmed: true, updatedAt: "2026-09-01T00:00:00.000Z" },
      { id: "f3", label: "ZIP", kind: "text", value: "43004", source: "ai", confirmed: false, updatedAt: "2026-09-01T00:00:00.000Z" },
    ],
  },
];

const control = (over: Partial<FormControl> & { ref: string }): FormControl => ({
  key: over.ref, label: "", kind: "text", filled: false, preview: "", secret: false, ...over,
});

const match = (over: Partial<Match> & { ref: string }): Match => ({
  controlKey: over.ref, key: null, confidence: 1, how: "label", why: "because", ...over,
});

describe("finding a value in the Record", () => {
  it("reads a flat field with its source and date", () => {
    const f = fromRecord(record(), "legal_last");
    expect(f?.value).toBe("Carter");
    expect(f?.grounded).toBe(true);
    expect(f?.origin).toMatchObject({ kind: "record", key: "legal_last", source: "you" });
  });

  it("treats a group key with no entry as the most recent one", () => {
    expect(fromRecord(record(), "jobs.employer")?.value).toBe("Honey Suite Studios");
    expect(fromRecord(record(), "jobs.employer", 2)?.value).toBe("Older Co");
    expect(fromRecord(record(), "jobs.employer", 3)).toBeNull();
  });

  it("qualifies a group origin with the entry it used, and keeps the document", () => {
    const f = fromRecord(record(), "jobs.employer", 2);
    expect(f?.origin).toMatchObject({ key: "jobs.2.employer", source: "document", document: "W-2 2024.pdf" });
  });

  it("knows an AI-written value is not grounded", () => {
    expect(fromRecord(record(), "summary")?.grounded).toBe(false);
  });

  it("returns null rather than an empty string", () => {
    expect(fromRecord(record({ fields: {} }), "legal_last")).toBeNull();
    expect(fromRecord(null, "legal_last")).toBeNull();
    expect(fromRecord(record(), "not_a_key")).toBeNull();
  });
});

describe("finding a value in the Profile tree", () => {
  it("matches on label and reports the path", () => {
    const [f] = fromProfile(nodes, "email");
    expect(f.value).toBe("old@example.com");
    expect(f.origin).toMatchObject({ kind: "profile", path: "About me", confirmed: true });
  });

  it("never returns a secret field, whatever its label", () => {
    expect(fromProfile(nodes, "door code")).toHaveLength(0);
  });

  it("knows an unconfirmed AI draft is not grounded", () => {
    const [f] = fromProfile(nodes, "postal_code");
    expect(f.value).toBe("43004");
    expect(f.grounded).toBe(false);
  });
});

describe("the six statuses", () => {
  const r = record();

  it("confirmed: a grounded value and a certain match", () => {
    const p = resolve({ control: control({ ref: "r1", label: "Last name" }), match: match({ ref: "r1", key: "legal_last" }), record: r, nodes: null });
    expect(p.status).toBe("confirmed");
    expect(p.value).toBe("Carter");
    expect(p.why).toContain("You typed it");
  });

  it("likely: a less certain match", () => {
    const p = resolve({ control: control({ ref: "r1", label: "Last name" }), match: match({ ref: "r1", key: "legal_last", confidence: 0.75 }), record: r, nodes: null });
    expect(p.status).toBe("likely");
  });

  it("confirm: Jarvis wrote the value itself", () => {
    const p = resolve({ control: control({ ref: "r1", label: "About you", kind: "longtext" }), match: match({ ref: "r1", key: "summary" }), record: r, nodes: null });
    expect(p.status).toBe("confirm");
  });

  it("unknown: nothing on file, and it says what is missing", () => {
    const p = resolve({ control: control({ ref: "r1", label: "County" }), match: match({ ref: "r1", key: "county" }), record: r, nodes: null });
    expect(p.status).toBe("unknown");
    expect(p.value).toBeUndefined();
    expect(p.missing?.wouldSaveTo).toBe("County");
    // The key is still carried, so learning knows where the answer belongs.
    expect(p.recordKey).toBe("county");
  });

  it("unknown: nothing placed the box at all", () => {
    const p = resolve({ control: control({ ref: "r1", label: "Have you ever been bonded?" }), match: match({ ref: "r1", key: null, how: "none" }), record: r, nodes: null });
    expect(p.status).toBe("unknown");
    expect(p.origin).toBeNull();
  });

  it("sensitive: on file, never valued, offered as a token", () => {
    const p = resolve({ control: control({ ref: "r1", label: "Social Security number" }), match: match({ ref: "r1", key: "ssn" }), record: r, nodes: null });
    expect(p.status).toBe("sensitive");
    expect(p.value).toBeUndefined();
    expect(p.token).toBe("{{ssn}}");
    expect(JSON.stringify(p)).not.toContain("123-45-6789");
    // And never carried as a learnable key either.
    expect(p.recordKey).toBeUndefined();
  });

  it("sensitive: a password box is named and refused", () => {
    const p = resolve({ control: control({ ref: "r1", label: "Password", kind: "password" }), match: match({ ref: "r1", key: null, how: "blocked", why: "A password box." }), record: r, nodes: null });
    expect(p.status).toBe("sensitive");
    expect(p.value).toBeUndefined();
  });

  it("conflict: two stores disagree, and neither wins", () => {
    const p = resolve({ control: control({ ref: "r1", label: "Email", kind: "email" }), match: match({ ref: "r1", key: "email" }), record: r, nodes });
    expect(p.status).toBe("conflict");
    expect(p.value).toBe("osh@example.com");
    // The rival must carry its VALUE as well as its source, or the panel can
    // say "two answers" while only being able to show one of them.
    expect(p.others).toHaveLength(1);
    expect(p.others?.[0].value).toBe("old@example.com");
    expect(p.others?.[0].origin).toMatchObject({ kind: "profile" });
    // A disagreement is not a composite.
    expect(p.builtFrom).toBeUndefined();
  });

  it("a joined answer is provenance, not a disagreement", () => {
    // `autocomplete="name"` is filled from two fields. That used to land in
    // `others`, which the panel renders as "pick one" — under a correct
    // answer the owner had no choice to make.
    //
    // The match comes from the real matcher rather than being written here:
    // my first attempt at this test hand-built one with `key: "name"`, which
    // is not a catalogue field, so it came back "sensitive" and I nearly
    // reported a bug in working code. `fromPage` cannot produce a shape the
    // matcher does not produce.
    const c = control({ ref: "r1", key: "fullName", label: "Full name", kind: "text", autocomplete: "name" });
    const m = fromPage(c);
    expect(m?.compositeOf).toEqual(["legal_first", "legal_last"]);

    const p = resolve({ control: c, match: m!, record: r, nodes: null });
    expect(p.value).toBe("Osh Carter");
    expect(p.status).not.toBe("conflict");
    expect(p.others).toBeUndefined();
    expect(p.builtFrom).toHaveLength(1);
  });
});

describe("fitting the answer to the box", () => {
  it("picks the page's own wording for a dropdown", () => {
    expect(fitOption("Married", ["Single", "Married / civil union"])).toBe("Married / civil union");
    expect(fitOption("Married", ["Single", "Married"])).toBe("Married");
    expect(fitOption("Ohio", ["OH", "IA"])).toBeNull();
  });

  it("still finds the right choice through the page's own spelling of it", () => {
    const p = resolve({
      control: control({ ref: "r1", label: "Marital status", kind: "select", options: ["MARRIED_FILING", "SINGLE_FILING"] }),
      match: match({ ref: "r1", key: "marital_status" }),
      record: record(),
      nodes: null,
    });
    expect(p.value).toBe("MARRIED_FILING");
    expect(p.status).toBe("confirmed");
  });

  it("leaves a dropdown alone when no choice matches, and says so", () => {
    const p = resolve({
      control: control({ ref: "r1", label: "Marital status", kind: "select", options: ["Code 1", "Code 2"] }),
      match: match({ ref: "r1", key: "marital_status" }),
      record: record(),
      nodes: null,
    });
    expect(p.status).toBe("confirm");
    expect(p.why).toContain("None of this box's choices");
  });

  it("never guesses an abbreviation", () => {
    expect(fitOption("Ohio", ["OH", "IA"])).toBeNull();
    // The case that made the limit necessary.
    expect(fitOption("No", ["November", "December"])).toBeNull();
  });

  it("refuses to shorten a value to fit a box", () => {
    const p = resolve({
      control: control({ ref: "r1", label: "About you", kind: "longtext", maxLength: 100 }),
      match: match({ ref: "r1", key: "summary" }),
      record: record({ fields: { ...record().fields, summary: { value: "y".repeat(300), updatedAt: "2026-11-01T00:00:00.000Z", source: "you" } } }),
      nodes: null,
    });
    expect(p.status).toBe("confirm");
    expect(p.why).toContain("longer than this box allows");
  });

  it("reshapes a date for the box it is going into", () => {
    expect(formatFor(control({ ref: "r", kind: "date" }), "1990-04-17")).toBe("1990-04-17");
    expect(formatFor(control({ ref: "r", kind: "text" }), "1990-04-17")).toBe("04/17/1990");
    expect(formatFor(control({ ref: "r", kind: "number" }), "$1,250.00")).toBe("1250.00");
  });

  it("joins a whole-name box from the fields that make it", () => {
    const p = resolve({
      control: control({ ref: "r1", label: "Full name" }),
      match: match({ ref: "r1", key: "legal_first", compositeOf: ["legal_first", "legal_last"], how: "composite" }),
      record: record(),
      nodes: null,
    });
    expect(p.value).toBe("Osh Carter");
    expect(p.status).toBe("confirmed");
  });
});

describe("what each mode may fill", () => {
  const p = (over: Partial<Proposal>): Proposal => ({ ref: "r", controlKey: "r", question: "Q", kind: "text", status: "confirmed", value: "v", origin: null, confidence: 1, why: "", ...over });

  it("safe fills what it is sure of; review fills nothing; manual fills only confirmed", () => {
    expect(mayFill("safe", p({ status: "confirmed" }))).toBe(true);
    expect(mayFill("safe", p({ status: "likely" }))).toBe(true);
    expect(mayFill("review", p({ status: "confirmed" }))).toBe(false);
    expect(mayFill("manual", p({ status: "confirmed" }))).toBe(true);
    expect(mayFill("manual", p({ status: "likely" }))).toBe(false);
  });

  it("never auto-fills unknown, sensitive or conflicting, in any mode", () => {
    for (const mode of ["safe", "review", "manual"] as const) {
      expect(mayFill(mode, p({ status: "unknown", value: undefined }))).toBe(false);
      expect(mayFill(mode, p({ status: "sensitive", value: undefined }))).toBe(false);
      expect(mayFill(mode, p({ status: "conflict" }))).toBe(false);
    }
  });

  it("lets an approval beat the mode, and a rejection beat everything", () => {
    expect(mayFill("review", p({ status: "conflict", decision: "approved" }))).toBe(true);
    expect(mayFill("safe", p({ status: "confirmed", decision: "rejected" }))).toBe(false);
    expect(mayFill("safe", p({ status: "confirmed", decision: "skipped" }))).toBe(false);
    // Approval still cannot reach a sensitive box from here.
    expect(mayFill("review", p({ status: "sensitive", decision: "approved" }))).toBe(false);
  });
});

describe("how a value gets onto the page", () => {
  const p = (over: Partial<Proposal>): Proposal => ({ ref: "r1", controlKey: "c", question: "Email", kind: "text", status: "confirmed", value: "osh@example.com", origin: { kind: "record", key: "email", label: "Email", source: "you", updatedAt: "" }, confidence: 1, why: "", ...over });

  it("a Record answer travels as a key, never as a value", () => {
    const step = stepFor(p({}), control({ ref: "r1" }));
    expect(step).toEqual({ kind: "record", ref: "r1", name: "Email", key: "email" });
    expect(JSON.stringify(step)).not.toContain("osh@example.com");
  });

  it("a Profile answer travels as a node and field id", () => {
    const step = stepFor(p({ origin: { kind: "profile", nodeId: "n1", fieldId: "f1", path: "About me", label: "Email", source: "you", confirmed: true, updatedAt: "" } }), control({ ref: "r1" }));
    expect(step).toMatchObject({ kind: "profile", nodeId: "n1", fieldId: "f1" });
    expect(JSON.stringify(step)).not.toContain("osh@example.com");
  });

  it("a dropdown travels as the page's own option text", () => {
    const step = stepFor(p({ value: "Married / civil union" }), control({ ref: "r1", kind: "select", options: ["Single", "Married / civil union"] }));
    expect(step).toMatchObject({ kind: "option", shape: "select", value: "Married / civil union" });
  });

  it("a radio clicks the option's own input, not the group's first", () => {
    const radio = control({ ref: "r1", kind: "radio", options: ["Yes", "No"], refsByOption: { Yes: "r1", No: "r2" } });
    expect(stepFor(p({ value: "No" }), radio)).toMatchObject({ kind: "option", ref: "r2" });
  });

  it("the owner's own edit travels as a literal", () => {
    expect(stepFor(p({ decision: "edited", value: "typed by hand" }), control({ ref: "r1" }))).toMatchObject({ kind: "value", value: "typed by hand" });
  });

  it("plans only the rows the mode allows", () => {
    const controls = new Map([["r1", control({ ref: "r1" })], ["r2", control({ ref: "r2" })]]);
    const steps = plan("safe", [p({ ref: "r1" }), p({ ref: "r2", status: "unknown", value: undefined })], controls);
    expect(steps.map((s) => s.ref)).toEqual(["r1"]);
  });
});

describe("checking the value actually landed", () => {
  it("accepts a box that reformatted the value", () => {
    expect(landed("6145551234", "(614) 555-1234", "tel")).toBe(true);
    expect(landed("1990-04-17", "04/17/1990", "date")).toBe(true);
    expect(landed("Carter", "carter", "text")).toBe(true);
  });

  it("rejects a box that dropped it, changed it, or vanished", () => {
    expect(landed("Carter", "", "text")).toBe(false);
    expect(landed("Carter", "Smith", "text")).toBe(false);
    expect(landed("Carter", null, "text")).toBe(false);
    expect(landed("6145551234", "614555", "tel")).toBe(false);
  });

  it("turns a silent failure into a row that needs the owner", () => {
    const before: Proposal[] = [{ ref: "r1", controlKey: "c", question: "Phone", kind: "tel", status: "confirmed", value: "6145551234", origin: null, confidence: 1, why: "" }];
    const after = applyVerification(before, { r1: "" }, new Map([["r1", control({ ref: "r1", kind: "tel" })]]), new Set(["r1"]));
    expect(after[0].verified).toBe(false);
    expect(after[0].status).toBe("confirm");
    expect(after[0].verifyNote).toContain("did not keep it");
    expect(summarise(after)).toMatchObject({ filled: 1, verified: 0, failed: 1 });
  });

  it("leaves rows it did not fill untouched", () => {
    const before: Proposal[] = [{ ref: "r1", controlKey: "c", question: "Phone", kind: "tel", status: "unknown", origin: null, confidence: 0, why: "" }];
    expect(applyVerification(before, {}, new Map(), new Set())[0].verified).toBeUndefined();
  });
});

describe("what the site remembers", () => {
  const snapshot = { tabId: "t", url: "u", title: "Apply", controls: [control({ ref: "r1", key: "employerName" })] };
  const log: RunLog = { at: "2026-12-09T00:00:00.000Z", url: "u", mode: "safe", filled: 1, verified: 1, failed: 0, skipped: 0, unanswered: [], corrections: [] };

  it("learns a mapping only from a fill that was verified on the page", () => {
    const verified: Proposal = { ref: "r1", controlKey: "employerName", question: "Company", kind: "text", status: "confirmed", value: "Honey Suite Studios", origin: { kind: "record", key: "jobs.1.employer", label: "x", source: "you", updatedAt: "" }, confidence: 1, why: "", verified: true };
    const failed = { ...verified, verified: false };

    const kept = learnFromRun(emptyForms(), "jobs.example.com/apply", "Apply", snapshot, [verified], log);
    expect(rememberedFor(kept, "jobs.example.com/apply").get("employerName")).toMatchObject({ key: "jobs.1.employer", confirmed: 1 });

    const notKept = learnFromRun(emptyForms(), "jobs.example.com/apply", "Apply", snapshot, [failed], log);
    expect(rememberedFor(notKept, "jobs.example.com/apply").size).toBe(0);
  });

  it("counts up a mapping that keeps working", () => {
    let store = learnFromRun(emptyForms(), "s", "Apply", snapshot, [{ ref: "r1", controlKey: "employerName", question: "C", kind: "text", status: "confirmed", value: "v", origin: { kind: "record", key: "jobs.1.employer", label: "x", source: "you", updatedAt: "" }, confidence: 1, why: "", verified: true }], log);
    store = learnFromRun(store, "s", "Apply", snapshot, [{ ref: "r1", controlKey: "employerName", question: "C", kind: "text", status: "confirmed", value: "v", origin: { kind: "record", key: "jobs.1.employer", label: "x", source: "you", updatedAt: "" }, confidence: 1, why: "", verified: true }], log);
    expect(rememberedFor(store, "s").get("employerName")?.confirmed).toBe(2);
  });

  it("remembers a rejection as 'nothing goes here'", () => {
    const store = learnFromRun(emptyForms(), "s", "Apply", snapshot, [{ ref: "r1", controlKey: "employerName", question: "C", kind: "text", status: "confirmed", value: "v", origin: null, confidence: 1, why: "", decision: "rejected" }], log);
    expect(rememberedFor(store, "s").get("employerName")).toMatchObject({ key: null });
  });

  it("holds no values of the owner's", () => {
    const store = learnFromRun(emptyForms(), "s", "Apply", snapshot, [{ ref: "r1", controlKey: "employerName", question: "C", kind: "text", status: "confirmed", value: "Honey Suite Studios", origin: { kind: "record", key: "jobs.1.employer", label: "x", source: "you", updatedAt: "" }, confidence: 1, why: "", verified: true }], log);
    expect(JSON.stringify(store)).not.toContain("Honey Suite Studios");
  });

  it("says what is new on a form it has seen before", () => {
    // The first run must have SEEN the box for it not to count as new.
    const store = learnFromRun(emptyForms(), "s", "Apply", snapshot, [], log);
    expect(store.sites.s.signature).toBe("employerName");
    const grown = { ...snapshot, controls: [control({ ref: "r1", key: "employerName" }), control({ ref: "r2", key: "newBox", label: "Shift preference" })] };
    expect(changedSince(store, "s", grown)).toMatchObject({ seenBefore: true, changed: true, newControls: ["Shift preference"] });
    expect(changedSince(emptyForms(), "s", grown).seenBefore).toBe(false);
  });
});

describe("offering to keep what the owner typed", () => {
  const typed = (over: Partial<Proposal>): Proposal => ({ ref: "r1", controlKey: "c", question: "County", kind: "text", status: "confirm", value: "Franklin", origin: null, confidence: 1, why: "", decision: "edited", ...over });

  it("offers nothing for a row that came out of a store", () => {
    expect(offersFrom([{ ...typed({}), decision: undefined }], record(), nodes)).toHaveLength(0);
  });

  it("offers a Record field when the box mapped to one", () => {
    const [offer] = offersFrom([typed({ recordKey: "county" })], record(), nodes);
    expect(offer.target).toEqual({ kind: "field", key: "county", label: "County" });
    expect(offer.value).toBe("Franklin");
  });

  it("gathers a whole job into one offer instead of four", () => {
    const offers = offersFrom([
      typed({ ref: "r1", recordKey: "jobs.employer", value: "New Co", question: "Employer" }),
      typed({ ref: "r2", recordKey: "jobs.title", value: "Packer", question: "Title" }),
      typed({ ref: "r3", recordKey: "jobs.start", value: "2025-02-01", question: "Started" }),
    ], record(), nodes);
    expect(offers).toHaveLength(1);
    expect(offers[0].target).toMatchObject({ kind: "entry", groupId: "jobs", values: { employer: "New Co", title: "Packer", start: "2025-02-01" } });
    expect(offers[0].preview).toBe("Packer — New Co");
  });

  it("flags a conflict instead of quietly replacing what is on file", () => {
    const [offer] = offersFrom([typed({ recordKey: "legal_last", value: "Smith", question: "Last name" })], record(), nodes);
    expect(offer.conflict).toMatchObject({ value: "Carter" });
  });

  it("files an answer that fits no catalogue field as a Profile fact", () => {
    const [offer] = offersFrom([typed({ question: "How did you hear about us?", value: "A friend" })], record(), nodes);
    expect(offer.target).toMatchObject({ kind: "profile", path: ["Questions asked of you"], label: "How did you hear about us?" });
  });

  it("never offers a sensitive answer, and never drafts a credential", () => {
    expect(offersFrom([typed({ status: "sensitive", recordKey: "ssn", value: "123-45-6789" })], record(), nodes)).toHaveLength(0);
    expect(asDraft({ id: "o", refs: [], question: "Door code", value: "4821", preview: "Door code: 4821", target: { kind: "profile", path: ["x"], label: "Door code" } })).toBeNull();
  });

  it("writes an approved offer as the owner's own, not a Jarvis draft", () => {
    const after = applyToRecord(record(), { id: "o", refs: [], question: "County", value: "Franklin", preview: "County: Franklin", target: { kind: "field", key: "county", label: "County" } }, "2026-12-09T00:00:00.000Z");
    expect(after.fields.county).toMatchObject({ value: "Franklin", source: "you" });
  });

  it("appends a new group entry rather than replacing the existing ones", () => {
    const after = applyToRecord(record(), { id: "o", refs: [], question: "", value: "x", preview: "x", target: { kind: "entry", groupId: "jobs", label: "Work history", values: { employer: "New Co", ssn: "nope" } } }, "2026-12-09T00:00:00.000Z");
    expect(after.groups.jobs).toHaveLength(3);
    expect(after.groups.jobs[2].values).toEqual({ employer: "New Co" });
  });

  it("finds a disagreement between the two stores without a form involved", () => {
    const clashes = standingConflicts(record(), nodes, ["email", "legal_last"]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0].key).toBe("email");
    expect(clashes[0].values).toHaveLength(2);
  });
});

describe("the offer list handed to the matcher", () => {
  it("holds every filled non-sensitive key, flat and grouped, and no values", () => {
    const keys = filledKeys(record());
    expect(keys.has("legal_last")).toBe(true);
    expect(keys.has("jobs.employer")).toBe(true);
    expect(keys.has("ssn")).toBe(false);
    expect(keys.has("county")).toBe(false);
    expect(JSON.stringify(offerList(record()))).not.toContain("Carter");
  });
});

// ---------------------------------------------------------------------------
// The Profiles board — where a business's own details actually live.
//
// The tree is the owner's record; the board is the web of people and
// businesses around them, and `capture` files anything belonging to a named
// business there. Before this pass a business registration form could reach
// the owner's personal details and none of the company's, which is the exact
// mix-up the owner asked never to happen.
// ---------------------------------------------------------------------------

describe("fromProfilesBoard", () => {
  const board = (over: Partial<ProfilesData> = {}): ProfilesData => ({
    version: 1,
    nodes: {},
    memory: [],
    log: [],
    examples: false,
    settings: { mask: true, brain: "auto" },
    ...over,
  });

  const node = (
    id: string,
    name: string,
    kind: "person" | "thing",
    items: Partial<Item>[],
    over: Partial<ProfileNode> = {},
  ): ProfileNode => ({
    id,
    name,
    kind,
    label: kind === "person" ? "Person" : "Business",
    sub: "",
    children: [],
    links: [],
    media: [],
    sections: [
      {
        id: `${id}-s`,
        title: "Details",
        items: items.map((it, i) => ({ id: `${id}-i${i}`, k: "", v: "", ...it })) as Item[],
      },
    ],
    ...over,
  });

  const control = (label: string): FormControl => ({
    ref: "r1",
    key: label.toLowerCase().replace(/\s+/g, "_"),
    label,
    kind: "text",
    filled: false,
    preview: "",
    secret: false,
  });

  const withNode = (n: ProfileNode) => board({ nodes: { [n.id]: n } });

  it("finds a business detail the Life Record has no key for", () => {
    const data = withNode(node("b1", "Honey Suite Studios", "thing", [{ k: "EIN", v: "88-1234567" }]));
    const found = fromProfilesBoard(control("EIN"), data);
    expect(found).toHaveLength(1);
    expect(found[0].value).toBe("88-1234567");
  });

  it("says whose profile it came from, and that it is a business", () => {
    const data = withNode(node("b1", "Honey Suite Studios", "thing", [{ k: "Trading name", v: "Honey Suite" }]));
    const origin = fromProfilesBoard(control("Trading name"), data)[0].origin;
    expect(origin.kind).toBe("profiles");
    if (origin.kind !== "profiles") throw new Error("wrong origin");
    expect(origin.profileName).toBe("Honey Suite Studios");
    expect(origin.profileKind).toBe("business");
    expect(origin.path).toBe("Honey Suite Studios › Details");
  });

  it("never hands over a secret row", () => {
    const data = withNode(node("b1", "Acme", "thing", [{ k: "Gate code", v: "4821", secret: true }]));
    expect(fromProfilesBoard(control("Gate code"), data)).toEqual([]);
  });

  it("never hands over a row marked never-to-a-prompt", () => {
    // `noAi` is the board's own "never put this in any prompt" marker, set on
    // imported passwords and anything the Life record called sensitive.
    const data = withNode(node("p1", "Osh", "person", [{ k: "Member ID", v: "A123456", noAi: true }]));
    expect(fromProfilesBoard(control("Member ID"), data)).toEqual([]);
  });

  it("ignores a profile the owner hid, which Jarvis must never search", () => {
    const data = withNode(node("p1", "Someone", "person", [{ k: "Phone", v: "555-0100" }], { hidden: true }));
    expect(fromProfilesBoard(control("Phone"), data)).toEqual([]);
  });

  it("ignores an archived profile", () => {
    const data = withNode(node("b1", "Old Co", "thing", [{ k: "EIN", v: "11-1111111" }], { archived: true }));
    expect(fromProfilesBoard(control("EIN"), data)).toEqual([]);
  });

  it("will not loosely match a different label", () => {
    // "School" on a child's profile must never answer "Old school name".
    const data = withNode(node("p1", "My son", "person", [{ k: "School", v: "Lincoln Elementary" }]));
    expect(fromProfilesBoard(control("Old school name"), data)).toEqual([]);
  });

  it("skips an empty value rather than filling a box with nothing", () => {
    const data = withNode(node("b1", "Acme", "thing", [{ k: "EIN", v: "   " }]));
    expect(fromProfilesBoard(control("EIN"), data)).toEqual([]);
  });

  it("holds nothing when there is no board at all", () => {
    expect(fromProfilesBoard(control("EIN"), null)).toEqual([]);
    expect(fromProfilesBoard(control("EIN"), board())).toEqual([]);
  });
});

describe("resolve reaches the board when nothing else placed the box", () => {
  it("answers a business box from the business's own profile", () => {
    const data: ProfilesData = {
      version: 1,
      nodes: {
        b1: {
          id: "b1",
          name: "Honey Suite Studios",
          kind: "thing",
          label: "Business",
          sub: "",
          children: [],
          links: [],
          media: [],
          sections: [{ id: "s", title: "Details", items: [{ id: "i", k: "Registered address", v: "12 Mill St, Dayton OH" }] }],
        },
      },
      memory: [],
      log: [],
      examples: false,
      settings: { mask: true, brain: "auto" },
    };

    const out = resolve({
      control: { ref: "r1", key: "registered_address", label: "Registered address", kind: "text", filled: false, preview: "", secret: false },
      match: { ref: "r1", controlKey: "registered_address", key: null, confidence: 0, how: "none", why: "no catalogue key" },
      record: null,
      nodes: [],
      board: data,
    });

    expect(out.value).toBe("12 Mill St, Dayton OH");
    expect(out.status).not.toBe("unknown");
    expect(out.origin?.kind).toBe("profiles");
  });

  // The hole found on the live page: the catalogue DOES name boxes like City
  // and Email, so `match.key` was set; the Record was empty; and the old code
  // stopped at the Profile tree. The panel said "nothing on file" while the
  // answer sat on the profile card the owner had just picked.
  it("answers a catalogued box the Record cannot, from the board", () => {
    const data: ProfilesData = {
      version: 1,
      nodes: {
        me: {
          id: "me",
          name: "My Profile",
          kind: "person",
          label: "You",
          sub: "",
          children: [],
          links: [],
          media: [],
          sections: [{ id: "s", title: "Personal information", items: [{ id: "i", k: "City", v: "Dayton" }] }],
        },
      },
      memory: [],
      log: [],
      examples: false,
      settings: { mask: true, brain: "auto" },
    };

    const out = resolve({
      control: { ref: "r1", key: "city", label: "City", kind: "text", filled: false, preview: "", secret: false },
      match: { ref: "r1", controlKey: "city", key: "city", confidence: 0.8, how: "label", why: "the catalogue named it from the label" },
      record: null,
      nodes: [],
      board: data,
      reach: ["me"],
    });

    expect(out.value).toBe("Dayton");
    expect(out.status).not.toBe("unknown");
    expect(out.origin?.kind).toBe("profiles");
  });

  // Scope still wins: a catalogued box must not reach past the picked profile.
  it("leaves a catalogued box unknown when the only answer is out of scope", () => {
    const data: ProfilesData = {
      version: 1,
      nodes: {
        other: {
          id: "other",
          name: "Honey Suite Studios",
          kind: "thing",
          label: "Business",
          sub: "",
          children: [],
          links: [],
          media: [],
          sections: [{ id: "s", title: "Details", items: [{ id: "i", k: "City", v: "Cincinnati" }] }],
        },
      },
      memory: [],
      log: [],
      examples: false,
      settings: { mask: true, brain: "auto" },
    };

    const out = resolve({
      control: { ref: "r1", key: "city", label: "City", kind: "text", filled: false, preview: "", secret: false },
      match: { ref: "r1", controlKey: "city", key: "city", confidence: 0.8, how: "label", why: "the catalogue named it from the label" },
      record: null,
      nodes: [],
      board: data,
      reach: ["me"],
    });

    expect(out.status).toBe("unknown");
  });

  it("still says it does not know, rather than guessing, with an empty board", () => {
    const out = resolve({
      control: { ref: "r1", key: "registered_address", label: "Registered address", kind: "text", filled: false, preview: "", secret: false },
      match: { ref: "r1", controlKey: "registered_address", key: null, confidence: 0, how: "none", why: "no catalogue key" },
      record: null,
      nodes: [],
      board: null,
    });
    expect(out.status).toBe("unknown");
  });
});

// ---------------------------------------------------------------------------
// How sure, in words
//
// The number was computed on every row from the start and shown on none of
// them. These hold the words to the bands `statusFrom` already uses, so a row
// can never say "confirmed" beside a badge that says Jarvis is guessing.
// ---------------------------------------------------------------------------

describe("sureness", () => {
  it("calls an exact match to a confirmed value certain", () => {
    const s = sureness(1);
    expect(s.label).toBe("Certain");
    expect(s.pct).toBe(100);
  });

  it("matches statusFrom's bands, so the badge and the pill never disagree", () => {
    // statusFrom: >= 0.9 confirmed, >= 0.7 likely, below that confirm.
    expect(sureness(0.9).label).toBe("Certain");
    expect(sureness(0.89).label).toBe("Fairly sure");
    expect(sureness(0.7).label).toBe("Fairly sure");
    expect(sureness(0.69).label).toBe("A guess");
    expect(sureness(0.5).label).toBe("A guess");
    expect(sureness(0.49).label).toBe("Barely a guess");
  });

  it("says a value Jarvis has not had confirmed needs a look, however well it matched", () => {
    const s = sureness(1, false);
    expect(s.label).toBe("Needs a look");
    // The number still reflects the match, so it is not misreported as weak.
    expect(s.pct).toBe(100);
    expect(s.why).toMatch(/not confirmed/);
  });

  it("never reports a percentage outside 0-100, whatever it is handed", () => {
    expect(sureness(4).pct).toBe(100);
    expect(sureness(-2).pct).toBe(0);
    expect(sureness(Number.NaN).pct).toBe(0);
  });

  it("always gives a reason, so the badge can explain itself on hover", () => {
    for (const c of [0, 0.3, 0.55, 0.75, 0.95, 1]) {
      expect(sureness(c).why.length).toBeGreaterThan(20);
    }
  });
});
