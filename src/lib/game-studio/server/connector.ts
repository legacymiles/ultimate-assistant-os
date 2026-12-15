import "server-only";

// Claude Code's door into Game Studio: the jarvis-memory connector's game_*
// tools. Each one is a thin wrapper over `runOp`, answering in text a model
// can act on — the project brief and the next step, not a JSON dump.

import { projectBrief } from "../project";
import { runOp, type GameOp, type ProjectView } from "./ops";

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

const UPDATE_OPS = new Set([
  "set_section",
  "upsert_asset",
  "asset_status",
  "add_reference",
  "set_analysis",
  "record_run",
  "record_qa",
  "record_scorecard",
  "close_issue",
  "add_version",
  "set_mode",
  "pin_engine",
]);

function gatesLine(v: ProjectView): string {
  return v.gates.map((g) => `${g.label}: ${g.status}${g.reasons[0] ? ` (${g.reasons[0]})` : ""}`).join("\n");
}

export async function runGameTool(uid: string, name: string, args: Record<string, unknown>): Promise<string> {
  try {
    switch (name) {
      case "game_list": {
        const r = (await runOp(uid, "claude-code", { op: "list" })) as { projects: { id: string; title: string; engine: string; stage: string; passed: number; gates: number; openIssues: number; next: string }[] };
        if (!r.projects.length) return "No Game Studio projects yet. Start one with game_request.";
        return r.projects
          .map((p) => `${p.id} — ${p.title} · ${p.engine} · stage ${p.stage} · gates ${p.passed}/${p.gates} · ${p.openIssues} open issue(s)\n  next: ${p.next}`)
          .join("\n");
      }
      case "game_get": {
        const r = (await runOp(uid, "claude-code", { op: "get", id: str(args.id) })) as ProjectView & { brief: string };
        return `${r.brief}\n\nFULL PROJECT JSON:\n${JSON.stringify(r.project, null, 1).slice(0, 60_000)}`;
      }
      case "game_request": {
        const r = (await runOp(uid, "claude-code", {
          op: "request",
          text: str(args.text),
          title: str(args.title) || undefined,
          id: str(args.id) || undefined,
          mode: args.mode === "faithful" || args.mode === "creative" ? args.mode : undefined,
          forWhom: str(args.for_whom) || undefined,
        })) as ProjectView & { created: boolean; brief: string };
        return `${r.created ? "Created" : "Resumed"} Game Studio project ${r.project.id}.\n\n${r.brief}\n\nWork in the project's code folders, playtest with tools/game-qa (it records the run here), and report every blueprint, asset, run and QA change with game_update.`;
      }
      case "game_update": {
        const op = str(args.op);
        if (!UPDATE_OPS.has(op)) return `Unknown op "${op}". Use one of: ${[...UPDATE_OPS].join(", ")}.`;
        const extra = (args.args && typeof args.args === "object" ? args.args : {}) as Record<string, unknown>;
        const r = (await runOp(uid, "claude-code", { ...extra, op, id: str(args.id) } as unknown as GameOp)) as ProjectView;
        return `Saved. Stage: ${r.stage}. Next: ${r.next}\n\nGates:\n${gatesLine(r)}\n\n${projectBrief(r.project).split("\n")[0]}`;
      }
      default:
        return `Unknown Game Studio tool ${name}.`;
    }
  } catch (e) {
    return `Game Studio: ${e instanceof Error ? e.message : String(e)}`;
  }
}
