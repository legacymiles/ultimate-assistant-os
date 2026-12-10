// ---------------------------------------------------------------------------
// Claude Code's half of client projects.
//
// The same server functions the browser's route calls (./store.ts), answered
// as SENTENCES rather than payloads — that is the convention every tool on
// this connector follows, and it is why a model answers with "it's filed under
// Rosa's Bakery" instead of narrating a JSON object.
//
// This is the whole of "shared awareness between Jarvis and Claude Code":
// there is one recogniser, one store and one set of records, and both sides
// reach them here.
// ---------------------------------------------------------------------------

import "server-only";

import { ReviewError } from "@/lib/client-review/logic";
import { findProject, ideaOf, listClients, putReference, routeClientProject } from "./store";
import { kindOfMime } from "@/lib/client-projects/brief";

/** Base64 through an MCP argument. Past this, the owner drops the file in instead. */
export const MAX_CONNECTOR_REF_BYTES = 8 * 1024 * 1024;

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);

export async function runClientProjectTool(args: Record<string, unknown>): Promise<string> {
  const action = str(args.action) || "find";

  if (action === "list") {
    const { clients, mine } = await listClients();
    if (!clients.length) {
      return `No client projects yet${mine ? `, and ${mine} website${mine === 1 ? "" : "s"} of the owner's own` : ""}. Call action=save when the owner says a build is for a client.`;
    }
    const lines = clients.map((c) => {
      const sites = c.websites
        .map((w) => `${w.name} (${w.id}${w.repo ? `, ${w.repo}` : ""}${w.references ? `, ${w.references} references` : ""})`)
        .join("; ");
      return `- ${c.client}: ${sites}`;
    });
    return [
      `${clients.length} client${clients.length === 1 ? "" : "s"}:`,
      ...lines,
      mine ? `\nThe owner also has ${mine} website${mine === 1 ? "" : "s"} of their own, deliberately filed under no client.` : "",
      "\nPass a website's id as `project` to read or write it.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (action === "find") {
    const p = await findProject({
      project: str(args.project),
      repo: str(args.repo),
      path: str(args.path),
      client: str(args.client),
      name: str(args.name),
    });
    if (!p) {
      return "No website here matches that. Call action=list to see the clients and their websites, or action=save if this is a new one.";
    }
    const who = p.clientName
      ? `It belongs to ${p.clientName} — a client project (${p.id}).`
      : `It is one of the owner's OWN projects, not a client's (${p.id}). Leave it out of the Clients tab.`;
    return `${who}\n\n${ideaOf(p)}\n\nBuild against that brief rather than re-asking the owner what the site is for. Reference pictures and clips are on their folder in Website Studio; name one by its id if the owner asks for it.`;
  }

  if (action === "save") {
    const out = await routeClientProject({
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
      source: "claude-code",
    });
    if (out.needsClient) {
      return `${out.said} Ask the owner whose project this is, in one short line, then call save again with \`client\` set. Do not invent a name.`;
    }
    if (!out.routed) return out.said;
    return `${out.said}\n\nSaved: the original prompt (kept as given, never overwritten), what it is for, and where it lives. Call action=reference for each picture or clip the owner gave as inspiration, and action=find later to read it all back.`;
  }

  if (action === "reference") {
    const projectId = str(args.project);
    if (!projectId) throw new ReviewError("Which website? Pass its id as `project` (action=find gives it).", 400);
    const data = str(args.data);
    if (!data) {
      throw new ReviewError(
        "Pass the file's bytes as base64 in `data`, with its `mime` (image/png, video/mp4…). Up to 8 MB; for a bigger video, tell the owner to drop it on the client's folder in Website Studio.",
        400,
      );
    }
    const mime = str(args.mime);
    if (!kindOfMime(mime)) {
      throw new ReviewError("References are pictures and videos. Pass a real `mime`, e.g. image/png or video/mp4.", 415);
    }
    const bytes = Buffer.from(data.replace(/^data:[^,]*,/, ""), "base64");
    if (bytes.length > MAX_CONNECTOR_REF_BYTES) {
      throw new ReviewError(
        `That is ${Math.round(bytes.length / 1e6)} MB and this tool carries up to 8 MB. Tell the owner to drop it on the client's folder in Website Studio instead.`,
        413,
      );
    }
    const out = await putReference({
      projectId,
      bytes,
      mime,
      name: str(args.name),
      note: str(args.note),
      source: "claude-code",
    });
    const n = out.project.references?.length ?? 1;
    return `Kept "${out.reference.name}" on ${out.project.clientName || "that website"}'s folder (${n} reference${n === 1 ? "" : "s"} now). The owner finds it in Website Studio › My websites › Client sites.`;
  }

  throw new ReviewError(`client_project has no action "${action}". Use list, find, save or reference.`, 400);
}
