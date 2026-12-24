import { describe, expect, it } from "vitest";
import { cardDetail, cardFor, normalUrl, inScope, reachOf, scopeBoard, scopeChoices, scopeKindOf, scopeLine } from "./scope";
import { ROOT } from "@/lib/profiles/seed";
import type { Item, ProfileNode, ProfilesData, Section } from "@/lib/profiles/types";
import type { Origin } from "./types";

const item = (id: string, k: string, v: string, over: Partial<Item> = {}): Item => ({ id, k, v, ...over });
const section = (id: string, title: string, items: Item[]): Section => ({ id, title, items });

const node = (id: string, over: Partial<ProfileNode> & { name: string }): ProfileNode => ({
  id,
  kind: "thing",
  label: "Folder",
  sub: "",
  children: [],
  links: [],
  sections: [],
  media: [],
  ...over,
});

/** A board shaped like the owner's real one: them, a business folder, two businesses. */
function board(): ProfilesData {
  const nodes: Record<string, ProfileNode> = {
    [ROOT]: node(ROOT, { name: "Profiles", label: "Home", children: ["me", "biz", "son"] }),
    me: node("me", {
      name: "My Profile",
      kind: "person",
      label: "You",
      aliases: ["me", "myself"],
      sections: [section("s1", "Personal information", [item("i1", "Email", "owner@example.com")])],
    }),
    biz: node("biz", { name: "My Businesses", label: "Businesses", children: ["prints", "resell"] }),
    prints: node("prints", {
      name: "Northside Prints",
      label: "Business",
      sub: "T-shirt printing",
      children: ["equipment"],
      sections: [
        section("s2", "Details", [item("i2", "Trading name", "Northside Prints"), item("i3", "EIN", "88-1234567", { secret: true })]),
      ],
    }),
    equipment: node("equipment", {
      name: "Equipment",
      label: "Folder",
      sections: [section("s3", "Machines", [item("i4", "Heat press serial", "HP-4471")])],
    }),
    resell: node("resell", { name: "Resale shop", label: "Business", sections: [section("s4", "Details", [item("i5", "Trading name", "Resale shop")])] }),
    son: node("son", { name: "My Son", kind: "person", label: "Person", sections: [section("s5", "School", [item("i6", "Grade", "4")])] }),
  };
  return { version: 1, nodes, log: [], settings: {} } as unknown as ProfilesData;
}

describe("whose form is this", () => {
  it("tells a business from a person by the profile's own label", () => {
    expect(scopeKindOf(node("x", { name: "Northside Prints", label: "Business" }))).toBe("business");
    expect(scopeKindOf(node("x", { name: "Leo", kind: "person", label: "Person" }))).toBe("person");
    // A job is somebody else's business as far as a form is concerned.
    expect(scopeKindOf(node("x", { name: "Riverside Shell", label: "Job" }))).toBe("business");
  });

  it("finds the owner by the alias they gave their own profile, not by position", () => {
    const b = scopeBoard(board());
    expect(b.personal?.name).toBe("My Profile");
    expect(b.businesses.map((c) => c.name)).toEqual(["Northside Prints", "Resale shop"]);
    expect(b.people.map((c) => c.name)).toEqual(["My Son"]);
  });

  it("leaves the container folder out — nobody fills a form as 'My Businesses'", () => {
    expect(scopeChoices(scopeBoard(board())).map((c) => c.id)).toEqual(["me", "prints", "resell", "son"]);
  });

  it("counts what is INSIDE a business, because that is where its answers are", () => {
    const card = cardFor(board(), "prints");
    // Trading name on the business, the heat press serial one level down. The
    // EIN is marked secret and is NOT counted, which is the honest number: a
    // secret row cannot answer a form box (see resolve.ts fromProfilesBoard),
    // so counting it would promise an answer that never arrives.
    expect(card?.facts).toBe(2);
    expect(card?.reach).toEqual(["prints", "equipment"]);
    expect(card?.sample.map((r) => r.k)).toEqual(["Trading name"]);
  });

  it("an empty board offers nothing rather than an empty card", () => {
    const b = scopeBoard(null);
    expect(b.personal).toBeNull();
    expect(scopeChoices(b)).toEqual([]);
  });
});

describe("holding a fill to the chosen profile", () => {
  const fromPrints: Origin = {
    kind: "profiles",
    nodeId: "prints",
    itemId: "i2",
    path: "Northside Prints › Details",
    label: "Trading name",
    profileName: "Northside Prints",
    profileKind: "business",
  };
  const fromResell: Origin = { ...fromPrints, nodeId: "resell", itemId: "i5", profileName: "Resale shop" };
  const fromRecord: Origin = {
    kind: "record",
    key: "legal_last",
    label: "Last name",
    source: "you",
    updatedAt: "2026-12-01",
  };

  it("drops another business's row and keeps the chosen one's", () => {
    const reach = reachOf(scopeBoard(board()), "prints");
    expect(inScope(fromPrints, reach)).toBe(true);
    expect(inScope(fromResell, reach)).toBe(false);
  });

  it("reaches inside the chosen business, so its equipment still answers", () => {
    const reach = reachOf(scopeBoard(board()), "prints");
    expect(inScope({ ...fromPrints, nodeId: "equipment", itemId: "i4" }, reach)).toBe(true);
  });

  it("never judges a Life Record field — that is the owner's own by construction", () => {
    const reach = reachOf(scopeBoard(board()), "prints");
    expect(inScope(fromRecord, reach)).toBe(true);
    expect(inScope(null, reach)).toBe(true);
  });

  it("with no scope chosen, the whole board may answer", () => {
    expect(inScope(fromResell, [])).toBe(true);
    expect(reachOf(scopeBoard(board()), "nope")).toEqual([]);
  });

  it("says which profile it is answering as, in the owner's words", () => {
    const b = scopeBoard(board());
    expect(scopeLine(b.businesses[0])).toContain("nothing from another business");
    expect(scopeLine(b.personal)).toContain("nothing from a business");
    expect(scopeLine(null)).toContain("everything on file");
  });
});

describe("opening a card shows what is really inside it", () => {
  it("keeps a nested profile's rows under its own name", () => {
    const d = cardDetail(board(), "prints");
    expect(d).not.toBeNull();
    expect(d!.groups.map((g) => g.name)).toEqual(["Northside Prints", "Equipment"]);
    expect(d!.groups[0].self).toBe(true);
    expect(d!.groups[1].self).toBe(false);
    // "Heat press serial HP-4471" means one thing under Equipment and nothing
    // at all in a flat list, which is why the grouping is the point.
    expect(d!.groups[1].sections[0]).toEqual({
      title: "Machines",
      rows: [{ k: "Heat press serial", v: "HP-4471" }],
    });
  });

  it("counts a secret rather than showing it, and says how many", () => {
    const d = cardDetail(board(), "prints")!;
    const rows = d.groups.flatMap((g) => g.sections.flatMap((s) => s.rows.map((r) => r.k)));
    // The EIN is marked secret on this board, so it is on the card and not in
    // the list. Saying "1 kept back" is the honest version of leaving it out.
    expect(rows).not.toContain("EIN");
    expect(rows).toEqual(["Trading name", "Heat press serial"]);
    expect(d.hidden).toBe(1);
  });

  it("agrees with the count the card itself shows", () => {
    const data = board();
    for (const id of ["me", "prints", "resell", "son"]) {
      expect(cardDetail(data, id)!.facts).toBe(cardFor(data, id)!.facts);
    }
  });

  it("answers null for a profile that is not there, instead of an empty card", () => {
    expect(cardDetail(board(), "nope")).toBeNull();
    expect(cardDetail(null, "me")).toBeNull();
  });

  // The owner's real board, December 2026: almost every profile carries photos
  // and children and NO form rows yet. The first version dropped empty groups,
  // so opening "My Profile" showed nothing and the card could not be opened at
  // all — which is what he reported as "I should be able to open my profile
  // and see info inside of it".
  it("opens a profile that has no form rows, and says what it does have", () => {
    const data = board();
    data.nodes.empty = node("empty", {
      name: "My Profile",
      kind: "person",
      label: "You",
      children: ["pup"],
      media: [{ id: "m1" }, { id: "m2" }, { id: "m3" }, { id: "m4" }] as ProfileNode["media"],
    });
    data.nodes.pup = node("pup", { name: "Royce", kind: "person", label: "Person" });

    const d = cardDetail(data, "empty");
    expect(d).not.toBeNull();
    // It opens, and both profiles are listed even though neither has a row.
    expect(d!.groups.map((g) => g.name)).toEqual(["My Profile", "Royce"]);
    expect(d!.facts).toBe(0);
    // And it can say something true rather than showing a blank panel.
    expect(d!.photos).toBe(4);
    expect(d!.inside).toEqual(["Royce"]);
  });

  it("still counts photos and children on a card that does have rows", () => {
    const data = board();
    data.nodes.prints.media = [{ id: "m1" }] as ProfileNode["media"];
    const d = cardDetail(data, "prints")!;
    expect(d.photos).toBe(1);
    expect(d.inside).toEqual(["Equipment"]);
    expect(d.facts).toBe(cardFor(data, "prints")!.facts);
  });
});

describe("the address someone typed", () => {
  it("accepts what people actually paste", () => {
    expect(normalUrl("example.com")).toBe("https://example.com/");
    expect(normalUrl("  dmv.ca.gov/apply  ")).toBe("https://dmv.ca.gov/apply");
    expect(normalUrl("http://localhost:3331/x")).toBe("http://localhost:3331/x");
    expect(normalUrl("https://a.example.com/f?q=1")).toBe("https://a.example.com/f?q=1");
  });

  it("refuses a sentence, a bare word and an empty box", () => {
    // "my ein is 88-1234567" has a dot in it nowhere, but "a. b" does - and
    // prepending https:// to a typed sentence would open it as a site.
    expect(normalUrl("my ein is 88-1234567")).toBe("");
    expect(normalUrl("apply")).toBe("");
    expect(normalUrl("")).toBe("");
    expect(normalUrl("   ")).toBe("");
  });

  it("refuses an address that is not a web page", () => {
    // This value is handed to a browser the agent drives, so the scheme is a
    // gate, not a formality.
    expect(normalUrl("javascript:alert(1)")).toBe("");
    expect(normalUrl("data:text/html,<p>hi</p>")).toBe("");
    expect(normalUrl("file:///C:/Users/honey/secrets.txt")).toBe("");
  });
});
