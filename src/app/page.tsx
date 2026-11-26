import { redirect } from "next/navigation";
import { JARVIS_PLUGINS } from "@/lib/nav";

// ---------------------------------------------------------------------------
// The hub's front page is retired (owner's call, 2026-11-25).
//
// It was "Explore the workshop": a gallery of whatever had not yet moved into
// Jarvis. In practice nobody started a day there — every app was opened from
// Jarvis's App plugins page — and the only time it appeared was when an app's
// back button threw you out to it, which is the thing it was removed for.
//
// So `/` is now a redirect, not a page. The apps it still held moved into
// PLUGIN_SLUGS (src/lib/studio/plugins.ts), so nothing lost its front door.
// Old links, bookmarks and the PWA start_url all land on App plugins.
// ---------------------------------------------------------------------------

export default function Page() {
  redirect(JARVIS_PLUGINS);
}
