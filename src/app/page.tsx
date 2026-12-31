// ---------------------------------------------------------------------------
// `/` — the public front page.
//
// History, because this route has moved twice. The old front page ("Explore
// the workshop") was retired 2026-11-25 and `/` pointed at App plugins; that
// was wrong (owner, 2026-12-16) because App plugins is a shelf, not somewhere
// a day starts, so `/` became a redirect to Jarvis's Home pane.
//
// Both of those only ever answered the OWNER. For everybody else `/` was
// owner-only in the middleware, so bighomieai.com showed a stranger a sign-in
// box and nothing else — fifty finished apps behind a door with no sign on it.
//
// So `/` is two things now, decided here on the server:
//   signed in   → straight on to where that person's day starts, exactly as
//                 before. The owner gets Jarvis Home; anybody else gets the
//                 public home. Neither sees the pitch; they have already read it.
//   signed out  → this page.
//
// The fork is in the MIDDLEWARE, which already has the session in hand on
// every request. This page is therefore a plain static prerender: a stranger
// is the common case and gets it off the edge with nothing to render, and the
// redirect does not quietly depend on whether Supabase's keys were set at
// build time (they were not here, which turned the route static and would
// otherwise have stranded the owner on the pitch).
// ---------------------------------------------------------------------------

import FrontPage from "@/components/front-page/FrontPage";
import { fpDisplay, fpMono, fpText } from "@/lib/fonts";
import { appCount, appsByCategory, frontPageApps } from "@/lib/front-page/apps";
import type { Metadata } from "next";

// Counted, not typed. The page's own headline has always read the catalog, but
// this block said "fifty" in words — and Legacy Line shipped the same evening,
// making it fifty-one. A number in the title is a claim a stranger checks
// against the page in front of them, so it comes from the same place the page
// does and cannot drift again.
const N = appCount();
const TITLE = `Big Homie AI — one chat, ${N} apps`;

export const metadata: Metadata = {
  title: TITLE,
  description:
    `${N} finished apps and studios behind one chat: music videos, websites, trading tools, ` +
    "games, a cookbook. Free, no card. Say what you want made and the app that answers comes forward.",
  openGraph: {
    title: TITLE,
    description: `${N} finished apps and studios behind one chat. Free, no card. Say what you want made.`,
    type: "website",
  },
};

export default function Page() {
  const apps = frontPageApps();
  return (
    // The three faces are bound here rather than in the layout: they are this
    // page's, and the rest of the site must not pay for them.
    <div
      className={`${fpDisplay.variable} ${fpText.variable} ${fpMono.variable}`}
    >
      <FrontPage apps={apps} chapters={appsByCategory(apps)} />
    </div>
  );
}
