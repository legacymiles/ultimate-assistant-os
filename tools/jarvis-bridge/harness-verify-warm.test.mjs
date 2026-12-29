import { describe, expect, it } from "vitest";
import { warmUp } from "./harness-verify-run.mjs";

describe("warming a dev preview before it is timed", () => {
  it("asks for each page once, and a page that fails does not stop the rest", async () => {
    const asked = [];
    const get = async (u) => { asked.push(u); if (u.endsWith("/a")) throw new Error("no"); return new Response("ok"); };
    await warmUp("http://x", ["/", "/a", "/", "/b"], undefined, { get });
    expect(asked).toEqual(["http://x/", "http://x/a", "http://x/b"]);
  });
  it("stops when the check is called off", async () => {
    const asked = [];
    await warmUp("http://x", ["/"], AbortSignal.abort(), { get: async (u) => { asked.push(u); } });
    expect(asked).toEqual([]);
  });
});
