// The SHAPES of the owner's own sentences from the Forms chat log (Dec 24-26
// 2026), against a board shaped like his: an owner card labelled "You" with
// name rows, a son with a Birthday row and a secret row, another person, a
// printer, and a shop whose aliases include "shop". Every name, date and
// address below is made up - the owner's real ones never go in the repo.
import { describe, expect, it } from "vitest";
import { ROOT } from "@/lib/profiles/seed";
import type { ProfileNode, ProfilesData } from "@/lib/profiles/types";
import { readStatement, readDate } from "./said";
import { whoIs } from "./who";
import { readFormsRename } from "./rename";

const node = (id: string, over: Partial<ProfileNode> & { name: string }): ProfileNode =>
  ({ id, kind: "thing", label: "Folder", sub: "", children: [], links: [], sections: [], media: [], ...over }) as ProfileNode;
const rows = (...kv: [string, string, boolean?][]) => [
  { id: "s", title: "Details", items: kv.map(([k, v, secret], i) => ({ id: `i${i}-${k}`, k, v, ...(secret ? { secret: true } : {}) })) },
];

function board(): ProfilesData {
  return {
    version: 1,
    log: [],
    memory: [],
    nodes: {
      [ROOT]: node(ROOT, { name: "Profiles", label: "Home", children: ["me", "son", "dana", "press", "shop"] }),
      me: node("me", { name: "My Profile", kind: "person", label: "You", sections: rows(["Legal first name", "sam"], ["Legal last name", "rivera"], ["Full name", "SAM RIVERA"], ["City", "springfield"]) }),
      son: node("son", { name: "My Son", kind: "person", label: "Person", aliases: ["son", "kid"], sections: rows(["Full name", "Theo Rivera"], ["Birthday", "May 9, 2016"], ["ssn", "x", true]) }),
      dana: node("dana", { name: "Dana", kind: "person", label: "Person" }),
      press: node("press", { name: "Heat Press", label: "Equipment", aliases: ["press"], sections: rows(["Model", "HP-15"]) }),
      shop: node("shop", { name: "Harbor Prints", label: "Business", aliases: ["prints", "print shop", "shop"], sections: rows(["Note", "t-shirts"]) }),
    },
  } as unknown as ProfilesData;
}

describe("'my' and the owner's own name are the same person", () => {
  it.each(["my", "me", "Sam", "sam", "SAM RIVERA", "sam rivera", "My Profile"])("%s -> My Profile", (w) => {
    const who = whoIs(board(), w);
    expect(who.card?.id).toBe("me");
    expect(who.owner).toBe(true);
  });
  it("never makes a business out of a person's name", () => {
    const who = whoIs(board(), "Marcus");
    expect(who.card).toBeNull();
    expect(who.kind).toBe("person");
  });
  it("finds his son by the name on his rows, and by what he calls him", () => {
    expect(whoIs(board(), "Theo").card?.id).toBe("son");
    expect(whoIs(board(), "my son").card?.id).toBe("son");
  });
  it("a surname alone is not enough - he and his son share one", () => {
    expect(whoIs(board(), "rivera").card).toBeNull();
  });
  it("'my shop' is the shop, not the machine", () => {
    expect(whoIs(board(), "my shop").card?.id).toBe("shop");
    expect(whoIs(board(), "my business").card?.id).toBe("shop");
  });
});

describe("the sentence that got no card on Dec 24: 'my birthday is MM-DD-YYYY'", () => {
  it("puts a Date of birth card on HIS profile", () => {
    const got = readStatement(board(), "my birthday is 03-14-1990");
    expect(got?.fact?.profileId).toBe("me");
    expect(got?.fact?.k).toBe("Date of birth");
    expect(got?.fact?.v).toBe("March 14, 1990");
  });
  it("says what it understood, and that nothing is saved", () => {
    const got = readStatement(board(), "my birthday is 03-14-1990");
    expect(got?.said).toMatch(/Date of birth: March 14, 1990/);
    expect(got?.said).toMatch(/your profile \(My Profile\)/);
    expect(got?.said).toMatch(/nothing is saved/i);
  });
  it("says when a date could be read either way round", () => {
    expect(readStatement(board(), "my birthday is 03-04-1990")?.said).toMatch(/month first/);
  });
  it("his own name lands on the same card - 'my' and 'Sam' are parallel", () => {
    expect(readStatement(board(), "sam's birthday is 03-14-1990")?.fact?.profileId).toBe("me");
    expect(readStatement(board(), "Sam's birthday is March 14, 1990")?.fact?.v).toBe("March 14, 1990");
  });
  it("reads it however he types it", () => {
    for (const s of ["my dob is 3/14/1990", "my date of birth is Mar 14 1990", "i was born on march 14th, 1990", "my bday is 1990-03-14", "my birthday: 03/14/90"]) {
      const got = readStatement(board(), s);
      expect(got?.fact?.v, s).toBe("March 14, 1990");
      expect(got?.fact?.profileId, s).toBe("me");
    }
  });
  it("edits his son's existing Birthday row instead of adding a second one", () => {
    const got = readStatement(board(), "my son's birthday is May 10, 2016");
    expect(got?.fact?.profileId).toBe("son");
    expect(got?.fact?.k).toBe("Birthday");
    expect(readStatement(board(), "theo's birthday is 5/10/2016")?.fact?.profileId).toBe("son");
  });
});

describe("dates", () => {
  it("is month first, the way he writes them", () => expect(readDate("03-04-1990")).toEqual({ text: "March 4, 1990", ambiguous: true }));
  it("is not ambiguous when the day is past 12", () => expect(readDate("03-14-1990")).toEqual({ text: "March 14, 1990", ambiguous: false }));
  it("flips only when the first number cannot be a month", () => expect(readDate("25/12/1990")?.text).toBe("December 25, 1990"));
  it("refuses a date that does not exist", () => expect(readDate("02-30-1995")).toBeNull());
  it("asks again when it cannot read the date at all", () => {
    expect(readStatement(board(), "my birthday is the sixth")?.fact).toBeUndefined();
    expect(readStatement(board(), "my birthday is the sixth")?.said).toMatch(/couldn't read/);
  });
});

describe("what it leaves to the model", () => {
  it.each([
    "what is my birthday",
    "when is my birthday?",
    "my question is how do I fill this in",
    "my shop's mailing address is 77 Pine Ave, Suite 2",
    "my adress is 12 elm st springfield il 62701",
    "my shop Harbor Prints has a fax number, it is 555-0184",
    "take the fax number off Harbor Prints, we don't use it",
    "can u save this to my folders",
  ])("%s", (s) => expect(readStatement(board(), s)).toBeNull());

  it("never puts a secret on a card", () => {
    expect(readStatement(board(), "my ssn is 123-45-6789")).toBeNull();
    expect(readStatement(board(), "my password is hunter2")).toBeNull();
  });
});

describe("a rename is read before a statement", () => {
  it("'change the name of my son's profile to Leonard' is a rename, not a row", () => {
    const r = readFormsRename(board(), "change the name of my son's profile to Leonard");
    expect(r?.fact?.op).toBe("rename");
    expect(r?.fact?.profileId).toBe("son");
  });
});
