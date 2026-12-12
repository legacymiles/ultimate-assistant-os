import type { Metadata } from "next";
import GodsArmyClient from "./GodsArmyClient";

export const metadata: Metadata = {
  title: "God's Army · Son of the Highest",
  description:
    "A third-person arena shooter where your team sees angels and the other team sees demons. Thirteen soldiers, six maps, six modes and bots that fight back.",
  openGraph: {
    title: "God's Army · Son of the Highest",
    description: "Angels vs demons, third-person arena shooter. Your team sees angels; theirs sees demons.",
    images: [{ url: "/game-studio/assets/gods-army-arena.webp", width: 1280, height: 720 }],
  },
};

export default function Page() {
  return <GodsArmyClient />;
}
