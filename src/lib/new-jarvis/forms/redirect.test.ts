// Moving the card that is already waiting, without a model. Same invented
// board as quick.test.ts — the owner's real names never go in the repo.
import { describe, expect, it } from "vitest";
import { ROOT } from "@/lib/profiles/seed";
import type { ProfileNode, ProfilesData } from "@/lib/profiles/types";
import { readRedirect } from "./redirect";
import type { IntakeFact } from "./intake";

const node = (id: string, over: Partial<ProfileNode> & { name: string }): ProfileNode =>
  ({ id, kind: "thing", label: "Folder", sub: "", children: [], links: [], sections: [], media: [], ...over }) as ProfileNode;

function board(): ProfilesData {
  return {
    version: 1,
    log: [],
    memory: [],
    nodes: {
      [ROOT]: node(ROOT, { name: "Profiles", label: "Home", children: ["me", "son", "shop"] }),
      me: node("me", { name: "My Profile", kind: "person", label: "You" }),
      son: node("son", { name: "My Son", kind: "person", label: "Person", aliases: ["son", "kid"] }),
      shop: node("shop", { name: "Harbor Prints", label: "Business", aliases: ["prints", "print shop", "shop"] }),
    },
  } as unknown as ProfilesData;
}

function waiting(over: Partial<IntakeFact> = {}): IntakeFact {
  return {
    id: "f1",
    profileId: "me",
    profileName: "My Profile",
    kind: "person",
    section: "Details",
    k: "Date of birth",
    v: "June 2, 1995",
    why: "You told Jarvis in the Forms chat.",
    at: "2026-12-29T04:00:00.000Z",
    state: "pending",
    ...over,
  };
}

describe("readRedirect — the phrases the card invites", () => {
  it.each([
    "no thats for Harbor Prints",
    "no, that's for Harbor Prints",
    "that's for the shop",
    "thats for prints",
    "no that one is for the shop",
    "put it on Harbor Prints",
    "that goes on the shop",
    "move it to Harbor Prints",
    "Harbor Prints instead",
  ])("%s -> Harbor Prints", (line) => {
    const r = readRedirect(board(), [waiting()], line);
    expect(r?.fact.profileName).toBe("Harbor Prints");
    expect(r?.fact.insteadOf).toBe("My Profile");
  });

  it("carries the detail across unchanged — a move is not a re-reading", () => {
    const r = readRedirect(board(), [waiting()], "that's for the shop");
    expect(r?.fact.k).toBe("Date of birth");
    expect(r?.fact.v).toBe("June 2, 1995");
    expect(r?.fact.section).toBe("Details");
  });

  it("says what moved and that nothing is saved yet", () => {
    const r = readRedirect(board(), [waiting()], "that's for the shop");
    expect(r?.said).toContain("Harbor Prints");
    expect(r?.said).toContain("Keep it");
  });

  it("knows a business from a person", () => {
    expect(readRedirect(board(), [waiting()], "that's for the shop")?.fact.kind).toBe("business");
    expect(readRedirect(board(), [waiting()], "that's for my son")?.fact.kind).toBe("person");
  });

  it("corrects the NEWEST card, the one under the reply he is reading", () => {
    const older = waiting({ id: "old", k: "Phone", v: "555-0147", at: "2026-12-29T03:00:00.000Z" });
    const r = readRedirect(board(), [older, waiting()], "that's for the shop");
    expect(r?.fact.k).toBe("Date of birth");
  });

  it("keeps a removal a removal when it is moved", () => {
    const r = readRedirect(board(), [waiting({ op: "remove", itemId: "i3" })], "that's for the shop");
    expect(r?.fact.op).toBe("remove");
    expect(r?.fact.itemId).toBe("i3");
  });

  it("says so rather than pretending, when it is already on that profile", () => {
    const r = readRedirect(board(), [waiting()], "that's for my profile");
    expect(r?.said).toContain("already");
  });
});

describe("readRedirect — what it refuses to touch", () => {
  it("hands on an ordinary sentence", () => {
    expect(readRedirect(board(), [waiting()], "my birthday is June 2 1995")).toBeNull();
  });

  it("hands on when nothing is waiting: there is no card to move", () => {
    expect(readRedirect(board(), [], "that's for the shop")).toBeNull();
  });

  it("hands on a name that is on no profile, instead of inventing one", () => {
    expect(readRedirect(board(), [waiting()], "that's for Cedarwood Dental")).toBeNull();
  });

  it("hands on filler that names nobody", () => {
    expect(readRedirect(board(), [waiting()], "no thats for it")).toBeNull();
  });

  it("hands on a bare no — that is Not that, not a move", () => {
    expect(readRedirect(board(), [waiting()], "no")).toBeNull();
  });

  it("hands on empty text", () => {
    expect(readRedirect(board(), [waiting()], "   ")).toBeNull();
  });

  it("survives a missing board rather than throwing", () => {
    expect(() => readRedirect(null, [waiting()], "that's for the shop")).not.toThrow();
  });

  it("ignores trailing politeness on the name", () => {
    const r = readRedirect(board(), [waiting()], "put it on Harbor Prints please");
    expect(r?.fact.profileName).toBe("Harbor Prints");
  });
});
