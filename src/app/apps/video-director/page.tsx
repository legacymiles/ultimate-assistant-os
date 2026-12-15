import type { Metadata } from "next";
import VideoDirector from "@/components/video-director/VideoDirector";

// Video Director Chat — a card on Jarvis › App plugins. Owner-only like the
// rest of the hub (middleware).

export const metadata: Metadata = {
  title: "Video Director Chat · Ultimate Assistant OS",
  description: "A specialist film director for every kind of video: plan, cast, storyboard and render free on your own GPU.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <VideoDirector />;
}
