import type { Metadata, Viewport } from "next";
import "./globals.css";
import { IdentityBoundary } from "@/components/IdentityBoundary";
import { ErrorReporter } from "@/components/ErrorReporter";
import { BackNav } from "@/components/BackNav";
import { VoiceProvider } from "@/components/voice/VoiceProvider";
import { TutorialRunner } from "@/components/tutorial-studio/TutorialRunner";

// The hub's own identity. Every app page sets its own full title
// ("Jarvis · Ultimate Assistant OS"), so this is the default for `/` and for
// anything that does not — it must name the hub, not whichever app happened to
// be built first. It said "Projects Timeline" until 2026-11-07, which is what
// the browser tab, a link preview and anyone cloning the repo all read.
export const metadata: Metadata = {
  title: "Ultimate Assistant OS",
  description:
    "One hub for every app: AI assistants and agents, video and music studios, image tools, automations, websites and trading — all in one place.",
};

export const viewport: Viewport = {
  themeColor: "#0a0b0f",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <IdentityBoundary />
        <ErrorReporter />
        {/* Every `data-back` link steps the browser back instead of throwing
            the owner out to a front page (components/BackNav.tsx). */}
        <BackNav />
        {/* One mount is what makes every app in the hub tutorial-able, instead
            of 48 help pages. It renders nothing at all on an app with no
            APPROVED tutorial, and only loads driver.js when a tour starts
            (components/tutorial-studio/TutorialRunner.tsx). */}
        <TutorialRunner />
        {/* One always-listening voice for every owner page: it talks to
            whichever chat or harness thread is in use (components/voice). */}
        <VoiceProvider>{children}</VoiceProvider>
      </body>
    </html>
  );
}
