// The workflows one account sees: the starters, with any revised skill laid
// over them, plus the ones the owner made. One function, so the routes and
// the lab can never disagree about which skill is live.

import "server-only";

import { STARTER_WORKFLOWS } from "../workflows";
import type { DirectorWorkflow } from "../types";
import { readWorkflows } from "./store";

export async function workflowsFor(uid: string): Promise<DirectorWorkflow[]> {
  const doc = await readWorkflows(uid);
  const withLive = (w: DirectorWorkflow): DirectorWorkflow => (doc.live[w.id] ? { ...w, skill: doc.live[w.id] } : w);
  return [...STARTER_WORKFLOWS.map(withLive), ...doc.custom.map(withLive)];
}

export async function workflowFor(uid: string, id: string): Promise<DirectorWorkflow | null> {
  return (await workflowsFor(uid)).find((w) => w.id === id) ?? null;
}
