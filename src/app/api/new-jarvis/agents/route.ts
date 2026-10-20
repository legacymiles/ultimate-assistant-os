import { NextResponse } from "next/server";
import {
  AgentError,
  control,
  createAgent,
  decide,
  editAgent,
  removeAgent,
  say,
  sweep,
  type AgentEdit,
  type AgentInput,
  type AgentsDoc,
  type OwnerAction,
} from "@/lib/new-jarvis/agents";
import { readAgents, updateAgents } from "@/lib/new-jarvis/server/agentsStore";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { noteAccount, runCloudTick } from "@/lib/new-jarvis/server/cloudRunner";

// ---------------------------------------------------------------------------
// 24/7 Agents, for the browser.
//
//   GET                                         -> { doc }
//   POST { action: "create", agent }            -> { doc, id }
//   POST { action: "edit", id, edit }
//   POST { action: "pause" | "resume" | "stop" | "retry" | "remove", id }
//   POST { action: "decide", id, approval, yes, note? }   an approval card
//   POST { action: "say", id, text }            talk to it; read at its next step
//
// The VPS worker uses /api/new-jarvis/agents/worker with the memory token.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A "tick" runs a website step here, which can take ~40 s on a slow free model.
export const maxDuration = 60;

function signIn() {
  return NextResponse.json({ error: "Sign in to see your agents." }, { status: 401 });
}

export async function GET() {
  const uid = await browserUid();
  if (!uid) return signIn();
  try {
    // A read also notices steps that died with the worker, so a VPS that
    // went dark still shows its agent as Interrupted rather than "Working".
    const now = new Date().toISOString();
    const current = await readAgents(uid);
    const swept = sweep(current, now);
    const doc = swept === current ? current : await updateAgents(uid, (d) => sweep(d, now));
    return NextResponse.json({ doc, now });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't read your agents." }, { status: 500 });
  }
}

const CONTROLS: OwnerAction[] = ["pause", "resume", "stop", "retry"];

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "That request was empty." }, { status: 400 });
  const id = typeof body.id === "string" ? body.id : "";
  const action = String(body.action ?? "");

  // The open 24/7 Agents page nudging its own website agents between the
  // 15-minute ticks, so they visibly move while the owner watches.
  if (action === "tick") {
    try {
      await runCloudTick(40_000, uid);
      return NextResponse.json({ doc: await readAgents(uid), now: new Date().toISOString() });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "The website runner hit a problem." }, { status: 500 });
    }
  }

  try {
    let created = "";
    const doc = await updateAgents(uid, (d): AgentsDoc => {
      if (action === "create") {
        const r = createAgent(d, (body.agent ?? {}) as AgentInput);
        created = r.agent.id;
        return r.doc;
      }
      if (action === "edit") return editAgent(d, id, (body.edit ?? {}) as AgentEdit);
      if (action === "remove") return removeAgent(d, id);
      if (action === "say") return say(d, id, typeof body.text === "string" ? body.text : "");
      if (action === "decide") {
        return decide(d, id, String(body.approval ?? ""), body.yes === true, typeof body.note === "string" ? body.note : "");
      }
      if ((CONTROLS as string[]).includes(action)) return control(d, id, action as OwnerAction);
      throw new AgentError("Unknown action.");
    });
    // The 15-minute tick only visits accounts that have website agents.
    await noteAccount(uid, doc.agents.some((a) => a.runner === "cloud")).catch(() => {});
    return NextResponse.json({ doc, id: created || undefined, now: new Date().toISOString() });
  } catch (e) {
    if (e instanceof AgentError) return NextResponse.json({ error: e.message }, { status: 400 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't save that." }, { status: 500 });
  }
}
