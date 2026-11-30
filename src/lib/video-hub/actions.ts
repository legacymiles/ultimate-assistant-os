"use client";

// Deciding an idea: the two decisions that make something. Shared by the idea
// cards and by Jarvis so "approve" means one thing.

import { boardNow, mutatePersona } from "@/components/social-personas/useBoard";
import { loadDeck, setIdea } from "./client";
import { deckPrompt, draftFromHubIdea, type PlanStatus } from "./plan";
import type { HubIdea } from "./types";

/** The idea's planned video, making it if there isn't one yet. Null when its channel is gone. */
function planFor(idea: HubIdea, status: PlanStatus): { personaId: string; draftId: string; name: string } | null {
  const p = boardNow().personas.find((x) => x.id === idea.channelId);
  if (!p) return null;
  const have = p.drafts.find((d) => d.id === idea.draftId || d.hubIdeaId === idea.id);
  if (have) {
    if (status === "production" && (have.stage === "idea" || have.stage === "script")) {
      mutatePersona(p.id, (x) => ({ ...x, drafts: x.drafts.map((d) => (d.id === have.id ? { ...d, stage: "film", updatedAt: new Date().toISOString() } : d)) }));
    }
    return { personaId: p.id, draftId: have.id, name: p.name };
  }
  const draft = draftFromHubIdea(idea, p, status);
  mutatePersona(p.id, (x) => ({ ...x, drafts: [draft, ...x.drafts] }));
  return { personaId: p.id, draftId: draft.id, name: p.name };
}

/** Approve: it becomes a planned video on its channel. */
export async function approveIdea(idea: HubIdea): Promise<string> {
  const plan = planFor(idea, "planned");
  if (!plan) throw new Error("That idea's channel was deleted, so there's nowhere to plan it.");
  const r = await setIdea(idea.id, "approved", plan.draftId);
  if (!r.ok) throw new Error(r.error);
  return `"${idea.title}" is planned on ${plan.name}.`;
}

/** Create: planned, marked In Production, and opened in the command deck. */
export async function assignCreate(idea: HubIdea): Promise<string> {
  const plan = planFor(idea, "production");
  const r = await setIdea(idea.id, "created", plan?.draftId);
  if (!r.ok) throw new Error(r.error);
  loadDeck({ recipe: idea.recipe, prompt: deckPrompt(idea), channelId: idea.channelId, ideaId: idea.id, ...(plan ? { draftId: plan.draftId } : {}) });
  return `"${idea.title}" is in the command deck${plan ? ` and marked In Production on ${plan.name}` : ""}.`;
}
