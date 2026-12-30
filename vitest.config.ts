import { defineConfig } from "vitest/config";
import path from "node:path";

// src/lib/auteur/director/director.test.ts is excluded, not converted. It
// predates this config, is written against `node:test`, and already fails on
// its own because Node's ESM loader rejects the extensionless relative imports
// used throughout this codebase. Making it run would mean adding ".ts" to
// imports in production source, which is a large edit to app code in service of
// a test runner. Left exactly as found.
export default defineConfig({
  plugins: [
    // Six suites collected ZERO tests, silently, because of this: a plain-Node
    // script that starts with `#!/usr/bin/env node` is valid to Node, but
    // vite-node wraps every module it loads in a function, and a hashbang is
    // only legal at byte 0 of a file. The wrapped copy throws "Invalid or
    // unexpected token", vitest reports it against the IMPORTING test, and the
    // suite quietly stops running — including `hookParity`, the guard that
    // stops the Claude Code hook's credential scrubber drifting weaker than
    // the app's. A dead guard is worse than no guard, so: strip the hashbang
    // on the way in. It is a comment to Node and meaningless to a test.
    {
      name: "strip-hashbang",
      enforce: "pre" as const,
      transform(code: string, id: string) {
        if (!/\.mjs($|\?)/.test(id) || !code.startsWith("#!")) return null;
        // Replaced by a blank line, so every later line keeps its number.
        return { code: code.replace(/^#![^\n]*/, ""), map: null };
      },
    },
  ],
  // The app uses the automatic JSX runtime (Next's default). Vitest's esbuild
  // defaults to the classic runtime, which fails on components that do not
  // import React — the profile render smoke tests are exactly those components.
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    // The gate went red on `references.test.ts > names a download after the
    // title, safely`, a test that asserts prettyBytes(2048) === "2 KB" and
    // nothing else: no network, no disk, no timers. Run on its own it finishes
    // in 381ms. It blew the 5s default because the machine was running 64 node
    // processes and three copies of the verify gate at once, and a test that
    // opens with `await import("./gallery")` spends the wait on vite
    // transforming that module -- first-import cost, charged to the test.
    //
    // So the number is not about how slow any test is; it is headroom for a
    // busy laptop, where the alternative is a red gate that blocks a session
    // over another session's dev servers. All it costs is that a test which
    // genuinely hangs takes 20s to say so instead of 5s.
    testTimeout: 20000,
    hookTimeout: 20000,
    // tools/jarvis-bridge holds logic that runs UNATTENDED on the owner's
    // machine -- the 24/7 agent runner's permission policy above all -- so it
    // is tested like everything else rather than trusted for living outside
    // src. Scoped to that one folder on purpose: other tools (unreal-builder)
    // ship tests written against `node:test`, which vitest collects and then
    // reports as empty suites.
    // scripts/build-lock keeps parallel `next build`s from corrupting one .next —
    // every session's Stop hook depends on it, so it is tested too. Named, not
    // globbed, for the same reason as above.
    // tools/studio-bridge turns a music video's edit list into ffmpeg graphs; its
    // tests (vitest syntax) are what hold every catalog "post" technique to being real.
    // tools/jarvis-flow spends a daily quota that cannot be bought back: if its
    // ledger is wrong it burns Nano Banana 3 calls the owner does not have, and
    // the 24h-from-first-generation window is not a boundary you can check by
    // hand without waiting a day. Pure logic, tested; the browser half is not.
    include: ["src/**/*.test.ts", "tools/jarvis-bridge/*.test.mjs", "tools/jarvis-bridge/remote/*.test.mjs", "scripts/build-lock.test.mjs", "scripts/cf-strip-manifests.test.mjs", "scripts/verify-gate-sweep.test.mjs", "tools/studio-bridge/*.test.mjs", "tools/jarvis-flow/*.test.mjs", "tools/gflow-video/*.test.mjs", "tools/3d-builds/*.test.mjs"],

    exclude: ["**/node_modules/**", "src/lib/auteur/director/director.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // See test/stubs/server-only.ts — without this, importing any
      // `server-only` module throws at collection time.
      "server-only": path.resolve(__dirname, "test/stubs/server-only.ts"),
    },
  },
});
