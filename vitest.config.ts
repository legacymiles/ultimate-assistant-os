import { defineConfig } from "vitest/config";
import path from "node:path";

// src/lib/auteur/director/director.test.ts is excluded, not converted. It
// predates this config, is written against `node:test`, and already fails on
// its own because Node's ESM loader rejects the extensionless relative imports
// used throughout this codebase. Making it run would mean adding ".ts" to
// imports in production source, which is a large edit to app code in service of
// a test runner. Left exactly as found.
export default defineConfig({
  // The app uses the automatic JSX runtime (Next's default). Vitest's esbuild
  // defaults to the classic runtime, which fails on components that do not
  // import React — the new render smoke tests are exactly those components.
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    exclude: ["**/node_modules/**", "src/lib/auteur/director/director.test.ts"],
  },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
});
