import { NextResponse } from "next/server";

import { ReviewError } from "@/lib/client-review/logic";
import {
  clientNames,
  dropReference,
  findProject,
  ideaOf,
  listClients,
  MAX_REF_BYTES,
  putReference,
  routeClientProject,
} from "@/lib/client-projects/server/store";
import { kindOfMime } from "@/lib/client-projects/brief";
import type { WriteSource } from "@/lib/client-review/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ---------------------------------------------------------------------------
// /api/client-projects — is this one for a client, and what do we know about it?
//
// Owner-only (the default in src/lib/hubAccess.ts, so there is nothing to add
// there). This is the browser's door; Claude Code reaches the same functions
// through the memory connector, which is what makes the two agree.
//
//   GET  ?list=1                        → every client and their websites
//   GET  ?project= | ?repo= | ?path= …  → the project these words mean, with
//                                         its original brief and references
//   POST { action: "route", … }         → recognise + file + save the brief
//   POST multipart (action=reference)   → keep a reference picture or clip
//   POST { action: "forget", … }        → drop one reference
// ---------------------------------------------------------------------------

function fail(err: unknown) {
  if (err instanceof ReviewError) return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err instanceof Error ? err.message : "";
  return NextResponse.json({ error: `Something went wrong${message ? `: ${message}` : "."}` }, { status: 500 });
}

const NO_STORE = { "Cache-Control": "no-store" };

function sourceOf(raw: unknown): WriteSource {
  return raw === "jarvis" || raw === "claude-code" ? raw : "owner";
}

export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    if (q.get("list")) {
      const [out, names] = await Promise.all([listClients(), clientNames()]);
      return NextResponse.json({ ...out, names }, { headers: NO_STORE });
    }
    const project = await findProject({
      project: q.get("project") ?? undefined,
      repo: q.get("repo") ?? undefined,
      path: q.get("path") ?? undefined,
      client: q.get("client") ?? undefined,
      name: q.get("name") ?? undefined,
    });
    if (!project) return NextResponse.json({ project: null }, { headers: NO_STORE });
    return NextResponse.json(
      {
        project: {
          id: project.id,
          token: project.token,
          name: project.name,
          client: project.clientName,
          repo: project.repo ?? "",
          brief: project.projectBrief ?? null,
          references: project.references ?? [],
          sentToClient: Boolean(project.sentAt),
        },
        idea: ideaOf(project),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: Request) {
  try {
    const type = req.headers.get("content-type") ?? "";

    // A reference picture or clip. Multipart, because it is bytes.
    if (type.startsWith("multipart/form-data")) {
      const form = await req.formData();
      const projectId = String(form.get("project") ?? "");
      const file = form.get("file");
      if (!projectId) throw new ReviewError("Which website is this a reference for?", 400);
      if (!(file instanceof File)) throw new ReviewError("No file came with that.", 400);
      if (file.size > MAX_REF_BYTES) {
        throw new ReviewError(`That file is ${Math.round(file.size / 1e6)} MB; references are kept up to 40 MB.`, 413);
      }
      const mime = file.type || "application/octet-stream";
      if (!kindOfMime(mime)) throw new ReviewError("References are pictures and videos. That file is neither.", 415);
      const out = await putReference({
        projectId,
        bytes: Buffer.from(await file.arrayBuffer()),
        mime,
        name: file.name,
        note: form.get("note"),
        thumb: form.get("thumb"),
        source: sourceOf(form.get("source")),
      });
      return NextResponse.json({ reference: out.reference, references: out.project.references ?? [] });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new ReviewError("That request couldn't be read.", 400);

    switch (body.action) {
      case "route": {
        const out = await routeClientProject({
          text: body.text,
          ...(typeof body.forClient === "boolean" ? { forClient: body.forClient } : {}),
          client: body.client,
          name: body.name,
          prompt: body.prompt,
          overview: body.overview,
          repo: body.repo,
          path: body.path,
          previewUrl: body.previewUrl,
          liveUrl: body.liveUrl,
          vercelProject: body.vercelProject,
          project: body.project,
          source: sourceOf(body.source),
        });
        return NextResponse.json({
          routed: out.routed,
          created: out.created,
          needsClient: out.needsClient,
          signal: out.signal,
          said: out.said,
          project: out.project
            ? {
                id: out.project.id,
                token: out.project.token,
                name: out.project.name,
                client: out.project.clientName,
                brief: out.project.projectBrief ?? null,
                references: out.project.references ?? [],
              }
            : null,
        });
      }

      case "forget": {
        const project = await dropReference(String(body.project ?? ""), String(body.reference ?? ""));
        return NextResponse.json({ references: project.references ?? [] });
      }

      default:
        throw new ReviewError("That action isn't one of this route's.", 400);
    }
  } catch (err) {
    return fail(err);
  }
}
