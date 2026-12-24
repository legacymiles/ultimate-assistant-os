import type { Metadata } from "next";
import { SelfImprovingApp } from "@/components/self-improving/SelfImprovingApp";

// Projects Timeline is now Self-Improving Apps: the apps, the improvements
// waiting on a yes or a no, a chat to add your own, the 24/7 Queue, and the
// original timeline as its History section.

const TITLE = "Self-Improving Apps · Ultimate Assistant OS";
const BLURB =
  "Every app you have built, what should happen to each one next, and a yes or no on each — with the 24/7 Queue and the full shipped history in the same place.";

export const metadata: Metadata = {
  title: TITLE,
  description: BLURB,
  // Private, so it stays out of search — but the link still gets sent to
  // people, and a bare grey rectangle in a message is a link nobody opens.
  robots: { index: false, follow: false },
  alternates: { canonical: "/apps/projects-timeline" },
  openGraph: {
    title: TITLE,
    description: "Every app graded against its own record, and what to fix next. It looks again every minute.",
    url: "/apps/projects-timeline",
    siteName: "Ultimate Assistant OS",
    type: "website",
    images: [
      {
        url: "/og/self-improving-apps.png",
        width: 1200,
        height: 630,
        alt: "Self-Improving Apps: 136 waiting, 54 apps, 6 need you, rescanned every 60 seconds",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: "Every app graded against its own record, and what to fix next.",
    images: ["/og/self-improving-apps.png"],
  },
};

export default function Page() {
  return <SelfImprovingApp />;
}
