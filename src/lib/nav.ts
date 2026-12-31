// ---------------------------------------------------------------------------
// Where "back" goes.
//
// Until 2026-11-25 every app's back button was a hard `href="/"` — the hub's
// front page. That made "back" mean "throw me out to a page I never use", from
// an app you had reached in three clicks from somewhere else. Two things
// changed, and this file is the first half of both:
//
//   JARVIS_PLUGINS  the one place an app belongs to now — Jarvis's App plugins
//                   page. It is the FALLBACK, used when there is nowhere to go
//                   back to (a link opened in a fresh tab, a bookmark).
//
//   data-back       any link carrying it is a back button: BackNav
//                   (components/BackNav.tsx) intercepts the click and steps the
//                   browser back one page instead. The href stays real so
//                   middle-click, "open in new tab" and a cold load still work.
//
// Keeping the href rather than making back buttons <button>s is deliberate: a
// back control that is not a link cannot be opened in a new tab, and screen
// readers announce it as an action with no destination.
// ---------------------------------------------------------------------------

import { PUBLIC_HOME, isOwner } from "@/lib/hubAccess";

/** Jarvis's App plugins page — the shelf every app sits on. */
export const JARVIS_PLUGINS = "/apps/jarvis?tab=plugins";

/**
 * The homepage: Jarvis's Home pane — the greeting, the starred apps and the
 * widgets. The PWA opens here, and so does `/` once it knows who you are
 * (owner, 2026-12-16). Since 2026-12-30 `/` itself is the public pitch, so
 * that hop is a redirect in the middleware rather than the page's own job —
 * see `homeFor` below.
 *
 * It is `/apps/jarvis` with no hash on purpose: the shell's default tab is the
 * Dashboard and the Dashboard's default pane is Home, so a bare address is
 * already the homepage and nothing has to be re-read from the URL.
 */
export const JARVIS_HOME = "/apps/jarvis";

/**
 * Where a signed-in person's day starts.
 *
 * Since 2026-12-30 `/` is the public pitch, so anybody already signed in has
 * to be sent on from it. Two callers in the middleware want that answer — the
 * `/` fork and the `/login` fork — and they must not drift apart, so the rule
 * is one tested function rather than the same ternary written twice.
 *
 * It lives in this file rather than in hubAccess because hubAccess is imported
 * by `scripts/app-records.mjs` through Node's own type stripping, which
 * resolves no `@/` alias; a browser-only module may import freely, a module
 * those scripts read may not.
 */
export function homeFor(email: string | undefined | null, owners: readonly string[]): string {
  return isOwner(email, owners) ? JARVIS_HOME : PUBLIC_HOME;
}
