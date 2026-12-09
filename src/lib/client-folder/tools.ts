// ---------------------------------------------------------------------------
// The chat's half of the client folder and the delivery.
//
// Hub tools, in the sense agentTools.ts means it: they run against the owner's
// own stores through the website's own route, so they work with the PC off.
// The browser only ever names a website; the token for that client's Cloudflare
// account never leaves the server.
//
// One function per tool, both thin, both shaping the answer for a model rather
// than handing it a payload: `read` comes back as the redacted TEXT of the
// folder plus the derived briefing, and `status` comes back as the eight steps
// with the one line that summarises them. A tool that returns raw JSON makes
// the model narrate fields; one that returns a sentence makes it answer.
// ---------------------------------------------------------------------------

import type { Step } from "./deliver";

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

async function post(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch("/api/client-review/admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data) throw new Error(`The website answered ${res.status} with something that was not JSON.`);
  if (typeof data.error === "string") throw new Error(data.error);
  return data;
}

interface IndexEntry {
  id: string;
  token: string;
  name: string;
  clientName: string;
  repo?: string;
  folder?: unknown;
}

/** Every website, so the model can name one before it reads anything. */
async function listSites(): Promise<Record<string, unknown>> {
  const res = await fetch("/api/client-review/admin", { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as { projects?: IndexEntry[]; error?: string } | null;
  if (!data || data.error) throw new Error(data?.error ?? "Couldn't read your websites.");
  const projects = data.projects ?? [];
  return {
    websites: projects.map((p) => ({
      id: p.id,
      name: p.name,
      client: p.clientName || "(yours)",
      repo: p.repo ?? "",
      hasFolder: Boolean(p.folder),
    })),
    note: "Pass one of these ids as `site`. A website with hasFolder false has no client folder yet — reading it seeds one from what the project already knows.",
  };
}

export async function runClientFolderTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const action = str(args.action) || "list";
  if (action === "list") return listSites();

  const site = str(args.site);
  if (!site) throw new Error("Which website? Call action=list first and pass its id as `site`.");

  if (action === "read") {
    const data = await post({ action: "folder", id: site });
    const { folderText, clientBrief, filledCount } = await import("./folder");
    const folder = data.folder as Parameters<typeof folderText>[0];
    return {
      about: clientBrief(folder),
      folder: folderText(folder),
      filled: filledCount(folder),
      note: "Secrets read as [held in vault] and cannot be retrieved. If the owner needs one, tell them it is on the client's folder in Website Studio — never ask them to paste it into the chat.",
    };
  }

  if (action === "write") {
    const field = str(args.field);
    if (!field) throw new Error("Which row? Pass field, e.g. field=\"Account id\".");
    const data = await post({
      action: "folderWrite",
      id: site,
      where: str(args.where) || "Notes",
      field,
      value: str(args.value),
      source: "ai",
    });
    return { saved: data.said ?? `${str(args.where)} › ${field}`, note: "Written on the client's folder. Say what you saved in one line." };
  }

  if (action === "add") {
    const name = str(args.where);
    if (!name) throw new Error("What is the folder called? Pass where.");
    await post({ action: "folderAddNode", id: site, name, pack: str(args.pack) });
    return { added: name };
  }

  if (action === "note") {
    const where = str(args.where);
    if (!where) throw new Error("Which folder? Pass where.");
    const data = await post({ action: "folder", id: site });
    const folder = data.folder as { nodes: { id: string; name: string }[] };
    const node = folder.nodes.find((n) => n.name.toLowerCase() === where.toLowerCase());
    if (!node) throw new Error(`That client has no "${where}" folder. Add it first, or read the folder to see its names.`);
    await post({ action: "folderNotes", id: site, nodeId: node.id, notes: str(args.notes) });
    return { noted: where };
  }

  throw new Error(`client_folder has no action "${action}". Use list, read, write, add or note.`);
}

export async function runClientDeliverTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const action = str(args.action) || "status";
  const site = str(args.site);
  if (!site) throw new Error("Which website? Call client_folder action=list and pass its id as `site`.");

  if (action === "status") {
    const data = await post({ action: "folderStatus", id: site });
    const steps = (data.steps ?? []) as Step[];
    return {
      line: data.line,
      steps: steps.map((s) => ({
        step: s.label,
        state: s.state,
        detail: s.detail,
        ...(s.why ? { blockedBecause: s.why } : {}),
        ...(s.doer === "browser" ? { needsABrowser: true } : {}),
      })),
      note:
        "These were read live. Report the blocked step and what it says, in the owner's words. Never say a site is live unless the last step says it answered 200. A step marked needsABrowser has no API: drive it with the browser tools if the PC is on, otherwise call action=clicks and hand the owner the list.",
    };
  }

  if (action === "repo") {
    const data = await post({ action: "folderRepo", id: site });
    return {
      repo: data.repo,
      fresh: data.fresh,
      ...(data.note ? { note: data.note } : { note: "The repository exists. It holds only a README until the site's code is pushed into it." }),
    };
  }

  if (action === "connect") {
    const token = str(args.token);
    if (!token) throw new Error("Paste the Cloudflare API token. It is verified with Cloudflare before anything is saved.");
    const data = await post({ action: "connectCloudflare", id: site, token, account: str(args.account) });
    return {
      account: data.accountName,
      accountId: data.accountId,
      note: "Verified and saved as a secret on this client's folder. You will not be able to read it back, which is correct.",
    };
  }

  if (action === "log") {
    const data = await post({ action: "folderBuildLog", id: site });
    const read = (data.read ?? {}) as { headline?: string; why?: string; fix?: string; lines?: string[] };
    return {
      what: read.headline,
      ...(read.why ? { why: read.why } : {}),
      ...(read.fix ? { fix: read.fix } : {}),
      log: read.lines ?? [],
      where: data.where,
      note: "Say what happened and what to do in the owner's words, then the lines. The log is the truth: never guess a cause the lines do not show.",
    };
  }

  if (action === "clicks") {
    const data = await post({ action: "folderStatus", id: site });
    const { clicksAsText } = await import("./deliver");
    const clicks = (data.clicks ?? []) as Parameters<typeof clicksAsText>[0];
    return {
      clicks: clicksAsText(clicks),
      note: "Give these to the owner as a numbered list, keeping every 'Careful' line — each one is a trap that has already cost time. Do not offer to do it for them unless the PC is on and you are going to drive the browser.",
    };
  }

  throw new Error(`client_deliver has no action "${action}". Use status, repo, connect, log or clicks.`);
}
