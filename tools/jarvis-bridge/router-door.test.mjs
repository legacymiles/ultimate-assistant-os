import { afterEach, describe, expect, it } from "vitest";
import { forgetRefusals, modelsFor, openRouterDoor } from "./router-door.mjs";

const KEY = "sk-or-test-000000000000";
const sse = (...events) => new Response(events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
const words = (t) => ({ choices: [{ delta: { content: t } }] });
const router = {
  readRequest: (b) => b,
  planRoute: () => ({ models: ["a/one:free", "paid/model", "b/two:free"] }),
  freeFallback: () => ["a/one:free", "b/two:free"],
};
let door;
afterEach(() => { door?.close(); forgetRefusals(); });

const ask = (d, { token = d.token, body = {} } = {}) =>
  fetch(`${d.url}/chat/completions`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ model: "router", stream: true, messages: [{ role: "user", content: "hi" }], ...body }) });

describe("which models", () => {
  it("leaves the router's paid rungs out", async () => {
    const m = await modelsFor({ messages: [] }, { router });
    expect(m.slice(0, 2)).toEqual(["a/one:free", "b/two:free"]);
    expect(m).not.toContain("paid/model");
  });
  it("puts a named model first, paid or not, with only free ones behind it", async () => {
    const m = await modelsFor({ messages: [] }, { router, pick: "paid/named" });
    expect(m[0]).toBe("paid/named");
    expect(m.slice(1).every((x) => x.endsWith(":free") || x === "openrouter/free")).toBe(true);
  });
  it("uses the hub's real router, and every model it gives is free", async () => {
    const m = await modelsFor({ messages: [{ role: "user", content: "hi" }], tools: [] });
    expect(m).toContain("prime-intellect/intellect-4:free");
    expect(m.every((x) => x.endsWith(":free") || x === "openrouter/free")).toBe(true);
  });
});

describe("the door", () => {
  it("refuses a caller without the thread's token, and calls nobody", async () => {
    let called = 0;
    door = await openRouterDoor({ key: KEY, router, fetchImpl: async () => { called += 1; return sse(words("x")); } });
    expect((await ask(door, { token: "nope" })).status).toBe(401);
    expect(called).toBe(0);
  });
  it("moves a refused step to the next model and passes only that answer on", async () => {
    const tried = [];
    const notes = [];
    door = await openRouterDoor({
      key: KEY, router, onNote: (t) => notes.push(t),
      fetchImpl: async (_u, init) => {
        const { model } = JSON.parse(init.body);
        tried.push(model);
        return model === "a/one:free" ? Response.json({ error: { message: "busy" } }, { status: 429 }) : sse(words("hello"), "[DONE]");
      },
    });
    const text = await (await ask(door)).text();
    expect(tried).toEqual(["a/one:free", "b/two:free"]);
    expect(text).toContain("hello");
    expect(notes[0]).toMatch(/a\/one:free.*busy/);
    // The busy one is asked last next time.
    tried.length = 0;
    await (await ask(door)).text();
    expect(tried).toEqual(["b/two:free"]);
  });
  it("moves on when a model opens the stream and then fails or says nothing", async () => {
    const replies = [sse({ error: { message: "upstream died" } }), sse("[DONE]"), sse(words("third"))];
    door = await openRouterDoor({ key: KEY, router, fetchImpl: async () => replies.shift() });
    const text = await (await ask(door)).text();
    expect(text).toContain("third");
    expect(text).not.toContain("upstream died");
  });
  it("blanks key values out of what it sends", async () => {
    let sent = "";
    door = await openRouterDoor({ key: KEY, router, fetchImpl: async (_u, init) => { sent = init.body; return sse(words("ok")); } });
    await (await ask(door, { body: { messages: [{ role: "user", content: `the key is ${KEY}` }] } })).text();
    expect(sent).not.toContain(KEY);
    expect(sent).toContain("[hidden key]");
  });
  it("says rate limit when nobody can answer, so a build is parked and resumed", async () => {
    door = await openRouterDoor({ key: KEY, router, fetchImpl: async () => Response.json({ error: { message: "busy" } }, { status: 429 }) });
    const res = await ask(door);
    expect(res.status).toBe(429);
    expect((await res.json()).error.message).toMatch(/rate limit/);
  });
});
