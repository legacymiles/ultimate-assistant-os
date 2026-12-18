import type { Metadata } from "next";

import MotionLab from "@/components/motion-lab/MotionLab";

export const metadata: Metadata = {
  title: "Motion Lab — a song becomes a world",
  // Kept under 160 characters: longer and a search result cuts it mid-sentence.
  description:
    "Upload a song. Motion Lab hears every kick, snare and note, and builds a 3D film whose bounces, objects and worlds land on them.",
  // The owner's own songs and projects are in here.
  robots: { index: false, follow: false },
};

export default function Page() {
  return <MotionLab />;
}
