import { describe, expect, it } from "vitest";
import { Fail, isId, route, sameSite } from "./http";

const req = (method: string, headers: Record<string, string> = {}) => new Request("https://bighomieai.com/api/images-videos/me", { method, headers });

describe("who may press the buttons", () => {
  it("lets our own pages, reads and machines through", () => {
    expect(sameSite(req("GET", { origin: "https://evil.example" }))).toBe(true);
    expect(sameSite(req("POST", { origin: "https://bighomieai.com" }))).toBe(true);
    expect(sameSite(req("POST"))).toBe(true);
  });
  it("stops another website", () => {
    expect(sameSite(req("POST", { origin: "https://evil.example" }))).toBe(false);
    expect(sameSite(req("DELETE", { origin: "null" }))).toBe(false);
    expect(sameSite(req("POST", { "sec-fetch-site": "cross-site" }))).toBe(false);
  });
  it("never runs the change", async () => {
    let ran = false;
    const press = route("test", async () => { ran = true; return {}; });
    const res = await press(req("POST", { origin: "https://evil.example" }), { params: Promise.resolve({}) });
    expect([res.status, ran]).toEqual([403, false]);
  });
  it("only takes real ids", () => {
    expect(isId("../../etc")).toBe(false);
    expect(new Fail(400, "x", "y").status).toBe(400);
  });
});
