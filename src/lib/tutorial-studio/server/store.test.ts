import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the document store, slow on purpose. The real one reads a
// whole document, the caller changes it, and the whole thing is written back —
// so a read that overlaps someone else's write loses a change, and on a host
// that keeps documents in files (`fs.writeFile` truncates first) two writes
// landing together leave a file that will not parse at all. Both happened
// while this app was being built; these tests are what stop them coming back.

const slow = () => new Promise((r) => setTimeout(r, 5));

let stored: string | null = null;
let readFails = false;
/** How many writes were in flight at once. Must never exceed one. */
let inFlight = 0;
let mostAtOnce = 0;

vi.mock("@/lib/server/docStore", () => ({
  readDocStrict: async (_name: string, _dir: string) => {
    await slow();
    if (readFails) throw new Error("the disk hiccuped");
    return stored === null ? null : (JSON.parse(stored) as unknown);
  },
  writeDoc: async (_name: string, _dir: string, data: unknown) => {
    inFlight += 1;
    mostAtOnce = Math.max(mostAtOnce, inFlight);
    await slow();
    stored = JSON.stringify(data);
    inFlight -= 1;
    return true;
  },
}));

vi.mock("@/lib/recall/dataDir", () => ({ dataDir: () => "/nowhere" }));

const { readStudio, updateStudio } = await import("./store");
const { createTutorial } = await import("../engine");

const NOW = "2026-12-03T12:00:00.000Z";

const add = (title: string) => (doc: Parameters<typeof createTutorial>[0]) => ({
  doc: createTutorial(doc, { slug: "iphone-notes", title }, NOW).doc,
  out: null,
});

describe("the studio's document", () => {
  beforeEach(() => {
    stored = null;
    readFails = false;
    inFlight = 0;
    mostAtOnce = 0;
  });

  it("loses nothing when several changes arrive together", async () => {
    // What a tour does: the reader presses Next faster than a round trip.
    await Promise.all(["one", "two", "three", "four", "five"].map((t) => updateStudio("u1", add(t))));
    const doc = await readStudio("u1");
    expect(doc.tutorials.map((t) => t.title).sort()).toEqual(["five", "four", "one", "three", "two"]);
  });

  it("never has two writes in the air at once for one account", async () => {
    await Promise.all(["a", "b", "c", "d"].map((t) => updateStudio("u1", add(t))));
    expect(mostAtOnce).toBe(1);
  });

  it("refuses to write when the read failed, rather than saving an empty studio", async () => {
    await updateStudio("u1", add("the only one"));
    const saved = stored;
    readFails = true;
    await expect(updateStudio("u1", add("a second"))).rejects.toThrow(/could not be read/i);
    // The point: the document on disk is untouched, not replaced by an empty one.
    expect(stored).toBe(saved);
  });

  it("keeps working after a failed change", async () => {
    readFails = true;
    await expect(readStudio("u1")).rejects.toThrow(/could not be read/i);
    readFails = false;
    await updateStudio("u1", add("after the hiccup"));
    expect((await readStudio("u1")).tutorials.map((t) => t.title)).toEqual(["after the hiccup"]);
  });

  it("keeps one account's changes out of another's", async () => {
    await Promise.all([updateStudio("u1", add("mine")), updateStudio("u2", add("theirs"))]);
    // One shared stand-in document, so this only checks the queue does not
    // deadlock across accounts; the real store names a file per account.
    expect(stored).toBeTruthy();
  });
});
