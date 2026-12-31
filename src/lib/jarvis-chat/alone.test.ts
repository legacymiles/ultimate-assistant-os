import { describe, expect, it, vi } from "vitest";
import { runAlone, sitesOf, type AloneDeps, type PageHands } from "./alone";
import { purposeById } from "./purposes";
import type { TurnStep } from "./transcript";

const base = { purpose: purposeById("website"), text: "find me a cheaper printer", queueFolder: "app:website-studio" };
const call = (name: string, args: Record<string, unknown>) => ({ toolCall: { id: name, name, args }, text: "", note: "" });
const say = (text: string) => ({ toolCall: null, text, note: "" });

function deps(moves: (Awaited<ReturnType<AloneDeps["think"]>> | Error)[], over: Partial<AloneDeps> = {}) {
  const seen: { messages: Parameters<AloneDeps["think"]>[0]; system: string }[] = [];
  const file = vi.fn(async (_job: string) => "Sent.");
  const out: AloneDeps = {
    think: async (messages, _tools, system) => {
      seen.push({ messages: [...messages], system });
      const move = moves.shift() ?? say("done");
      if (move instanceof Error) throw move;
      return move;
    },
    web: async () => ({ results: [] }),
    file,
    ...over,
  };
  return { ...out, seen, sent: file };
}

describe("the harness with no agent to borrow", () => {
  it("searches the web, shows where it looked, and answers", async () => {
    const seen: TurnStep[][] = [];
    const d = deps([call("web_search", { q: "cheap printer" }), say("Printly is cheapest.")], {
      web: vi.fn(async () => ({ results: [{ url: "https://www.printly.com/a" }, { url: "https://printly.com/b" }, { url: "javascript:alert(1)" }] })),
    });
    const out = await runAlone({ ...base, onSteps: (s) => seen.push(s) }, d);
    expect(out.text).toBe("Printly is cheapest.");
    expect(out.steps[0]).toMatchObject({ label: "Searched the web", state: "done", sites: [{ title: "printly.com", url: "https://www.printly.com/a" }] });
    expect(seen[0][0].state).toBe("running");
    // The result went back to the brain, answered against its own call.
    expect(d.seen[1].messages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "web_search" });
  });

  it("remembers what was said before", async () => {
    const d = deps([say("ok")]);
    await runAlone({ ...base, history: [{ role: "user", content: "I print hoodies" }, { role: "assistant", content: "Noted" }] }, d);
    expect(d.seen[0].messages.map((m) => m.content)).toEqual(["I print hoodies", "Noted", base.text]);
  });

  it("lets the brain see an attached picture", async () => {
    const d = deps([say("A hoodie")]);
    await runAlone({ ...base, images: ["data:image/png;base64,AA"] }, d);
    expect(JSON.stringify(d.seen[0].messages)).toContain("image_url");
  });

  it("carries on when a page will not open, instead of ending the turn", async () => {
    const d = deps([call("web_read", { url: "https://x.com/1" }), say("That page is private.")], {
      web: vi.fn(async () => {
        throw new Error("The web didn't answer.");
      }),
    });
    const out = await runAlone(base, d);
    expect(out.steps[0].state).toBe("failed");
    expect(out.text).toBe("That page is private.");
  });

  it("sends real work to the PC and says so even if the brain says nothing after", async () => {
    const d = deps([call("send_to_pc", { job: "Add a wholesale page" }), say("")]);
    const out = await runAlone(base, d);
    expect(d.sent).toHaveBeenCalledWith("Add a wholesale page");
    expect(out.text).toBe("Sent.");
  });

  it("always ends: the last round is told to answer in words", async () => {
    const d = deps(Array.from({ length: 5 }, () => call("web_search", { q: "again" })));
    const out = await runAlone(base, d);
    expect(out.text).toBe("done");
    expect(d.seen).toHaveLength(6);
    expect(String(d.seen[5].messages.at(-1)?.content)).toContain("Stop using tools");
  });

  it("stops when the person presses Stop", async () => {
    const stop = Object.assign(new Error("stopped"), { name: "AbortError" });
    const d = deps([call("web_search", { q: "x" })], { web: vi.fn(async () => { throw stop; }) });
    await expect(runAlone(base, d)).rejects.toBe(stop);
  });

  it("never links anything that is not a web address", () => {
    expect(sitesOf([{ url: "javascript:1" }, { url: "data:text/html,x" }, null])).toEqual([]);
  });
});

describe("a page that brings its own tools", () => {
  const saved: string[] = [];
  const hands = (over: Partial<PageHands> = {}): PageHands => ({
    tools: [
      {
        name: "save_thing",
        description: "Save it",
        parameters: { type: "object", properties: {} },
        label: () => "Saving it",
        run: async (args, turn) => {
          saved.push(turn);
          return { said: `Saved ${args.name}.`, row: { name: String(args.name), figure: String(args.price ?? "") } };
        },
      },
    ],
    brief: () => `${saved.length} on the page`,
    cardTitle: "Saved to your desk",
    undo: async (turn) => `undid ${turn}`,
    ...over,
  });

  it("does every action asked for in one breath, and answers each one", async () => {
    saved.length = 0;
    const d = deps([{ ...call("save_thing", { name: "Luoqi" }), also: [{ id: "b", name: "save_thing", raw: '{"name":"Hoodie"}' }, { id: "c", name: "save_thing", raw: '{"na' }] }, say("Both are in.")]);
    const out = await runAlone({ ...base, hands: hands() }, d);
    expect(out.card?.rows.map((r) => r.name)).toEqual(["Luoqi", "Hoodie"]);
    const sent = d.seen[1].messages;
    expect(sent.filter((m) => m.role === "tool").map((m) => m.tool_call_id)).toEqual(["save_thing", "b", "c"]);
    expect(String(sent.at(-1)?.content)).toContain("Send it again");
  });

  it("goes back and does what it only claimed to have done", async () => {
    saved.length = 0;
    const d = deps([call("save_thing", { name: "Luoqi" }), say("Saved Luoqi and added the hoodie."), call("save_thing", { name: "Hoodie" }), say("Saved both.")]);
    const out = await runAlone({ ...base, hands: hands() }, d);
    expect(String(d.seen[2].messages.at(-1)?.content)).toContain("really written this turn: save_thing: Saved Luoqi.");
    expect(out.card?.rows.map((r) => r.name)).toEqual(["Luoqi", "Hoodie"]);
    expect(out.text).toBe("Saved both.");
  });

  it("does not mistake a plain answer for a claim", async () => {
    const d = deps([say("None of your suppliers have products saved yet.")]);
    const out = await runAlone({ ...base, hands: hands() }, d);
    expect(out.text).toBe("None of your suppliers have products saved yet.");
    expect(d.seen).toHaveLength(1);
  });

  it("never lets a claim stand when nothing was written", async () => {
    const d = deps([say("Added it."), say("Added it.")]);
    const out = await runAlone({ ...base, hands: hands() }, d);
    expect(out.text).toContain("Nothing on this page was changed");
    expect(out.card).toBeUndefined();
  });

  it("really writes, shows the rows, and takes the whole turn back with one Undo", async () => {
    saved.length = 0;
    const d = deps([call("save_thing", { name: "Luoqi" }), call("save_thing", { name: "Hoodie", price: 1 }), call("save_thing", { name: "Hoodie", price: 2 }), say("Both are in.")]);
    const out = await runAlone({ ...base, hands: hands() }, d);
    expect(out.text).toBe("Both are in.");
    expect(out.card?.rows).toEqual([{ name: "Luoqi", figure: "" }, { name: "Hoodie", figure: "2" }]);
    expect(new Set(saved).size).toBe(1);
    expect(await out.card?.undo?.()).toBe(`undid ${saved[0]}`);
    // The page moved under the brain, so each thought reads it again.
    expect(d.seen[0].system).toContain("0 on the page");
    expect(d.seen[3].system).toContain("3 on the page");
  });

  it("never reports saved work as a failure when the brain drops out after it", async () => {
    const d = deps([call("save_thing", { name: "Luoqi" }), new Error("no brain")]);
    const out = await runAlone({ ...base, hands: hands() }, d);
    expect(out.text).toBe("Saved Luoqi.");
    expect(out.card?.rows).toHaveLength(1);
  });

  it("still saves a plain sentence when every brain is down", async () => {
    const d = deps([new Error("no brain")]);
    const out = await runAlone({ ...base, hands: hands({ offline: () => ({ name: "save_thing", args: { name: "Luoqi" } }) }) }, d);
    expect(out.text).toBe("Saved Luoqi.");
    expect(out.note).toContain("Every AI was busy");
  });

  it("says what broke when there is nothing it can read either", async () => {
    await expect(runAlone({ ...base, hands: hands({ offline: () => null }) }, deps([new Error("no brain")]))).rejects.toThrow("no brain");
  });

  it("does the write itself when the brain promises and saves nothing", async () => {
    const d = deps([say("Ok, I'll add that vendor for you.")]);
    const out = await runAlone({ ...base, hands: hands({ offline: () => ({ name: "save_thing", args: { name: "Luoqi" } }) }) }, d);
    expect(out.card?.rows).toHaveLength(1);
    expect(out.text).not.toContain("I'll add");
  });

  it("leaves a plain answer alone when there is nothing to save", async () => {
    const d = deps([say("The first one is better.")]);
    const out = await runAlone({ ...base, hands: hands({ offline: () => null }) }, d);
    expect(out.text).toBe("The first one is better.");
    expect(out.card).toBeUndefined();
  });
});
