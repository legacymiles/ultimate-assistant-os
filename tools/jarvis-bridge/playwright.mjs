// ---------------------------------------------------------------------------
// The one door to Playwright.
//
// The bridge installs its OWN Playwright — see `dependencies` in this folder's
// package.json — and every browser it opens must come from there. Import it
// through here, never with a bare `import("playwright")`.
//
// Why, in one story. A bare import walks UP the folder chain until it finds a
// node_modules holding the package, and it does not stop at the repository.
// This PC has a stray `C:\Users\honey\node_modules` (playwright-extra and a
// stealth plugin, installed for something else entirely), so a bare import
// made from anywhere under the home folder finds THAT copy — a different
// Playwright than this package declares.
//
// The verify gate runs its throwaway checkout under %TEMP%, which is inside
// the home folder, and the bridge's own node_modules is not installed there.
// So the gate's browser crawls ran against a Playwright nobody chose, while
// CI — which has no such folder — skipped those tests entirely. The result was
// a gate that went red on commits CI passed, over a failure that could not be
// reproduced in the repository at all.
//
// Resolving from this file instead makes the answer the same everywhere: the
// browser tests and crawls run when the bridge is installed, and skip when it
// is not. A check that cannot run says so; it never quietly runs on something
// else.
// ---------------------------------------------------------------------------

import { existsSync } from "node:fs";

/** Is the bridge's own Playwright installed in this checkout? */
export const HAS_PLAYWRIGHT = existsSync(new URL("node_modules/playwright/package.json", import.meta.url));

/** Where to send someone whose checkout has no browser. */
export const INSTALL_PLAYWRIGHT =
  "Playwright is not installed for the bridge. Run `npm install` in tools/jarvis-bridge, then `npm run install-browser`.";

/**
 * The bridge's Playwright, or a plain-English error.
 *
 * Callers that only want to know whether a browser is possible should read
 * HAS_PLAYWRIGHT rather than catching this.
 */
export async function loadPlaywright() {
  if (!HAS_PLAYWRIGHT) throw new Error(INSTALL_PLAYWRIGHT);
  return import("playwright");
}
