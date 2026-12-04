import type { Metadata, Viewport } from "next";
import { njDisplay as display, njMono as mono } from "@/lib/fonts";
import { TutorialStudioApp } from "@/components/tutorial-studio/TutorialStudioApp";

// Jarvis Tutorials — interactive, step-by-step walk-throughs for any app in
// the hub, written by Jarvis from what is actually on the screen and approved
// by the owner before anyone sees them. The tours themselves run from the root
// layout's TutorialRunner, so this page is only where they are made.
//
// The route stays /apps/tutorial-studio: it is in saved tutorials, in the
// per-account document's name and in any link already shared.
//
// Session-gated by middleware like the rest of the hub; never indexed.

export const metadata: Metadata = {
  title: "Jarvis Tutorials · Ultimate Assistant OS",
  description:
    "Interactive walk-throughs for every app in the hub: Jarvis writes the steps from the buttons really on the screen, you preview them on the real app, and nothing publishes until you approve it.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0a0b0f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function Page() {
  return (
    <main className={`${display.variable} ${mono.variable}`}>
      <TutorialStudioApp />
    </main>
  );
}
