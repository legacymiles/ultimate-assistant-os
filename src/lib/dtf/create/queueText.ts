// ---------------------------------------------------------------------------
// DTF Studio › Create — the brief, as an In Queue request.
//
// When the tab can't reach the PC (a phone, another computer, WanGP off), the
// confirmed brief is filed in In Queue folder `app:dtf-studio` so Claude Code
// or the PC draws it later. The text carries the exact drawer prompt, so the
// PC draws the same thing the person confirmed — and the BRIEF JSON, so it can
// be saved back into their library. Kept under In Queue's 4,000 characters.
// ---------------------------------------------------------------------------

import { cardLines, drawPrompt } from "./brief";
import type { DesignBrief, ShirtStyle } from "./types";

export const QUEUE_MAX = 3900;

export function briefSummary(brief: DesignBrief, style: ShirtStyle | null): string {
  const card = cardLines(brief, style)
    .map((l) => `- ${l.label}: ${l.value}`)
    .join("\n");
  const p = drawPrompt(brief, style);
  const head = `DTF Studio — draw a confirmed shirt design (${brief.variations} version${brief.variations === 1 ? "" : "s"}).\n\n${card}\n\nDraw with tools/jarvis-flow/flow.mjs at ${p.width}×${p.height}, ${p.finish === "fade" ? `then run dissolveIntoShirt (src/lib/dtf/create/fade.ts) with ${p.key.hex} so the scene fades into the shirt` : `then cut the ${p.key.name} (${p.key.hex}) background to real alpha (src/lib/dtf/create/alpha.ts)`} and save to the customer's DTF Studio library.\n\nPROMPT: ${p.prompt}\n\nNEGATIVE: ${p.negative}`;
  const json = `\n\nBRIEF JSON: ${JSON.stringify({ ...brief, styleId: brief.styleId })}`;
  if ((head + json).length <= QUEUE_MAX) return head + json;
  if (head.length <= QUEUE_MAX) return head;
  // A rich style makes a long prompt. The prompt is what the PC draws from, so
  // it is the last thing to go: the card repeats it, then the negative list does.
  const brief_ = head.replace(card, cardLines(brief, style).filter((l) => ["Words", "Style", "Print"].includes(l.label)).map((l) => `- ${l.label}: ${l.value}`).join("\n"));
  if (brief_.length <= QUEUE_MAX) return brief_;
  const bare = brief_.slice(0, brief_.indexOf("\n\nNEGATIVE: "));
  return bare.length <= QUEUE_MAX ? bare : bare.slice(0, QUEUE_MAX - 20) + "…";
}
