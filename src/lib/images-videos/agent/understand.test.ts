import { describe, expect, it } from "vitest";
import { understand, type Around } from "./understand";
import { understandWithHelp } from "./help";

const around: Around = {
  piles: [{ id: "w1", label: "Woman 1", count: 212, kind: "person", named: false }, { id: "mm", label: "Memes", count: 88, kind: "meme", named: true }],
  albums: [{ id: "a1", name: "Keisha's wedding" }, { id: "a2", name: "Funny" }],
  drives: [{ name: "Family Drive", usedBytes: 14e9, limitBytes: 15e9, state: "ready" }, { name: "Studio Drive", usedBytes: 0, limitBytes: 2e12, state: "ready" }],
};
const base = "/apps/images-videos";

describe("talking to the shoebox", () => {
  it.each([
    ["Hey Jarvis, show me Brandy at Christmas please", "/find?q=Brandy%20at%20Christmas"], ["Brandy at Christmas", "/find?q=Brandy%20at%20Christmas"],
    ["videos from July", "/find?q=videos%20from%20July"], ["find the lake", "/find?q=the%20lake"], ["open the drawer", "/drawer"], ["go to settings", "/settings"],
    ["open Keisha's wedding album", "/album?id=a1"], ["open the memes pile", "/pile?id=mm"], ["free up my phone", "/phone"], ["my phone is full", "/phone"], ["clean up the duplicates", "/cleanup"],
    ["add photos", "/add"], ["where is this saved?", "/storage"],
  ])("%s", (said, href) => expect(understand(said, around)).toMatchObject({ do: "go", href: base + href }));

  it("asks before it names a pile", () => {
    const call = { method: "patch", path: "piles/w1", body: { label: "Brandy" } };
    for (const s of ["this is Brandy", "call this pile brandy", "that's my Brandy."]) expect(understand(s, { ...around, pileId: "w1" })).toMatchObject({ do: "confirm", call });
    for (const s of ["Woman 1 is Brandy", "name woman 1 Brandy", "rename Woman 1 to Brandy"]) expect(understand(s, around)).toMatchObject({ do: "confirm", call, say: "Call \"Woman 1\" Brandy?" });
  });

  it("asks before it keeps one, and wants a name for a face first", () => {
    expect(understand("keep the memes", around)).toMatchObject({ do: "confirm", say: "Keep all 88 photos in Memes? They'll go to your Drive.", call: { method: "post", path: "piles/mm/keep", body: {} } });
    expect(understand("put the memes in the funny album", around)).toMatchObject({ call: { body: { albumId: "a2" } } });
    expect(understand("keep this in Summer 2026", { ...around, pileId: "mm" })).toMatchObject({ call: { body: { newAlbum: "Summer 2026" } } });
    expect(understand("keep woman 1", around)).toMatchObject({ do: "go", href: `${base}/who?pile=w1` });
  });

  it("writes on the open photo, and says so when none is open", () => {
    const open = { ...around, photoId: "f1" };
    expect(understand("add the word cookout", open)).toMatchObject({ do: "confirm", call: { path: "files/f1/words", body: { label: "Cookout" } } });
    expect(understand("add a note: Mama made the cake", open)).toMatchObject({ call: { path: "files/f1/notes", body: { body: "Mama made the cake" } } });
    expect(understand("this was at mama's house", open)).toMatchObject({ call: { path: "files/f1/notes", body: { body: "this was at mama's house" } } });
    expect(understand("delete this photo", open)).toMatchObject({ do: "confirm", call: { method: "patch", body: { trashed: true } } });
    expect(understand("add the word cookout", around)).toMatchObject({ do: "say" });
  });

  it("answers where and how much from what is really there", () => {
    const receipt = { driveId: "d", driveName: "Family Drive", folderPath: "Shoebox/Brandy", bytes: 1, state: "verified" as const, checkedAt: null, openUrl: "", error: null };
    expect(understand("where is this saved", { photoId: "f1", receipt }).say).toBe("It's in Family Drive, in Shoebox/Brandy. It's there and it matches.");
    expect(understand("where is this saved", { photoId: "f1", receipt: null }).say).toContain("isn't in Drive yet");
    expect(understand("how much space is left?", around).say).toBe("2 TB left. Family Drive has 1 GB, Studio Drive has 2 TB.");
    expect(understand("how much space is left?")).toMatchObject({ do: "go", href: `${base}/storage` });
  });

  it("undoes the last Keep, and admits what it does not know", () => {
    expect(understand("undo that", { approvalId: "k1" })).toMatchObject({ do: "confirm", call: { path: "approvals/k1/undo" } });
    expect(understand("undo that").do).toBe("say");
    for (const s of ["", "what is the weather going to be like tomorrow", "send these to my sister on WhatsApp"]) expect(understand(s, around).do).toBe("unknown");
  });
});

describe("help from the model", () => {
  const odd = "could the ones where everybody is eating come up on my screen";
  it("is only asked when the reader is stuck, and still only leads to a yes or no", async () => {
    let asked = 0;
    const ask = async () => { asked++; return { text: "\"keep the memes\"\nbecause" }; };
    expect((await understandWithHelp("keep the memes", around, { ask })).do).toBe("confirm");
    expect(asked).toBe(0);
    expect(await understandWithHelp(odd, around, { ask })).toMatchObject({ do: "confirm", call: { path: "piles/mm/keep" } });
  });
  it("still answers with no key at all", async () => {
    expect((await understandWithHelp(odd, around, { ask: async () => { throw new Error("no key"); } })).do).toBe("unknown");
    expect((await understandWithHelp(odd, around, { ask: async () => ({ text: "NONE" }) })).do).toBe("unknown");
  });
});
