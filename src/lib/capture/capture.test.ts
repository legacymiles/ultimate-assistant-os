import { describe, expect, it } from "vitest";
import { coerceFacts } from "./detect";
import { judge, judgeAll, sameBy } from "./verdict";
import { foldIntoAccount, planActions, planDrafts } from "./apply";
import { closeBatch, mergeInbox, nextBatch, queueBatch } from "./store";
import { emptyCaptureStore, type CaptureBatch, type CapturedFact } from "./types";
import { applyDrafts, emptyStore } from "@/lib/profile/model";
import type { Node } from "@/lib/profile/types";
import type { Profile, ProfileAccount } from "@/lib/recall/types";

// --- fixtures ---------------------------------------------------------------

const node = (id: string, name: string, parentId: string | null, fields: [string, string][] = [], pack = ""): Node => ({
  id,
  parentId,
  name,
  pack,
  icon: "Folder",
  fields: fields.map(([label, value], i) => ({
    id: `${id}-f${i}`,
    label,
    kind: "text" as const,
    value,
    source: "you" as const,
    confirmed: true,
    updatedAt: "2026-12-01",
  })),
  notes: "",
  createdAt: "2026-12-01",
  updatedAt: "2026-12-01",
});

const account = (over: Partial<ProfileAccount> = {}): ProfileAccount => ({
  id: "acc-1",
  label: "SimpleFIN Bridge",
  provider: "SimpleFIN",
  kind: "subscription",
  createdAt: "2026-12-08",
  updatedAt: "2026-12-08",
  ...over,
});

const profile = (over: Partial<Profile> = {}): Profile => ({
  id: "p-osh",
  kind: "person",
  displayName: "Osh",
  folderId: "f-1",
  fields: [],
  accounts: [],
  tags: [],
  createdAt: "2026-12-01",
  updatedAt: "2026-12-01",
  ...over,
});

const fact = (over: Partial<CapturedFact> = {}): CapturedFact => ({
  id: "cf-1",
  op: "set",
  target: {
    surface: "person",
    displayName: "Osh",
    kind: "person",
    account: { label: "SimpleFIN Bridge", provider: "SimpleFIN", kind: "subscription", url: "https://beta-bridge.simplefin.org/" },
  },
  label: "Price",
  value: "$15/yr",
  kind: "money",
  quote: "i paid for a subscription on beta-bridge.simplefin.org",
  verdict: "new",
  chosen: true,
  ...over,
});

const state = (over: Partial<Parameters<typeof judge>[1]> = {}) => ({
  nodes: [] as Node[],
  profiles: [] as Profile[],
  folderNames: [] as string[],
  ...over,
});

// --- the guarantee ----------------------------------------------------------

describe("coerceFacts — a credential has nowhere to land", () => {
  it("drops a fact whose label is a credential", () => {
    const out = coerceFacts({
      facts: [{ op: "set", surface: "person", displayName: "Osh", kind: "person", label: "Password", value: "hunter2", valueKind: "text" }],
    });
    expect(out.facts).toHaveLength(0);
  });

  it("drops a credential hidden under an innocent label", () => {
    const out = coerceFacts({
      facts: [{ op: "set", surface: "person", displayName: "Osh", kind: "person", label: "Note", value: "the api key is sk-live-abc", valueKind: "text" }],
    });
    expect(out.facts).toHaveLength(0);
  });

  it("drops a card number however it is labelled", () => {
    const out = coerceFacts({
      facts: [{ op: "set", surface: "profile", path: ["Money"], pack: "card", label: "Card", value: "4111 1111 1111 1111", valueKind: "text" }],
    });
    expect(out.facts).toHaveLength(0);
  });

  it("keeps an email login, which identifies rather than authenticates", () => {
    const out = coerceFacts({
      facts: [{
        op: "set", surface: "person", displayName: "Osh", kind: "person",
        account: { label: "SimpleFIN", login: "me@example.com", password: "hunter2" },
        label: "Site", value: "https://beta-bridge.simplefin.org/", valueKind: "url",
      }],
    });
    expect(out.facts).toHaveLength(1);
    const target = out.facts[0].target as Extract<CapturedFact["target"], { surface: "person" }>;
    expect(target.account?.login).toBe("me@example.com");
    // There is no password field on the target at all, by construction.
    expect(JSON.stringify(out.facts[0])).not.toContain("hunter2");
  });
});

describe("coerceFacts — nothing the model invented survives", () => {
  it("never creates a root that does not exist, and never loses the fact either", () => {
    // Changed deliberately on 2026-12-11. This used to drop the fact, which is
    // how "I told it my cat is called Lucky and it didn't save my cat" happened:
    // the model proposed a sensible path under a root we do not have, and the
    // whole answer vanished without a word. Both halves matter now - the
    // owner's seven roots are still untouchable, AND what they said survives,
    // as a folder they can see and tick.
    const out = coerceFacts({ facts: [{ surface: "profile", path: ["Pets"], label: "Cat", value: "Lucky" }] });
    expect(out.facts).toHaveLength(1);
    expect(out.facts[0].target).toEqual({ surface: "folder", path: ["Pets"] });
    expect(out.facts[0].value).toBe("Lucky");
  });

  it("keeps a deep off-root path as a folder, trimmed to a folder's depth", () => {
    const out = coerceFacts({
      facts: [{ surface: "profile", path: ["Spaceships", "Fleet", "Engines", "Spare"], label: "A", value: "B" }],
    });
    expect(out.facts[0].target).toEqual({ surface: "folder", path: ["Spaceships", "Fleet", "Engines"] });
  });

  it("blanks a pack id that does not exist", () => {
    const out = coerceFacts({ facts: [{ surface: "profile", path: ["Money", "Bills"], pack: "nonsense", label: "A", value: "B" }] });
    expect(out.facts).toHaveLength(1);
    expect((out.facts[0].target as { pack: string }).pack).toBe("");
  });

  it("refuses a surface it does not have", () => {
    const out = coerceFacts({ facts: [{ surface: "calendar", label: "A", value: "B" }] });
    expect(out.facts).toHaveLength(0);
  });

  it("survives junk", () => {
    expect(coerceFacts(null).facts).toHaveLength(0);
    expect(coerceFacts({ facts: "nope" }).facts).toHaveLength(0);
  });
});

// --- verdicts ---------------------------------------------------------------

describe("verdicts — the popup only asks about what it does not know", () => {
  it("a person nobody has is new", () => {
    expect(judge(fact(), state()).verdict).toBe("new");
  });

  it("a new account on a person already on file only ADDS", () => {
    const out = judge(fact(), state({ profiles: [profile()] }));
    expect(out.verdict).toBe("adds");
    expect(out.chosen).toBe(true);
  });

  it("the same price twice is already known", () => {
    const out = judge(fact(), state({ profiles: [profile({ accounts: [account({ value: "15", currency: "USD" })] })] }));
    expect(out.verdict).toBe("same");
    expect(out.chosen).toBe(false);
  });

  it("a different price is a conflict and is never pre-ticked", () => {
    const out = judge(fact({ value: "$19/yr" }), state({ profiles: [profile({ accounts: [account({ value: "15" })] })] }));
    expect(out.verdict).toBe("conflict");
    expect(out.current).toBe("15");
    expect(out.chosen).toBe(false);
  });

  it("matches an account on its provider, so one subscription is not two", () => {
    const only = fact({
      target: { surface: "person", displayName: "Osh", kind: "person", account: { label: "SimpleFIN yearly", provider: "SimpleFIN" } },
      value: "$15",
    });
    const out = judge(only, state({ profiles: [profile({ accounts: [account({ value: "15" })] })] }));
    expect(out.verdict).toBe("same");
  });

  it("reads a field already in the Profile tree", () => {
    const nodes = [node("n1", "Money", null), node("n2", "Subscriptions", "n1", [["Price", "$15/yr"]])];
    const f = fact({ target: { surface: "profile", path: ["Money", "Subscriptions"], pack: "" }, value: "15 USD per year" });
    expect(judge(f, state({ nodes })).verdict).toBe("same");
  });

  it("a folder note can never contradict anything", () => {
    const f = fact({ target: { surface: "folder", path: ["Bills"] } });
    expect(judge(f, state({ folderNames: ["Bills"] })).verdict).toBe("adds");
    expect(judge(f, state()).verdict).toBe("new");
  });

  it("ending something is additive, never a conflict", () => {
    const f = fact({ op: "end", kind: "date", value: "2026-12-08" });
    const out = judge(f, state({ profiles: [profile({ accounts: [account({ value: "15" })] })] }));
    expect(out.verdict).toBe("adds");
    expect(out.chosen).toBe(true);
  });
});

describe("normalisation — one fact is not two", () => {
  it("reads prices the same whatever the punctuation", () => {
    expect(sameBy("money", "$15/yr", "15 USD per year")).toBe(true);
    expect(sameBy("money", "$15", "$19")).toBe(false);
  });

  it("ignores a scheme and a trailing slash on a site", () => {
    expect(sameBy("url", "https://beta-bridge.simplefin.org/", "beta-bridge.simplefin.org")).toBe(true);
  });

  it("reads dates the same whatever the format", () => {
    expect(sameBy("date", "2026-12-08", "8 December 2026")).toBe(true);
  });

  it("refuses to decide an ambiguous date, so a wrong renewal is asked about", () => {
    expect(sameBy("date", "03/04/2027", "04/03/2027")).toBe(false);
  });
});

describe("judgeAll — the order the owner reads in", () => {
  it("puts conflicts first and hides what is already known", () => {
    const nodes = [node("n1", "Money", null), node("n2", "Subs", "n1", [["Price", "$15"]])];
    const known = fact({ id: "a", target: { surface: "profile", path: ["Money", "Subs"], pack: "" }, value: "$15" });
    const clash = fact({ id: "b", target: { surface: "profile", path: ["Money", "Subs"], pack: "" }, value: "$19" , label: "Price" });
    const fresh = fact({ id: "c" });

    const out = judgeAll([known, clash, fresh], state({ nodes }));
    expect(out.facts.map((f) => f.id)).toEqual(["b", "c"]);
    expect(out.knownCount).toBe(1);
  });
});

// --- planning ---------------------------------------------------------------

describe("planActions — grouping is the whole job", () => {
  it("two facts about one new person are ONE profile", () => {
    const price = fact({ id: "a" });
    const renews = fact({ id: "b", label: "Renewal date", value: "2027-12-08", kind: "date" });
    const actions = planActions([price, renews], [], "2026-12-08");
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe("create_profile");
    const created = actions[0] as Extract<typeof actions[number], { type: "create_profile" }>;
    // One account, carrying both the price and the renewal date.
    expect(created.accounts).toHaveLength(1);
    expect(created.accounts?.[0].value).toBe("$15/yr");
    expect(created.accounts?.[0].renewalDate).toBe("2027-12-08");
  });

  it("adds one account to a person already on file, not two", () => {
    const price = fact({ id: "a" });
    const renews = fact({ id: "b", label: "Renewal date", value: "2027-12-08", kind: "date" });
    const actions = planActions([price, renews], [profile()], "2026-12-08");
    expect(actions.filter((a) => a.type === "add_profile_account")).toHaveLength(1);
  });

  it("corrects an account that exists instead of duplicating it", () => {
    const actions = planActions(
      [fact({ value: "$19/yr", verdict: "conflict" })],
      [profile({ accounts: [account({ value: "15" })] })],
      "2026-12-08",
    );
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe("update_profile_account");
    const patch = (actions[0] as Extract<typeof actions[number], { type: "update_profile_account" }>).patch;
    expect(patch.value).toBe("$19/yr");
  });

  it("a cancellation closes the account rather than deleting it", () => {
    const actions = planActions(
      [fact({ op: "end", kind: "date", value: "2026-12-08" })],
      [profile({ accounts: [account()] })],
      "2026-12-08",
    );
    expect(actions[0]).toEqual({
      type: "close_profile_account",
      profileId: "p-osh",
      accountId: "acc-1",
      closedDate: "2026-12-08",
    });
  });

  it("a cancellation of something never on file is recorded, not invented", () => {
    const actions = planActions([fact({ op: "end", kind: "date", value: "2026-12-08" })], [profile()], "2026-12-08");
    expect(actions[0].type).toBe("update_profile_field");
  });

  it("a folder fact becomes a note with the owner's own words", () => {
    const actions = planActions([fact({ target: { surface: "folder", path: ["Bills"] } })], [], "2026-12-08");
    expect(actions[0].type).toBe("create_note");
    const note = actions[0] as Extract<typeof actions[number], { type: "create_note" }>;
    expect(note.path).toEqual(["Bills"]);
    expect(note.body).toContain("beta-bridge");
  });
});

describe("foldIntoAccount — an edit in the popup lands where it belongs", () => {
  const spec = { label: "SimpleFIN Bridge" };

  it("a corrected price becomes the account value", () => {
    expect(foldIntoAccount(spec, fact({ value: "$18/yr" })).value).toBe("$18/yr");
  });

  it("a renewal date is a renewal, not an opening", () => {
    const out = foldIntoAccount(spec, fact({ label: "Renewal date", kind: "date", value: "2027-12-08" }));
    expect(out.renewalDate).toBe("2027-12-08");
    expect(out.openedDate).toBeUndefined();
  });

  it("the day it started is an opening", () => {
    const out = foldIntoAccount(spec, fact({ label: "Started", kind: "date", value: "2026-12-08" }));
    expect(out.openedDate).toBe("2026-12-08");
  });

  it("keeps a detail it has no field for rather than dropping it", () => {
    const out = foldIntoAccount(spec, fact({ label: "Plan", kind: "text", value: "Personal" }));
    expect(out.notes).toContain("Plan: Personal");
  });
});

describe("planDrafts — one draft per destination", () => {
  it("groups three facts about one folder into one draft", () => {
    const base = { surface: "profile" as const, path: ["Money", "Subscriptions"], pack: "bill" };
    const drafts = planDrafts([
      fact({ id: "a", target: base, label: "Price", value: "$15" }),
      fact({ id: "b", target: base, label: "Site", value: "simplefin.org" }),
      fact({ id: "c", target: base, label: "Renews", value: "2027-12-08" }),
    ]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].fields).toHaveLength(3);
  });

  it("marks an ended fact as ended instead of overwriting the value", () => {
    const drafts = planDrafts([
      fact({ op: "end", target: { surface: "profile", path: ["Money", "Subs"], pack: "" }, label: "Adobe", value: "2026-12-08" }),
    ]);
    expect(drafts[0].fields[0].label).toBe("Adobe ended");
  });
});

// --- the queue --------------------------------------------------------------

describe("the pending queue", () => {
  const batch = (over: Partial<CaptureBatch> = {}): CaptureBatch => ({
    id: "b1",
    at: "2026-12-08T18:00:00Z",
    source: { kind: "jarvis-chat", label: "this conversation", ref: "conv-1" },
    facts: [fact()],
    knownCount: 0,
    ...over,
  });

  it("never queues an empty popup, but remembers it looked", () => {
    const out = queueBatch(emptyCaptureStore(), batch({ facts: [] }));
    expect(out.pending).toHaveLength(0);
    expect(out.seen).toContain("conv-1");
  });

  it("re-reading one conversation refreshes the question instead of asking twice", () => {
    let store = queueBatch(emptyCaptureStore(), batch());
    store = queueBatch(store, batch({ id: "b2" }));
    expect(store.pending).toHaveLength(1);
    expect(store.pending[0].id).toBe("b2");
  });

  it("shows the oldest first, so nothing waits behind a new arrival", () => {
    let store = queueBatch(emptyCaptureStore(), batch({ id: "new", at: "2026-12-08T19:00:00Z", source: { kind: "jarvis-chat", label: "x", ref: "r2" } }));
    store = queueBatch(store, batch({ id: "old", at: "2026-12-08T09:00:00Z", source: { kind: "jarvis-chat", label: "y", ref: "r3" } }));
    expect(nextBatch(store)?.id).toBe("old");
  });

  it("answering a batch removes it", () => {
    const store = closeBatch(queueBatch(emptyCaptureStore(), batch()), "b1");
    expect(store.pending).toHaveLength(0);
  });

  it("skips an inbox batch the owner has already answered", () => {
    const answered = { ...emptyCaptureStore(), seen: ["conv-1"] };
    expect(mergeInbox(answered, [batch()]).pending).toHaveLength(0);
  });

  it("takes an inbox batch it has not seen", () => {
    expect(mergeInbox(emptyCaptureStore(), [batch()]).pending).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Who a saved value belongs to.
//
// A fact NOTICED in passing is a guess until the owner agrees — it lands
// "ai", unconfirmed, and waits in the confirm queue. A fact the owner typed
// as an interview answer and then ticked on a card is theirs, and treating it
// as a guess costs twice: it goes back round the confirm queue, and AutoFill
// reads `source: "ai" && !confirmed` as ungrounded and refuses to fill it.
// ---------------------------------------------------------------------------

describe("the source a confirmed fact is written under", () => {
  const fact: CapturedFact = {
    id: "f1",
    op: "set",
    target: { surface: "profile", path: ["Me", "Vehicles"], pack: "" },
    label: "Vehicle",
    value: "2019 Ford Transit van",
    kind: "text",
    quote: "i drive a 2019 transit",
    verdict: "new",
    chosen: true,
  };

  it("defaults to a guess, so a passing mention still gets reviewed", () => {
    expect(planDrafts([fact])[0].fields[0].source).toBe("ai");
  });

  it("is the owner's own when they answered and ticked it", () => {
    expect(planDrafts([fact], "you")[0].fields[0].source).toBe("you");
  });
});

describe("provenance reaches the written field", () => {
  const fact: CapturedFact = {
    id: "f2",
    op: "set",
    target: { surface: "profile", path: ["Me", "Vehicles"], pack: "" },
    label: "Vehicle",
    value: "2019 Ford Transit van",
    kind: "text",
    quote: "",
    verdict: "new",
    chosen: true,
  };

  const write = (source: "ai" | "you") =>
    applyDrafts(emptyStore(), planDrafts([fact], source), "Interview, 9 Dec 2026")
      .store.nodes.flatMap((n) => n.fields)
      .find((f) => f.value.includes("Transit"));

  it("records WHERE a value came from, which `source` alone cannot say", () => {
    expect(write("you")?.via).toBe("Interview, 9 Dec 2026");
  });

  it("stamps verifiedAt only on a value the owner stood behind", () => {
    expect(write("you")?.confirmed).toBe(true);
    expect(write("you")?.verifiedAt).toBeTruthy();
  });

  it("never claims an AI guess was verified", () => {
    expect(write("ai")?.confirmed).toBe(false);
    expect(write("ai")?.verifiedAt).toBeUndefined();
    // It still records where it came from — that is the point of `via`.
    expect(write("ai")?.via).toBe("Interview, 9 Dec 2026");
  });
});
