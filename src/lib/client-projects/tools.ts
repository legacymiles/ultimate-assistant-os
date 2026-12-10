"use client";

// ---------------------------------------------------------------------------
// The chat's half of client projects — a hub tool, in agentTools.ts's sense:
// it runs against the owner's own store through the website's own route, so it
// works with the PC off.
//
// Shaped for a model rather than for a payload: `find` comes back as the
// project's IDEA in words (the same reasoning as client_folder's `read`), and
// `save` comes back as the sentence to say to the owner. A tool that returns
// raw JSON makes a model narrate fields; one that returns a sentence makes it
// answer.
// ---------------------------------------------------------------------------

import { find, list as listClients, route } from "./client";

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);

export async function runClientProjectTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const action = str(args.action) || "find";

  if (action === "list") {
    const out = await listClients();
    return {
      clients: out.clients.map((c) => ({
        client: c.client,
        websites: c.websites.map((w) => ({
          id: w.id,
          name: w.name,
          repo: w.repo,
          live: w.liveUrl || w.previewUrl || "",
          references: w.references,
          hasBrief: w.hasBrief,
        })),
      })),
      mine: out.mine,
      note:
        "These are the owner's clients, each with their websites. `mine` counts their own websites, which are deliberately NOT under a client. Pass a website's id as `project` to read or write it.",
    };
  }

  if (action === "find") {
    const out = await find({
      project: str(args.project),
      repo: str(args.repo),
      path: str(args.path),
      client: str(args.client),
      name: str(args.name),
    });
    if (!out.project) {
      return {
        found: false,
        note: "No website here matches that. Call action=list to see the clients and their websites, or action=save to file a new one.",
      };
    }
    return {
      found: true,
      id: out.project.id,
      client: out.project.client || "(the owner's own)",
      name: out.project.name,
      idea: out.idea ?? "",
      references: (out.project.references ?? []).map((r) => ({ id: r.id, kind: r.kind, name: r.name, note: r.note ?? "" })),
      note: "`idea` is this website's original brief and what it is for, in the owner's own words. Build against it rather than re-asking.",
    };
  }

  if (action === "save") {
    const out = await route({
      text: str(args.text),
      forClient: bool(args.for_client),
      client: str(args.client),
      name: str(args.name),
      prompt: str(args.prompt),
      overview: str(args.overview),
      repo: str(args.repo),
      path: str(args.path),
      previewUrl: str(args.preview_url),
      liveUrl: str(args.live_url),
      project: str(args.project),
      source: "jarvis",
    });
    return {
      routed: out.routed,
      created: out.created,
      needsClient: out.needsClient,
      client: out.project?.client ?? "",
      id: out.project?.id ?? "",
      said: out.said,
      note: out.needsClient
        ? "Ask the owner whose project this is, in one short line, then call save again with `client` set. File nothing until they say."
        : "Tell the owner in one short line where it went. Their references and the original brief are kept on that client's folder in Website Studio.",
    };
  }

  throw new Error(`client_project has no action "${action}". Use list, find or save.`);
}
