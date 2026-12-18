import type { Metadata } from "next";

import { DiscoveryApp } from "@/components/discovery/DiscoveryApp";

export const metadata: Metadata = {
  title: "Discovery — what's around you",
  description:
    "An interactive map of everything near you: places, events, deals, birthday freebies, the cheapest fuel on your route and your rewards cards, with a local concierge that answers from real listings.",
};

export default function DiscoveryPage() {
  return <DiscoveryApp />;
}
