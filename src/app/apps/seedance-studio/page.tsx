import { SeedanceStudio } from "@/components/seedance/SeedanceStudio";
import { CinemaCreate } from "@/components/seedance/create/CinemaCreate";

export const metadata = {
  title: "Music Video Studio · Ultimate Assistant OS",
  description:
    "Drop a song and a few photos, say what it should feel like, and Jarvis directs, films and edits the music video. Director mode opens the full editor.",
};

/**
 * Create (the one-click chat) is the front door. The editor is Director mode,
 * reached only from the button on Create — the owner's rule, 2026-12-02.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return mode === "director" ? <SeedanceStudio /> : <CinemaCreate />;
}
