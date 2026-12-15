import { EaWorld } from "@/components/ea-world/EaWorld";
import { isStudio } from "@/lib/ea-world/studios";

export const metadata = {
  title: "Expert Advisor World · Ultimate Assistant OS",
  description:
    "Several studios behind one front door: bring an EA in and find out what it is, what will kill it "
    + "and what to steal; keep what you learn in four ledgers; and assemble any of it into one build "
    + "prompt that names its own contradictions.",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ studio?: string }>;
}) {
  // `?studio=` is how Jarvis, and any link, points at one studio in particular.
  // Null — no studio, or one that is not a studio — means the shell resumes
  // whichever was last open.
  const { studio } = await searchParams;
  return <EaWorld initialStudio={isStudio(studio) ? studio : null} />;
}
