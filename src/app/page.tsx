import { redirect } from "next/navigation";
import { JARVIS_HOME } from "@/lib/nav";

// ---------------------------------------------------------------------------
// `/` is a redirect, not a page.
//
// The old front page ("Explore the workshop") was retired 2026-11-25 and `/`
// pointed at App plugins instead. That was wrong (owner, 2026-12-16): App
// plugins is a shelf of every app, not somewhere a day starts, so opening
// bighomieai.com meant landing in a list and navigating out of it.
//
// `/` now lands on the homepage — Jarvis's Home pane: the greeting, the
// starred apps, and the widgets with their paste boxes. App plugins is still
// one tap away in the rail, and still the fallback a back button uses
// (JARVIS_PLUGINS in lib/nav.ts), because "back" out of an app means the shelf
// it came from.
// ---------------------------------------------------------------------------

export default function Page() {
  redirect(JARVIS_HOME);
}
