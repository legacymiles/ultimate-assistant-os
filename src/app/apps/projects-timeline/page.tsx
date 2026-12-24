import { SelfImprovingApp } from "@/components/self-improving/SelfImprovingApp";

// Projects Timeline is now Self-Improving Apps: the apps, the improvements
// waiting on a yes or a no, a chat to add your own, the 24/7 Queue, and the
// original timeline as its History section.

export const metadata = {
  title: "Self-Improving Apps · Ultimate Assistant OS",
  description:
    "Every app you have built, what should happen to each one next, and a yes or no on each — with the 24/7 Queue and the full shipped history in the same place.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <SelfImprovingApp />;
}
