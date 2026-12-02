import { describe, expect, it } from "vitest";
import { allowedOrigin } from "./origins.mjs";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

describe("who may send this renderer a job", () => {
  it("serves every address the hub answers on", () => {
    // The bug: only the vercel.app one was listed, so the owner's own domain
    // got a 403 and Studio reported the renderer as off while it was running.
    expect(allowedOrigin("https://bighomieai.com")).toBe(true);
    expect(allowedOrigin("https://www.bighomieai.com")).toBe(true);
    expect(allowedOrigin("https://ultimate-assistant-os.vercel.app")).toBe(true);
  });

  it("serves a local dev server on any port, and curl with no origin", () => {
    expect(allowedOrigin("http://localhost:3000")).toBe(true);
    expect(allowedOrigin("http://127.0.0.1:3219")).toBe(true);
    expect(allowedOrigin("http://localhost")).toBe(true);
    expect(allowedOrigin("")).toBe(true);
    expect(allowedOrigin(undefined)).toBe(true);
  });

  it("turns away a lookalike host", () => {
    for (const o of [
      "https://bighomieai.com.example.com",
      "https://notbighomieai.com",
      "https://bighomieai.com.evil",
      "https://evil.com/#https://bighomieai.com",
      "http://bighomieai.com",
      "https://ultimate-assistant-os.vercel.app.evil.com",
      "https://sub.bighomieai.com",
      "null",
    ]) {
      expect(allowedOrigin(o), o).toBe(false);
    }
  });

  it("matches the website's own list of hub addresses", () => {
    // frame.ts is the same list for the website; the two drifting apart is
    // exactly what caused the 403, so it is checked rather than remembered.
    const frame = readFileSync(join(HERE, "..", "..", "src", "lib", "client-review", "frame.ts"), "utf8");
    const hosts = [...frame.matchAll(/"([a-z0-9.-]+\.[a-z]{2,})"/g)].map((m) => m[1]);
    expect(hosts.length).toBeGreaterThan(0);
    for (const h of hosts) expect(allowedOrigin(`https://${h}`), h).toBe(true);
  });
});
