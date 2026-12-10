import type { Metadata } from "next";
import GodsArmyClient from "./GodsArmyClient";

export const metadata: Metadata = {
  title: "God's Army · Son of the Highest",
  description:
    "An online arena shooter where your team sees angels and the other team sees demons. Twelve animal fighters, six maps, five modes, bots that actually fight, and rooms you can share with a link.",
};

export default function Page() {
  return <GodsArmyClient />;
}
