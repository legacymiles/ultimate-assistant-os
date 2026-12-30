import { describe, expect, it } from "vitest";
import { applyChanges, describeChanges, sanitizeChanges } from "../changes";
import { emptyProfiles } from "../seed";
import type { Change, ProfilesData } from "../types";
import { mailBlock, mailMarkdown } from "./forAgent";
import { mailOffline } from "./offline";
import type { Mailbox } from "./types";

/** A board with one profile to own things, and nothing on the desk. */
function board(): ProfilesData {
  const d = emptyProfiles();
  d.nodes.chan = { id: "chan", name: "Food channel", kind: "thing", label: "Channel", sub: "", children: [], links: [], sections: [], media: [] };
  d.nodes.root.children.push("chan");
  return d;
}

function run(data: ProfilesData, changes: Change[]) {
  return applyChanges(data, changes);
}

const mailOf = (d: ProfilesData): Mailbox[] => d.mail ?? [];

describe("adding an address through the one change pipeline", () => {
  it("files it, names it, and hands it the rules of its purpose", () => {
    const r = run(board(), [{ op: "add_mail", address: "FoodTV@Gmail.com", label: "Food channel email", purpose: "channel", ownerId: "chan" }]);
    expect(r.skipped).toEqual([]);
    const [b] = mailOf(r.data);
    expect(b.address).toBe("foodtv@gmail.com");
    expect(b.label).toBe("Food channel email");
    expect(b.purpose).toBe("channel");
    expect(b.ownerId).toBe("chan");
    expect(b.takes.length).toBeGreaterThan(0);
    expect(r.mailFocus).toBe(b.id);
  });

  it("never makes a second card for an inbox already on the desk", () => {
    const one = run(board(), [{ op: "add_mail", address: "foodchannel@gmail.com", label: "Food" }]);
    const two = run(one.data, [{ op: "add_mail", address: "food.channel+yt@gmail.com", purpose: "channel", ownerId: "chan" }]);
    expect(mailOf(two.data)).toHaveLength(1);
    // And it fills in what the first card was missing rather than ignoring it.
    expect(mailOf(two.data)[0].purpose).toBe("channel");
    expect(mailOf(two.data)[0].ownerId).toBe("chan");
    expect(two.done.join(" ")).toMatch(/already on the desk/);
  });

  it("skips a word that is not an email instead of filing it", () => {
    const r = run(board(), [{ op: "add_mail", address: "my gmail" }]);
    expect(mailOf(r.data)).toHaveLength(0);
    expect(r.skipped[0]).toMatch(/not an email address/);
  });

  it("undoes exactly, leaving the desk as it was", () => {
    const start = board();
    const r = run(start, [{ op: "add_mail", address: "a@b.com", label: "A" }]);
    expect(mailOf(r.data)).toHaveLength(1);
    const back = run(r.data, r.undo);
    expect(mailOf(back.data)).toHaveLength(0);
  });
});

describe("changing a box", () => {
  function withBox() {
    return run(board(), [{ op: "add_mail", ref: "new:m1", address: "x9f2@gmail.com" }]);
  }

  it("gives an unsorted address a job and the rules that come with it", () => {
    const a = withBox();
    const id = mailOf(a.data)[0].id;
    const r = run(a.data, [{ op: "set_mail", mail: id, purpose: "banking", label: "Banking" }]);
    const b = mailOf(r.data)[0];
    expect(b.purpose).toBe("banking");
    expect(b.avoid.join(" ")).toMatch(/signup/i);
    expect(r.done[0]).toMatch(/filed as banking/);
  });

  it("does not throw away rules the owner already wrote when it is re-filed", () => {
    const a = withBox();
    const id = mailOf(a.data)[0].id;
    const mine = run(a.data, [{ op: "mail_rule", mail: id, list: "takes", add: ["Only the paper supplier"] }]);
    const r = run(mine.data, [{ op: "set_mail", mail: id, purpose: "business" }]);
    expect(mailOf(r.data)[0].takes).toEqual(["Only the paper supplier"]);
  });

  it("retiring one takes it out of use, and undo puts it back in", () => {
    const a = withBox();
    const id = mailOf(a.data)[0].id;
    const r = run(a.data, [{ op: "set_mail", mail: id, role: "retired" }]);
    expect(mailOf(r.data)[0].status).toBe("retired");
    const back = run(r.data, r.undo);
    expect(mailOf(back.data)[0].status).toBe("active");
    expect(mailOf(back.data)[0].role).toBe("primary");
  });

  it("refuses an address that would collide with another box", () => {
    const a = run(board(), [
      { op: "add_mail", address: "one@gmail.com" },
      { op: "add_mail", address: "two@gmail.com" },
    ]);
    const id = mailOf(a.data)[1].id;
    const r = run(a.data, [{ op: "set_mail", mail: id, address: "one@gmail.com" }]);
    expect(r.skipped[0]).toMatch(/already on the desk/);
    expect(mailOf(r.data)[1].address).toBe("two@gmail.com");
  });

  it("says plainly when there is nothing to change", () => {
    const a = withBox();
    const r = run(a.data, [{ op: "set_mail", mail: mailOf(a.data)[0].id, label: "x9f2" }]);
    expect(r.skipped[0]).toMatch(/Nothing to change/);
  });

  it("will not forward an address into itself", () => {
    const a = withBox();
    const id = mailOf(a.data)[0].id;
    const r = run(a.data, [{ op: "set_mail", mail: id, forwardsTo: id }]);
    expect(r.skipped[0]).toMatch(/cannot forward into itself/);
  });
});

describe("rules and logins", () => {
  function desk2() {
    return run(board(), [
      { op: "add_mail", address: "money@proton.me", purpose: "banking", label: "Banking" },
      { op: "add_mail", address: "junk@gmail.com", purpose: "spam", label: "Junk" },
    ]);
  }

  it("adds and removes routing rules, and undo is exact", () => {
    const a = desk2();
    const id = mailOf(a.data)[0].id;
    const r = run(a.data, [{ op: "mail_rule", mail: id, list: "takes", add: ["Payouts from the shop"] }]);
    expect(mailOf(r.data)[0].takes).toContain("Payouts from the shop");
    const back = run(r.data, r.undo);
    expect(mailOf(back.data)[0].takes).not.toContain("Payouts from the shop");
  });

  it("does not add the same rule twice", () => {
    const a = desk2();
    const id = mailOf(a.data)[0].id;
    const before = mailOf(a.data)[0].takes.length;
    const r = run(a.data, [{ op: "mail_rule", mail: id, list: "takes", add: [mailOf(a.data)[0].takes[0].toUpperCase()] }]);
    expect(mailOf(r.data)[0].takes).toHaveLength(before);
    expect(r.skipped[0]).toMatch(/Nothing to change/);
  });

  it("records which services sit on an address, never a secret", () => {
    const a = desk2();
    const id = mailOf(a.data)[0].id;
    const r = run(a.data, [{ op: "mail_login", mail: id, add: [{ service: "Chase", critical: true }, { service: "Chase" }] }]);
    expect(mailOf(r.data)[0].logins).toHaveLength(1);
    expect(JSON.stringify(mailOf(r.data)[0].logins)).not.toMatch(/password/i);
    const back = run(r.data, r.undo);
    expect(mailOf(back.data)[0].logins).toHaveLength(0);
  });

  it("removing a box clears anything that pointed at it", () => {
    const a = desk2();
    const [bank, junk] = mailOf(a.data);
    const linked = run(a.data, [{ op: "set_mail", mail: junk.id, forwardsTo: bank.id }]);
    expect(mailOf(linked.data)[1].forwardsTo).toBe(bank.id);
    const r = run(linked.data, [{ op: "remove_mail", mail: bank.id }]);
    expect(mailOf(r.data)).toHaveLength(1);
    expect(mailOf(r.data)[0].forwardsTo).toBeUndefined();
    const back = run(r.data, r.undo);
    expect(mailOf(back.data).map((b) => b.address)).toEqual(["money@proton.me", "junk@gmail.com"]);
  });
});

describe("what a model is allowed to ask for", () => {
  it("keeps the five email ops and drops restore_mail", () => {
    const ops = sanitizeChanges([
      { op: "add_mail", address: "a@b.com", purpose: "channel" },
      { op: "set_mail", mail: "m1", purpose: "banking" },
      { op: "mail_rule", mail: "m1", list: "takes", add: ["x"] },
      { op: "mail_login", mail: "m1", add: ["Chase"] },
      { op: "remove_mail", mail: "m1" },
      { op: "restore_mail", index: 0, mail: { id: "m1" } },
    ]).map((c) => c.op);
    expect(ops).toEqual(["add_mail", "set_mail", "mail_rule", "mail_login", "remove_mail"]);
  });

  it("drops a made-up purpose, a made-up list and an empty change", () => {
    expect(sanitizeChanges([{ op: "add_mail", address: "a@b.com", purpose: "whatever" }])[0]).toMatchObject({ purpose: undefined });
    expect(sanitizeChanges([{ op: "mail_rule", mail: "m1", list: "nonsense", add: ["x"] }])).toEqual([]);
    expect(sanitizeChanges([{ op: "set_mail", mail: "m1" }])).toEqual([]);
    expect(sanitizeChanges([{ op: "add_mail" }])).toEqual([]);
  });

  it("takes a login written as a bare string", () => {
    expect(sanitizeChanges([{ op: "mail_login", mail: "m1", add: ["Chase"] }])[0]).toMatchObject({ add: [{ service: "Chase" }] });
  });
});

describe("the change cards the owner sees before Save", () => {
  it("says what each email change will do, in plain words", () => {
    const a = run(board(), [{ op: "add_mail", address: "money@proton.me", purpose: "banking", label: "Banking" }]);
    const id = mailOf(a.data)[0].id;
    const lines = describeChanges(a.data, [
      { op: "add_mail", address: "new@gmail.com", purpose: "channel", ownerId: "chan" },
      { op: "set_mail", mail: id, spamLoad: "drowning" },
      { op: "mail_rule", mail: id, list: "avoid", add: ["Signups"] },
      { op: "remove_mail", mail: id },
    ]);
    expect(lines.every((l) => l.where === "EMAIL DESK")).toBe(true);
    expect(lines[0].title).toMatch(/Add new@gmail.com/);
    expect(lines[0].detail).toMatch(/Channel.*Food channel/);
    expect(lines[1].detail).toMatch(/drowning/);
    expect(lines[2].title).toMatch(/what never goes here/);
    expect(lines[3].title).toMatch(/Take money@proton.me off the desk/);
  });
});

describe("what an outside agent is handed", () => {
  function filled() {
    const a = run(board(), [
      { op: "add_mail", address: "foodtv@gmail.com", label: "Food channel email", purpose: "channel", ownerId: "chan" },
      { op: "add_mail", address: "money@proton.me", label: "Banking", purpose: "banking", ownerName: "Joshua" },
      { op: "add_mail", address: "x9f2@gmail.com" },
    ]);
    const bank = mailOf(a.data)[1].id;
    return run(a.data, [{ op: "mail_login", mail: bank, add: [{ service: "Chase", critical: true }] }]).data;
  }

  it("names the address, the job, the owner and both rule lists", () => {
    const text = mailBlock(mailOf(filled()), { nameOf: (id) => filled().nodes[id]?.name });
    expect(text).toMatch(/foodtv@gmail\.com/);
    expect(text).toMatch(/belongs to: Food channel/);
    expect(text).toMatch(/belongs to: Joshua/);
    expect(text).toMatch(/goes here:/);
    expect(text).toMatch(/NEVER here:/);
    // The unsorted one is called out so the agent asks instead of guessing.
    expect(text).toMatch(/still have no job|has no job/);
  });

  it("says plainly when the desk is empty instead of inventing one", () => {
    expect(mailBlock([])).toMatch(/has not filed any email addresses/);
  });

  it("writes an AGENTS.md table with a row per address", () => {
    const md = mailMarkdown(mailOf(filled()), { nameOf: (id) => filled().nodes[id]?.name });
    expect(md).toMatch(/\| Address \| For \| Belongs to \| What goes here \| Never here \|/);
    expect(md).toMatch(/`money@proton\.me`/);
    expect(md).toMatch(/Treat as critical/);
    expect(md).toMatch(/Chase/);
    // The login list is service NAMES, and the file says so where an agent reads it.
    expect(md).toMatch(/names only \u2014 passwords are in the vault/);
  });
});

describe("the chat with no model at all", () => {
  function filled() {
    return run(board(), [
      { op: "add_mail", address: "info@northsideprints.com", label: "Northside", purpose: "business", ownerName: "Northside Prints" },
      { op: "add_mail", address: "money@proton.me", label: "Banking", purpose: "banking", ownerName: "Joshua" },
    ]).data;
  }

  it("answers which address something goes to, from the owner's own rules", () => {
    // Late, because a stored row beats a derived suggestion - see the
    // regression test at the end of this block.
    const r = mailOffline(filled(), "what email do I use for a supplier invoice?", { late: true });
    expect(r?.text).toMatch(/info@northsideprints\.com/);
  });

  it("offers to file a pasted address and asks the two things it cannot guess", () => {
    const r = mailOffline(filled(), "foodchannel@gmail.com");
    expect(r?.actions.changes?.[0]).toMatchObject({ op: "add_mail", address: "foodchannel@gmail.com", purpose: "channel" });
    expect(r?.text).toMatch(/Whose/);
    expect(r?.text).toMatch(/what should arrive/);
  });

  it("tells the owner what an address they already have is for", () => {
    expect(mailOffline(filled(), "Money@Proton.me")?.text).toMatch(/banking & money address/i);
  });

  it("lists the whole desk when asked", () => {
    expect(mailOffline(filled(), "what are all my emails?")?.text).toMatch(/2 addresses across 2 purposes/);
  });

  it("stays out of the way when the question is not about email", () => {
    expect(mailOffline(filled(), "what is the gas code at my job?")).toBeNull();
  });

  it("leaves an address that lives in a profile to the record search", () => {
    // A supplier's email is a ROW in their profile, not one of the owner's own
    // fifteen. The desk must not answer it just because the word "email" is in
    // the question - that regression hid a real answer behind a nudge.
    expect(mailOffline(filled(), "what email do I use for my printing suppliers?")).toBeNull();
    expect(mailOffline(board(), "what email do I use for my printing suppliers?")).toBeNull();
    // Only once the search has come back with nothing does the desk suggest one.
    expect(mailOffline(filled(), "what email do I use for my printing suppliers?", { late: true })?.text).toMatch(/info@northsideprints\.com/);
    expect(mailOffline(filled(), "what email do I use for a hot air balloon?", { late: true })?.text).toMatch(/Nothing on your desk/);
  });
});
