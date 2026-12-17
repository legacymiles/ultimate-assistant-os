import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stripApiManifests, stubManifest } from "./cf-strip-manifests.mjs";

const manifest = (key) =>
  `globalThis.__RSC_MANIFEST=(globalThis.__RSC_MANIFEST||{});globalThis.__RSC_MANIFEST["${key}"]=` +
  JSON.stringify({ moduleLoading: { prefix: "/_next/" }, clientModules: { a: { id: "1" } }, entryCSSFiles: { b: [] } });

const run = (source) => {
  const g = {};
  new Function("globalThis", source)(g);
  return g.__RSC_MANIFEST;
};

describe("cf-strip-manifests", () => {
  it("empties the component maps and keeps the route key, including [id] routes", () => {
    const key = "/api/things/[id]/video/route";
    const out = run(stubManifest(manifest(key)));
    expect(out[key]).toEqual({ moduleLoading: { prefix: "/_next/" }, clientModules: {}, entryCSSFiles: {} });
  });

  it("leaves anything it does not recognise alone", () => {
    expect(stubManifest("module.exports = {}")).toBeNull();
  });

  it("never touches a page manifest", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-strip-"));
    fs.mkdirSync(path.join(dir, "x"));
    const route = path.join(dir, "x", "route_client-reference-manifest.js");
    const page = path.join(dir, "x", "page_client-reference-manifest.js");
    fs.writeFileSync(route, manifest("/api/x/route"));
    fs.writeFileSync(page, manifest("/api/x/page"));
    expect(stripApiManifests(dir)).toMatchObject({ files: 1, stripped: 1 });
    expect(fs.readFileSync(page, "utf8")).toBe(manifest("/api/x/page"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
