import type { Metadata } from "next";
import ExploreApp from "@/components/dtf/create/ExploreApp";

export const metadata: Metadata = {
  title: "Explore styles",
  description: "Every shirt style you've saved and the shop's starters — search, favourite, and use any of them on a new design.",
};

export default function Page() {
  return <ExploreApp />;
}
