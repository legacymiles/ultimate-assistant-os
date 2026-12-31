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
import { appsByCategory, frontPageApps } from "@/lib/front-page/apps";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Big Homie AI — one chat, fifty apps",
  description:
    "Fifty finished apps and studios behind one chat: music videos, websites, trading tools, " +
    "games, a cookbook. Free, no card. Say what you want made and the app that answers comes forward.",
  openGraph: {
    title: "Big Homie AI — one chat, fifty apps",
    description:
      "Fifty finished apps and studios behind one chat. Free, no card. Say what you want made.",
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
