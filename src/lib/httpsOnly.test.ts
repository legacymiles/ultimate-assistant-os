import { describe, expect, it } from "vitest";
import { httpsRedirect } from "./httpsOnly";

describe("httpsRedirect", () => {
  it("sends plain http on the live site to https, keeping path and query", () => {
    expect(httpsRedirect("bighomieai.com", "http", "/login?next=%2F")).toBe("https://bighomieai.com/login?next=%2F");
    expect(httpsRedirect("www.bighomieai.com", "http", "/")).toBe("https://www.bighomieai.com/");
    expect(httpsRedirect("BigHomieAI.com:80", "http", "/")).toBe("https://bighomieai.com/");
  });

  it("leaves https alone, so it cannot loop", () => {
    expect(httpsRedirect("bighomieai.com", "https", "/")).toBeNull();
    expect(httpsRedirect("bighomieai.com", "https, http", "/")).toBeNull();
    expect(httpsRedirect("bighomieai.com", null, "/")).toBeNull();
  });

  it("never touches a development or other host", () => {
    for (const host of ["localhost:3000", "127.0.0.1:3212", "100.102.55.36:3212", "evil-bighomieai.com", "bighomieai.com.evil.test", null]) {
      expect(httpsRedirect(host, "http", "/"), String(host)).toBeNull();
    }
  });
});
