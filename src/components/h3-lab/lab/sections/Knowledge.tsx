"use client";

// Knowledge — everything Reverse Engineer has learned, in full, and the Studio
// card versions it has written from it.

import type { SectionProps } from "../sections";
import { SectionHead } from "../ui";
import { BrainStyles } from "../reverse/BrainStyles";
import { KnowledgePanel } from "../reverse/StudyKnowledge";
import { CardVersionsPanel } from "../reverse/CardVersionsPanel";
import { useBrain } from "../reverse/useBrain";

export default function Knowledge({ go }: SectionProps) {
  const brain = useBrain();
  return (
    <div className="grid" style={{ gap: 16 }}>
      <BrainStyles />
      <SectionHead
        eyebrow="Research · Knowledge"
        title="What Reverse Engineer has learned"
        lede="Techniques, failure patterns, prompt templates and missing capabilities, filed by the kind of production and by how far each is trusted. Studio runs and the video chat read the entries for the cards in play; retired entries are kept so they are never learned again."
        actions={<button type="button" className="btn" onClick={() => go("reverse")}>Study a video</button>}
      />
      <div className="rb">
        {brain.error ? <div className="notice bad">{brain.error}</div> : null}
        <KnowledgePanel brain={brain} full />
        <CardVersionsPanel brain={brain} />
      </div>
    </div>
  );
}
