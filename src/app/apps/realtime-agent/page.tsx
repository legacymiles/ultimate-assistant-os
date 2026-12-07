import type { Metadata, Viewport } from "next";
import RealtimeAgent from "@/components/realtime-agent/RealtimeAgent";

// Realtime Agent — all three agents in one place: the Three.js face, the
// photoreal LiveTalking face on this PC, and the API agent (Anam). The rented
// RunPod GPU that used to be the third went on Dec 6 2026; nothing here can
// cost money now, and the idle auto-stop stays, to protect the free minutes
// rather than a bill.
//
// Owner-only like the rest of the hub: `routeAccess` in lib/hubAccess.ts
// defaults an unlisted path to "owner" and the middleware enforces it. It
// matters here because the page mints Anam session tokens.

export const metadata: Metadata = {
  title: "Realtime Agent · Ultimate Assistant OS",
  description:
    "Switch between your 3D agent, the photoreal agent on this PC and the API agent, and talk to whichever is up. All three are free, and the API one ends its session when you go quiet.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0a0b0f",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function Page() {
  return <RealtimeAgent />;
}
