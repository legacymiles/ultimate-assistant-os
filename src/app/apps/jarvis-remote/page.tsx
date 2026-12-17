import type { Metadata, Viewport } from "next";
import { njDisplay as display, njMono as mono } from "@/lib/fonts";
import { JarvisRemoteApp } from "@/components/jarvis-remote/JarvisRemoteApp";

// Jarvis Remote — one remote for the things around you. Reachable by household
// members (any signed-in account with an invite); every API call checks who.

export const metadata: Metadata = {
  title: "Jarvis Remote",
  description: "One remote for the lights, TVs, speakers, fans, thermostats and plugs around you.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0a1020",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function Page() {
  return (
    <main className={`${display.variable} ${mono.variable}`}>
      <JarvisRemoteApp />
    </main>
  );
}
