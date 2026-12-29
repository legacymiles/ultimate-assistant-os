import type { Metadata, Viewport } from "next";
import "./globals.css";
import { IdentityBoundary } from "@/components/IdentityBoundary";
import { ErrorReporter } from "@/components/ErrorReporter";
import { FailureToasts } from "@/components/FailureToasts";
import { JarvisWake } from "@/components/jarvis-chat/JarvisWake";
import { BackNav } from "@/components/BackNav";
import { VoiceProvider } from "@/components/voice/VoiceProvider";

// The hub's own identity. Every app page sets its own full title
// ("Jarvis · Ultimate Assistant OS"), so this is the default for `/` and for
// anything that does not — it must name the hub, not whichever app happened to
// be built first. It said "Projects Timeline" until 2026-11-07, which is what
// the browser tab, a link preview and anyone cloning the repo all read.
export const metadata: Metadata = {
  // Relative openGraph/canonical urls need a base, or they are dropped.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://bighomieai.com"),
  title: "Ultimate Assistant OS",
  description:
    "One hub for every app: AI assistants and agents, video and music studios, image tools, automations, websites and trading — all in one place.",
};

export const viewport: Viewport = {
  themeColor: "#0a0b0f",
  width: "device-width",
  initialScale: 1,
  // No maximumScale and no userScalable:false. Locking zoom is an axe
  // violation on every page here ("Zooming and scaling must not be disabled"),
  // and these apps are full of small mono numbers on a phone — pinch-to-zoom
  // is exactly the fallback that was being taken away. iOS has not needed the
  // lock since the 300ms tap delay went, and every input in this app is 16px+,
  // so nothing auto-zooms on focus either.
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <IdentityBoundary />
        <ErrorReporter />
        {/* Every showFailure() lands here: plain words and a real button, so
            no failure is a dead end (components/FailureToasts.tsx). */}
        <FailureToasts />
        {/* Asks once, on arrival, whether there is a brain to answer with —
            so no chat on any page finds out mid-sentence (jarvis-chat/wake). */}
        <JarvisWake />
        {/* Every `data-back` link steps the browser back instead of throwing
            the owner out to a front page (components/BackNav.tsx). */}
        <BackNav />
        {/* One always-listening voice for every owner page: it talks to
            whichever chat or harness thread is in use (components/voice). */}
        <VoiceProvider>{children}</VoiceProvider>
      </body>
    </html>
  );
}
