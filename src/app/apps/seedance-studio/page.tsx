import { StudioDoor } from "@/components/seedance/StudioDoor";

export const metadata = {
  title: "Music Video Studio · Ultimate Assistant OS",
  description:
    "Drop a song and your videos, pick one of 30 VFX editing styles, and Jarvis cuts the music video. Director mode opens the full editor.",
  alternates: { canonical: "/apps/seedance-studio" },
  openGraph: {
    title: "Music Video Studio",
    description: "Your song, your videos, 30 VFX editing styles.",
    images: [{ url: "/seedance/share.jpg", width: 1200, height: 630, alt: "Four of the VFX editing style posters side by side" }],
  },
  twitter: { card: "summary_large_image" as const },
};

/**
 * Create (the one-click chat) is the front door. The editor is Director mode,
 * reached only from the button on Create — the owner's rule, 2026-12-02.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return <StudioDoor director={mode === "director"} />;
}
