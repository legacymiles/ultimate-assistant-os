import { describe, expect, it } from "vitest";
import {
  CHAT_KEEP,
  CHAT_MAX,
  QUICK_COMMS,
  addChat,
  cleanChat,
  makeChat,
  mayChat,
  recentChat,
  visibleTo,
  type ChatMsg,
} from "./chat";

const me = { id: "me", name: "Osh", team: 0 };

function msg(over: Partial<ChatMsg> = {}): ChatMsg {
  return { id: "a:1", from: "a", name: "A", team: 0, scope: "all", text: "hi", at: 1000, ...over };
}

describe("cleanChat", () => {
  it("flattens whitespace and control characters", () => {
    expect(cleanChat("  push \n\t the  point \u0007 ")).toBe("push the point");
  });

  it("clamps to the maximum length", () => {
    expect(cleanChat("x".repeat(500))).toHaveLength(CHAT_MAX);
  });

  it("gives back nothing for a blank message", () => {
    expect(cleanChat("   \n  ")).toBe("");
  });
});

describe("addChat", () => {
  it("keeps the newest and drops the oldest past the cap", () => {
    let list: ChatMsg[] = [];
    for (let i = 0; i < CHAT_KEEP + 10; i++) list = addChat(list, msg({ id: `a:${i}`, text: `m${i}` }));
    expect(list).toHaveLength(CHAT_KEEP);
    expect(list[list.length - 1].text).toBe(`m${CHAT_KEEP + 9}`);
  });

  it("ignores a message it already holds, so a redelivery never doubles", () => {
    const one = addChat([], msg());
    expect(addChat(one, msg())).toBe(one);
  });

  it("refuses an empty message", () => {
    expect(addChat([], msg({ text: "" }))).toHaveLength(0);
  });
});

describe("visibleTo", () => {
  const list = [
    msg({ id: "a:1", from: "a", team: 0, scope: "team", text: "ours" }),
    msg({ id: "b:1", from: "b", team: 1, scope: "team", text: "theirs" }),
    msg({ id: "c:1", from: "c", team: 1, scope: "all", text: "everyone" }),
  ];

  it("never shows the other side's team talk", () => {
    const seen = visibleTo(list, "me", 0).map((m) => m.text);
    expect(seen).toContain("ours");
    expect(seen).toContain("everyone");
    expect(seen).not.toContain("theirs");
  });

  it("shows you your own message before you have a team", () => {
    const mine = [msg({ id: "me:1", from: "me", team: -1, scope: "team", text: "mine" })];
    expect(visibleTo(mine, "me", 7).map((m) => m.text)).toEqual(["mine"]);
  });
});

describe("recentChat", () => {
  it("drops messages older than the show window and caps the rest", () => {
    const list = [
      msg({ id: "a:1", at: 0, text: "old" }),
      msg({ id: "a:2", at: 9_000, text: "1" }),
      msg({ id: "a:3", at: 9_100, text: "2" }),
      msg({ id: "a:4", at: 9_200, text: "3" }),
    ];
    const out = recentChat(list, 10_000, 2).map((m) => m.text);
    expect(out).toEqual(["2", "3"]);
  });
});

describe("mayChat", () => {
  it("stops one player burying the strip", () => {
    let list: ChatMsg[] = [];
    for (let i = 0; i < 5; i++) list = addChat(list, msg({ id: `me:${i}`, from: "me", at: 1000 + i }));
    expect(mayChat(list, "me", 1100)).toBe(false);
    expect(mayChat(list, "other", 1100)).toBe(true);
    expect(mayChat(list, "me", 20_000)).toBe(true);
  });
});

describe("makeChat", () => {
  it("builds a message with an id unique to the sender and their counter", () => {
    const m = makeChat("go left", me, "team", 5000, 3);
    expect(m).toMatchObject({ id: "me:3", from: "me", name: "Osh", team: 0, scope: "team", text: "go left", at: 5000 });
  });

  it("returns nothing when there is nothing to say", () => {
    expect(makeChat("   ", me, "all", 1, 1)).toBeNull();
  });
});

describe("quick comms", () => {
  it("offers four calls, each short enough to read mid-fight", () => {
    expect(QUICK_COMMS).toHaveLength(4);
    for (const q of QUICK_COMMS) {
      expect(q.text.length).toBeLessThanOrEqual(40);
      expect(q.label.length).toBeLessThanOrEqual(14);
      expect(cleanChat(q.text)).toBe(q.text);
    }
  });

  it("binds them to the number keys in order", () => {
    expect(QUICK_COMMS.map((q) => q.key)).toEqual(["1", "2", "3", "4"]);
  });
});
