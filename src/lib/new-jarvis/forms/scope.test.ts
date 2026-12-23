import { describe, expect, it } from "vitest";
import { cardFor, inScope, reachOf, scopeBoard, scopeChoices, scopeKindOf, scopeLine } from "./scope";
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
