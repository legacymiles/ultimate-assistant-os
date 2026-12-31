// ---------------------------------------------------------------------------
// What the public front page knows about the apps behind it.
//
// The claim the page makes — "one chat, and every one of these already exists"
// — is only true while the list is true, so nothing here is written down
// twice. The apps, their names, their one-line tags and the count beside the
// claim are all read from `src/lib/catalog.ts` at build time. Add an app to
// PROJECTS and it is on the front page; the count goes up by itself.
//
// Only apps that are `live` AND have a route are listed: a visitor who has not
// signed in should never be shown a name they cannot reach. `UNPREVIEWABLE` is
// deliberately NOT filtered out here — it governs whether the carousel may
// FRAME an app (which would poll the owner's devices or open their uploads),
// not whether its name may be read. The front page shows names and tags only.
// ---------------------------------------------------------------------------

import { CATEGORIES, PROJECTS, previewFor, type Category } from "@/lib/catalog";
import { routeAccess } from "@/lib/hubAccess";

export interface FrontPageApp {
  slug: string;
  title: string;
  /** The catalog's one-liner, already written for a stranger. */
  tag: string;
  category: Category;
  href: string;
  /**
   * True when a stranger can open this app right now, with no account.
   *
   * Asked of `routeAccess` rather than written down here, because the answer
   * is the middleware's to give and it moves: opening an app to the public is
   * one edit in `hubAccess.ts`, and a list copied into the front page would
   * start lying the day after that edit. A page that invites someone into an
   * app and drops them on a sign-in wall is the dead end the house rules
   * forbid, so this is the flag the invitation is built on.
   */
  openNow: boolean;
  /**
   * True when the page may run this app in place, on the near plane, instead
   * of sending the visitor away to it.
   *
   * Two conditions, and both are somebody else's rule rather than this file's:
   * `openNow`, so there is no sign-in wall inside the frame; and the catalog's
   * own `previewFor`, which already says which apps must never be framed —
   * Jarvis Remote would show the owner's devices and poll them, and it is on
   * that list for exactly that reason even though its route is public.
   */
  framable: boolean;
}

export interface FrontPageCategory {
  name: Category;
  apps: FrontPageApp[];
}

/** Every app a signed-out visitor may be told about, catalog order. */
export function frontPageApps(): FrontPageApp[] {
  return PROJECTS.filter(
    (p) => p.status === "live" && (p.appUrl || p.externalUrl),
  ).map((p) => {
    const href = (p.appUrl || p.externalUrl) as string;
    const openNow = routeAccess(href, EMPTY) === "public";
    return {
      slug: p.slug,
      title: p.title,
      tag: p.tag || firstSentence(p.overview),
      category: p.category,
      href,
      openNow,
      framable: openNow && Boolean(p.appUrl) && previewFor(p)?.kind === "live",
    };
  });
}

/**
 * The same apps as category chapters, empty categories dropped. The page
 * scrolls through these one chapter at a time, so the order is the catalog's
 * own (`CATEGORIES`) rather than anything this file invents.
 */
export function appsByCategory(
  apps: FrontPageApp[] = frontPageApps(),
): FrontPageCategory[] {
  return CATEGORIES.map((name) => ({
    name,
    apps: apps.filter((a) => a.category === name),
  })).filter((c) => c.apps.length > 0);
}

/** The number set in mono beside the claim. Never typed by hand. */
export function appCount(apps: FrontPageApp[] = frontPageApps()): number {
  return apps.length;
}

/** Apps anyone can open now — the ones the page may actually invite you into. */
export function openApps(
  apps: FrontPageApp[] = frontPageApps(),
): FrontPageApp[] {
  return apps.filter((a) => a.openNow);
}

/** `routeAccess` wants the set of token paths; the front page grants none. */
const EMPTY: ReadonlySet<string> = new Set<string>();

/** The first sentence of an overview, for the few apps with no `tag`. */
function firstSentence(overview: string): string {
  const cut = overview.indexOf(". ");
  return cut === -1 ? overview : overview.slice(0, cut + 1);
}
