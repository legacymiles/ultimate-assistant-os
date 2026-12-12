"use client";

// ---------------------------------------------------------------------------
// Artist Voice Studio is now the Artist Persona Studio.
//
// The tool id stays `artist-voice` on purpose: existing projects, the Voice
// Library's "use voice" button and every saved link already point at it. The
// screen behind it is the new stage — search, persona, song — in
// `persona/PersonaStudio`.
// ---------------------------------------------------------------------------

import type { ToolProps } from "@/lib/music-creator/tools";
import { PersonaStudio } from "../persona/PersonaStudio";

export function ArtistVoice(props: ToolProps) {
  return <PersonaStudio {...props} />;
}
