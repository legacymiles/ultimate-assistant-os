import { describe, expect, it } from "vitest";
import {
  addressesIn,
  cleanAddress,
  dedupeKey,
  desk,
  deskCounts,
  draftMail,
  findMail,
  guessPurpose,
  isAddress,
  isCustomDomain,
  mailIssues,
  mailScore,
  providerOf,
  resolveMail,
  routeFor,
} from "./mail";
import type { Mailbox, PurposeId } from "./types";

function box(partial: Partial<Mailbox> & { address: string }): Mailbox {
  return {
    id: partial.id ?? `mail-${partial.address}`,
    label: partial.label ?? partial.address,
    purpose: partial.purpose ?? "unsorted",
    role: partial.role ?? "primary",
    takes: partial.takes ?? [],
    avoid: partial.avoid ?? [],
    logins: partial.logins ?? [],
    spam: partial.spam ?? { load: "some", unsubscribe: [], allow: [], filters: [] },
    status: partial.status ?? "active",
    addedAt: partial.addedAt ?? "2026-12-30",
    ...partial,
  };
}

describe("addresses", () => {
  it("cleans a display name, angle brackets and case off an address", () => {
    expect(cleanAddress("  Food Channel <FoodTV@Gmail.com> ")).toBe("foodtv@gmail.com");
    expect(cleanAddress("mailto:me@me.com")).toBe("me@me.com");
  });

  it("knows an address from a word", () => {
    expect(isAddress("a@b.co")).toBe(true);
    expect(isAddress("not an email")).toBe(false);
    expect(isAddress("no@domain")).toBe(false);
  });

  it("names the provider, and spots a custom domain", () => {
    expect(providerOf("x@gmail.com")).toBe("Gmail");
    expect(providerOf("x@hotmail.co.uk")).toBe("Outlook");
    expect(providerOf("x@northsideprints.com")).toBe("northsideprints.com");
    expect(isCustomDomain("x@northsideprints.com")).toBe(true);
    expect(isCustomDomain("x@gmail.com")).toBe(false);
  });

  it("treats gmail dots and +tags as the SAME inbox", () => {
    expect(dedupeKey("food.channel+yt@gmail.com")).toBe(dedupeKey("foodchannel@gmail.com"));
    // Only Gmail ignores dots — elsewhere they are different addresses.
    expect(dedupeKey("a.b@proton.me")).not.toBe(dedupeKey("ab@proton.me"));
    expect(dedupeKey("a+tag@proton.me")).toBe(dedupeKey("a@proton.me"));
  });

  it("pulls every address out of pasted text, deduped and in order", () => {
    const text = `my emails:
      personal: Joshua@gmail.com
      business - info@northsideprints.com,
      spam one: junkdrawer@gmail.com.
      again: joshua@gmail.com`;
    expect(addressesIn(text)).toEqual(["joshua@gmail.com", "info@northsideprints.com", "junkdrawer@gmail.com"]);
  });
});

describe("guessing what an address is for", () => {
  const cases: [string, string, PurposeId][] = [
    ["foodchannel@gmail.com", "", "channel"],
    ["joshtradingfx@gmail.com", "", "trading"],
    ["josh.banking@proton.me", "", "banking"],
    ["storagedump2@gmail.com", "", "storage"],
    ["junkdrawer@gmail.com", "", "spam"],
    ["info@northsideprints.com", "", "business"],
    ["whatever42@gmail.com", "Food channel email", "channel"],
    ["x9f2@gmail.com", "", "unsorted"],
  ];
  for (const [address, label, want] of cases) {
    it(`${address || label} → ${want}`, () => {
      expect(guessPurpose(address, label)).toBe(want);
    });
  }

  it("is unsorted rather than wrong when two purposes tie", () => {
    expect(guessPurpose("legal.social@gmail.com")).toBe("unsorted");
    // And a stem does not get to vote twice: "bank" inside "banking" used to
    // hand banking a win over an equally-named trading.
    expect(guessPurpose("bankingtrading@gmail.com")).toBe("unsorted");
  });

  it("drafts a box with the rules of the purpose it guessed", () => {
    const d = draftMail("foodchannel@gmail.com", "Food channel email");
    expect(d.purpose).toBe("channel");
    expect(d.takes.length).toBeGreaterThan(0);
    expect(d.avoid.join(" ")).toMatch(/banking/i);
    expect(d.label).toBe("Food channel email");
    expect(draftMail("x9f2@gmail.com").label).toBe("x9f2");
  });
});

describe("finding a box the way the owner named it", () => {
  const boxes = [box({ id: "m1", address: "foodchannel@gmail.com", label: "Food channel email", purpose: "channel" }), box({ id: "m2", address: "josh@gmail.com", label: "Personal" })];

  it("finds by id, by address however typed, and by label", () => {
    expect(findMail(boxes, "Food.Channel+yt@GMAIL.com")?.id).toBe("m1");
    expect(resolveMail(boxes, "m2")?.id).toBe("m2");
    expect(resolveMail(boxes, "#m2")?.id).toBe("m2");
    expect(resolveMail(boxes, "food channel email")?.id).toBe("m1");
    expect(resolveMail(boxes, "food")?.id).toBe("m1");
    expect(resolveMail(boxes, "nothing like this")).toBeUndefined();
  });
});

describe("the desk", () => {
  const boxes = [
    box({ id: "m1", address: "josh@gmail.com", purpose: "personal", label: "Personal" }),
    box({ id: "m2", address: "info@northsideprints.com", purpose: "business", label: "Northside" }),
    box({ id: "m3", address: "x9f2@gmail.com", label: "No idea" }),
    box({ id: "m4", address: "old@gmail.com", purpose: "personal", status: "retired", label: "Old" }),
  ];

  it("groups by purpose and pulls the unsorted ones to the front", () => {
    const g = desk(boxes);
    expect(g[0].purpose.id).toBe("unsorted");
    expect(g.map((x) => x.purpose.id)).toContain("business");
    // Retired boxes sort after live ones inside their group.
    const personal = g.find((x) => x.purpose.id === "personal")!;
    expect(personal.boxes.map((b) => b.id)).toEqual(["m1", "m4"]);
  });

  it("counts what the owner would want to fix", () => {
    const c = deskCounts(boxes);
    expect(c.boxes).toBe(4);
    expect(c.active).toBe(3);
    expect(c.unsorted).toBe(1);
    expect(c.ownerless).toBe(4);
    expect(c.unroutable).toBe(4);
  });
});

describe("what is wrong with a box", () => {
  it("flags an address with no job, no owner and no rules", () => {
    const codes = mailIssues(box({ address: "x@gmail.com" })).map((i) => i.code);
    expect(codes).toContain("M3");
    expect(codes).toContain("M4");
    expect(codes).toContain("M5");
  });

  it("flags two cards that reach one inbox", () => {
    const a = box({ id: "m1", address: "food.channel@gmail.com", label: "Food" });
    const b = box({ id: "m2", address: "foodchannel+yt@gmail.com", label: "Food YT" });
    expect(mailIssues(a, [a, b]).map((i) => i.code)).toContain("M2");
  });

  it("treats junk on a banking address as a RISK, not a mess", () => {
    const b = box({ address: "bank@proton.me", purpose: "banking", takes: ["statements"], ownerName: "me", spam: { load: "drowning", unsubscribe: [], allow: [], filters: [] } });
    const risk = mailIssues(b).find((i) => i.code === "M6");
    expect(risk?.level).toBe("risk");
  });

  it("flags everyday signups sitting on a money address", () => {
    const b = box({
      address: "bank@proton.me",
      purpose: "banking",
      takes: ["statements"],
      ownerName: "me",
      recovers: ["m9"],
      spam: { load: "clean", unsubscribe: [], allow: [], filters: [] },
      logins: [
        { id: "l1", service: "Netflix" },
        { id: "l2", service: "Spotify" },
        { id: "l3", service: "Some newsletter" },
        { id: "l4", service: "Chase" },
      ],
    });
    const codes = mailIssues(b).map((i) => i.code);
    expect(codes).toContain("M7");
    // Chase is money, so it is not counted as a loose signup and not flagged.
    expect(mailIssues(b).find((i) => i.code === "M7")?.text).not.toMatch(/Chase/);
  });

  it("flags money logins parked on the junk address", () => {
    const b = box({ address: "junk@gmail.com", purpose: "spam", ownerName: "me", logins: [{ id: "l1", service: "Coinbase" }] });
    const issue = mailIssues(b).find((i) => i.code === "M9");
    expect(issue?.level).toBe("risk");
  });

  it("scores a tidy box high and a bad one low", () => {
    const good = box({
      address: "info@northsideprints.com",
      purpose: "business",
      ownerName: "Northside Prints",
      takes: ["Clients", "Invoices"],
      avoid: ["Personal mail"],
      spam: { load: "clean", unsubscribe: [], allow: [], filters: [] },
    });
    expect(mailScore(good)).toBe(100);
    expect(mailScore(box({ address: "x@gmail.com" }))).toBeLessThan(60);
  });
});

describe("routing something to the right box", () => {
  const boxes = [
    box({
      id: "biz",
      address: "info@northsideprints.com",
      purpose: "business",
      label: "Northside",
      takes: ["Clients and customers", "Suppliers and quotes", "Invoices and orders"],
      avoid: ["Personal mail"],
    }),
    box({
      id: "bank",
      address: "money@proton.me",
      purpose: "banking",
      label: "Banking",
      takes: ["Bank and card statements", "Tax letters"],
      avoid: ["Any signup at all", "Shopping"],
    }),
    box({ id: "junk", address: "junk@gmail.com", purpose: "spam", label: "Junk", takes: ["Free trials and downloads", "Store loyalty signups"], avoid: ["Anything you would miss"] }),
    box({ id: "dead", address: "old@gmail.com", purpose: "personal", label: "Old", status: "retired", takes: ["Clients and customers"] }),
  ];

  it("matches the owner's own rule across plurals and filler words", () => {
    // "Suppliers and quotes" must fire for "a supplier invoice" - a rule the
    // owner wrote that only matches when they repeat it word for word is a rule
    // that never fires.
    const hits = routeFor(boxes, "supplier quote");
    expect(hits[0].box.id).toBe("biz");
  });

  it("sends a supplier invoice to the business box, with the reason", () => {
    const hits = routeFor(boxes, "a supplier invoice from the paper company");
    expect(hits[0].box.id).toBe("biz");
    expect(hits[0].why.join(" ")).toMatch(/Suppliers|Invoices/);
  });

  it("sends a bank statement to banking and NOT to the business box", () => {
    const hits = routeFor(boxes, "my bank card statements");
    expect(hits[0].box.id).toBe("bank");
  });

  it("keeps a signup away from banking because the owner said never", () => {
    const hits = routeFor(boxes, "a free trial signup for a store loyalty card");
    expect(hits[0].box.id).toBe("junk");
    expect(hits.map((h) => h.box.id)).not.toContain("bank");
  });

  it("never routes to a retired address", () => {
    expect(routeFor(boxes, "clients and customers").map((h) => h.box.id)).not.toContain("dead");
  });

  it("returns nothing rather than a wrong guess", () => {
    expect(routeFor(boxes, "")).toEqual([]);
    expect(routeFor(boxes, "zzzz qqqq")).toEqual([]);
  });
});
