// ---------------------------------------------------------------------------
// The client folder's server half: where it is kept, and how the delivery
// facts are gathered.
//
// Kept nowhere new. A folder is a field on the Client Review project
// (`ClientProject.folder`), written through that store's own lock, so there is
// one document per website and no second place for a client's details to drift
// in. `portalView` is a whitelist, so the client's own link cannot see it.
//
// The facts are gathered HERE rather than in the browser for two reasons: the
// tokens must not leave this process, and "what is left to do" is one answer,
// so it should be one call and one spinner rather than five.
// ---------------------------------------------------------------------------

import "server-only";

import { readIndex, readProject, updateProject } from "@/lib/client-review/store";
import type { ClientProject } from "@/lib/client-review/types";
import { currentVersion } from "@/lib/client-review/logic";
import { blockingRecords, readBuildLog, type BuildRead, type DeliveryFacts } from "./deliver";
import { emptyFolder, rebuildBrief, seedFolder, valueOf, write, type ClientFolder } from "./folder";

const TIMEOUT_MS = 15_000;

/** A website by its id or by its private link. The chat names either. */
export async function projectByIdOrToken(key: string): Promise<ClientProject | null> {
  const wanted = key.trim();
  if (!wanted) return null;
  const direct = await readProject(wanted);
  if (direct) return direct;
  const index = await readIndex();
  const entry = index.projects.find((p) => p.token === wanted);
  return entry ? readProject(entry.id) : null;
}

/** The folder a website already has, or one seeded from what the project knows. */
export function folderOf(p: ClientProject): ClientFolder {
  if (p.folder) return p.folder;
  return seedFolder({
    clientName: p.clientName,
    siteName: p.name,
    liveUrl: currentVersion(p)?.siteUrl ?? "",
    repo: p.repo,
  });
}

/** Save a folder onto its website, rebuilding the briefing in the same write. */
export async function saveFolder(id: string, next: ClientFolder): Promise<ClientProject> {
  const { project } = await updateProject(id, (p) => ({
    project: { ...p, folder: rebuildBrief(next, p.name), updatedAt: new Date().toISOString() },
    result: null,
  }));
  return project;
}

/** Change the folder with a pure function, under the store's own lock. */
export async function editFolder(
  key: string,
  change: (folder: ClientFolder, project: ClientProject) => ClientFolder,
): Promise<ClientProject> {
  // Reads take the id OR the share token, so writes must too: the Client tab
  // is reached by token (`?site=<token>`) and the chat passes on whatever the
  // owner is looking at. Resolving here is what stops "save Dana's phone"
  // answering "that project no longer exists".
  const found = await projectByIdOrToken(key);
  const id = found?.id ?? key;
  const { project } = await updateProject(id, (p) => {
    const folder = change(p.folder ?? folderOf(p), p);
    return {
      project: { ...p, folder: rebuildBrief(folder, p.name), updatedAt: new Date().toISOString() },
      result: null,
    };
  });
  return project;
}

// ---------------------------------------------------------------------------
// Talking to the two services
// ---------------------------------------------------------------------------

function env(...names: string[]): string {
  for (const n of names) {
    const v = process.env[n];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

/** The Cloudflare token for a website: the client's own first, then the owner's. */
export function cloudflareTokenFor(folder: ClientFolder | undefined): string {
  return (folder ? valueOf(folder, "Hosting", "API token") : "") || env("CLOUDFLARE_API_TOKEN", "CF_API_TOKEN");
}

interface CfAnswer<T> {
  ok: boolean;
  result: T | null;
  said: string;
}

/** One Cloudflare call, as either its result or one sentence. */
export async function cf<T = unknown>(
  token: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<CfAnswer<T>> {
  if (!token) return { ok: false, result: null, said: "No Cloudflare token for this website." };
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as
      | { success?: boolean; result?: T; errors?: { message?: string; code?: number }[] }
      | null;
    if (!res.ok || data?.success === false) {
      const said = data?.errors?.map((e) => e.message).filter(Boolean).join("; ") || `Cloudflare answered ${res.status}.`;
      return { ok: false, result: null, said };
    }
    return { ok: true, result: (data?.result ?? null) as T | null, said: "" };
  } catch {
    return { ok: false, result: null, said: "Cloudflare could not be reached." };
  }
}

async function gh<T = unknown>(path: string): Promise<T | null> {
  const token = env("JARVIS_GITHUB_TOKEN", "GITHUB_TOKEN");
  if (!token) return null;
  try {
    const res = await fetch(`https://api.github.com${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "ultimate-assistant-os",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// "What is left to do", gathered for real
// ---------------------------------------------------------------------------

/**
 * Every fact the checklist is judged against, read live.
 *
 * Nothing here is cached and nothing is guessed: if GitHub cannot be asked the
 * commit comes back undefined, and the step says "unknown" rather than "done".
 * A checklist that marks a step green because a field was typed is a checklist
 * that lies, and the owner would find out at the worst moment.
 */
export async function gatherFacts(p: ClientProject): Promise<DeliveryFacts> {
  const folder = folderOf(p);
  const repo = (p.repo || valueOf(folder, "Code", "Repository")).trim();
  const branch = valueOf(folder, "Code", "Branch that deploys") || "main";
  const accountId = valueOf(folder, "Hosting", "Account id");
  const accountName = valueOf(folder, "Hosting", "Account name");
  const worker = valueOf(folder, "Hosting", "Project / Worker name");
  const domain = (valueOf(folder, "Domain", "Domain") || hostOf(currentVersion(p)?.siteUrl ?? "")).trim();
  const token = cloudflareTokenFor(folder);

  const facts: DeliveryFacts = {
    repo: repo || undefined,
    branch,
    accountId: accountId || undefined,
    accountName: accountName || undefined,
    worker: worker || undefined,
    domain: domain || undefined,
  };

  // Bound to this website's token, so every call below reads the right account.
  const ask = <T,>(path: string) => cf<T>(token, path);

  const jobs: Promise<void>[] = [];

  if (repo) {
    jobs.push(
      gh<{ sha?: string }[]>(`/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=1`).then((rows) => {
        const sha = Array.isArray(rows) ? rows[0]?.sha : undefined;
        if (sha) facts.commit = sha.slice(0, 7);
      }),
    );
    // Not just "is there a commit": creating a repository writes a README, so
    // the file count is what separates "has a home" from "has the site in it".
    jobs.push(
      gh<{ tree?: { type?: string }[] }>(`/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`).then((t) => {
        if (t?.tree) facts.fileCount = t.tree.filter((e) => e.type === "blob").length;
      }),
    );
  }

  if (token && accountId && worker) {
    jobs.push(
      ask<{ deployments?: unknown[] }>(`/accounts/${accountId}/workers/scripts/${encodeURIComponent(worker)}/deployments`).then((a) => {
        if (a.ok) facts.deployments = (a.result?.deployments ?? []).length;
      }),
    );
    jobs.push(
      ask<{ builds?: { status?: string; build_outcome?: string; build_uuid?: string }[] }>(
        `/accounts/${accountId}/builds/builds?per_page=5&script_name=${encodeURIComponent(worker)}`,
      ).then((a) => {
        const builds = a.result?.builds ?? [];
        if (builds.length) {
          facts.buildsConnected = true;
          const last = builds[0];
          facts.lastBuild = { status: String(last.status ?? last.build_outcome ?? "unknown") };
        }
      }),
    );
    jobs.push(
      ask<{ hostname?: string; id?: string }[]>(`/accounts/${accountId}/workers/domains?per_page=100`).then((a) => {
        if (!a.ok || !domain) return;
        facts.domainAttached = (a.result ?? []).some((d) => String(d.hostname ?? "").toLowerCase() === domain.toLowerCase());
      }),
    );
  }

  if (token && domain) {
    const apex = domain.replace(/^www\./, "");
    jobs.push(
      ask<{ id?: string; name?: string }[]>(`/zones?name=${encodeURIComponent(apex)}`).then(async (a) => {
        const zone = (a.result ?? [])[0];
        if (!zone?.id) return;
        facts.zoneId = zone.id;
        const dns = await ask<{ id?: string; type?: string; name?: string; content?: string }[]>(
          `/zones/${zone.id}/dns_records?per_page=100`,
        );
        if (dns.ok) facts.blockingRecords = blockingRecords(dns.result ?? [], domain);
      }),
    );
  }

  if (domain) {
    jobs.push(
      fetch(`https://${domain}`, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" })
        .then((res) => {
          facts.liveStatus = res.status;
        })
        .catch(() => {
          /* no answer at all is a fact too: liveStatus stays undefined */
        }),
    );
  }

  await Promise.allSettled(jobs);
  return facts;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// The two actions the folder owns
// ---------------------------------------------------------------------------

/**
 * Connect a Cloudflare account to one website.
 *
 * The token is verified against Cloudflare before it is saved, and the account
 * it can see is read back and written into the folder — so a connect either
 * ends with a real account id on the record or it fails with Cloudflare's own
 * sentence. A saved-but-wrong token is the failure this ordering removes.
 */
export async function connectCloudflare(
  id: string,
  token: string,
  wantedAccount = "",
): Promise<{ project: ClientProject; accountId: string; accountName: string }> {
  const verify = await cf<{ status?: string }>(token, "/user/tokens/verify");
  if (!verify.ok) throw new Error(`That token was refused: ${verify.said}`);
  if (verify.result?.status && verify.result.status !== "active") {
    throw new Error(`Cloudflare says that token is "${verify.result.status}", not active.`);
  }

  const accounts = await cf<{ id?: string; name?: string }[]>(token, "/accounts?per_page=50");
  const found = (accounts.result ?? []).filter((a) => a.id);
  if (!found.length) {
    throw new Error("The token works but can see no account. It needs Account scope, not just Zone scope.");
  }
  const pick = wantedAccount
    ? found.find((a) => a.id === wantedAccount || String(a.name ?? "").toLowerCase() === wantedAccount.toLowerCase())
    : found[0];
  if (!pick?.id) throw new Error(`That token can see ${found.length} accounts but not "${wantedAccount}".`);

  const project = await editFolder(id, (folder) => {
    let next = folder;
    next = write(next, { folder: "Hosting", field: "Host", value: "Cloudflare Workers", source: "you" }).folder;
    next = write(next, { folder: "Hosting", field: "Account name", value: String(pick.name ?? ""), source: "you" }).folder;
    next = write(next, { folder: "Hosting", field: "Account id", value: String(pick.id), source: "you" }).folder;
    next = write(next, { folder: "Hosting", field: "API token", value: token, kind: "secret", source: "you" }).folder;
    return next;
  });

  return { project, accountId: String(pick.id), accountName: String(pick.name ?? "") };
}

/**
 * Point the client's own address at their deployment.
 *
 * Reversible, and safe enough to be one button: it adds a Custom Domain, it
 * deletes nothing. What it will NOT do is work around the refusal — if
 * Cloudflare says an externally managed record is in the way, that sentence
 * comes straight back, because the fix for it is deleting one of the client's
 * DNS rows and that is never something a button should do quietly.
 */
export async function attachDomain(p: ClientProject): Promise<{ hostname: string; said: string }> {
  const folder = folderOf(p);
  const token = cloudflareTokenFor(folder);
  const account = valueOf(folder, "Hosting", "Account id");
  const worker = valueOf(folder, "Hosting", "Project / Worker name");
  const hostname = valueOf(folder, "Domain", "Domain").toLowerCase();
  if (!account) throw new Error("Connect Cloudflare first — there is no account on this client's folder.");
  if (!worker) {
    throw new Error(
      'Put the Worker name in the folder (Hosting › "Project / Worker name") so Cloudflare knows what to point the address at.',
    );
  }
  if (!hostname) throw new Error("Put the client's domain in the folder (Domain › Domain) first.");

  const zones = await cf<{ id?: string }[]>(token, `/zones?name=${encodeURIComponent(hostname.replace(/^www\./, ""))}`);
  const zoneId = (zones.result ?? [])[0]?.id;
  if (!zoneId) throw new Error(`${hostname} is not a zone on this Cloudflare account. Add the domain to the account first.`);

  const out = await cf<{ hostname?: string }>(token, `/accounts/${account}/workers/domains`, {
    method: "PUT",
    body: { environment: "production", hostname, service: worker, zone_id: zoneId },
  });
  if (!out.ok) throw new Error(out.said);
  return {
    hostname,
    said: `${hostname} is pointed at ${worker}. A certificate on a fresh address can take a few minutes before it answers.`,
  };
}

/**
 * Delete the DNS rows that make Cloudflare refuse a custom domain — and only
 * those.
 *
 * The ids are not taken from the caller. They are re-read from the zone and
 * re-judged by `blockingRecords` here, so a stale screen, a replayed request
 * or a model passing the wrong id cannot delete a row that is not in the way.
 * An MX or TXT row can never be in that set, which is what makes this safe to
 * offer at all: deleting one would take the client's email off the internet.
 */
export async function clearBlockingDns(p: ClientProject): Promise<{ deleted: string[]; kept: number }> {
  const folder = folderOf(p);
  const token = cloudflareTokenFor(folder);
  const hostname = valueOf(folder, "Domain", "Domain").toLowerCase();
  if (!hostname) throw new Error("There is no domain on this client's folder to judge the records against.");

  const zones = await cf<{ id?: string }[]>(token, `/zones?name=${encodeURIComponent(hostname.replace(/^www\./, ""))}`);
  const zoneId = (zones.result ?? [])[0]?.id;
  if (!zoneId) throw new Error(`${hostname} is not a zone on this Cloudflare account.`);

  const dns = await cf<{ id?: string; type?: string; name?: string; content?: string }[]>(token, `/zones/${zoneId}/dns_records?per_page=100`);
  if (!dns.ok) throw new Error(dns.said);
  const all = dns.result ?? [];
  const doomed = blockingRecords(all, hostname);
  if (!doomed.length) return { deleted: [], kept: all.length };

  const deleted: string[] = [];
  for (const r of doomed) {
    const out = await cf(token, `/zones/${zoneId}/dns_records/${r.id}`, { method: "DELETE" });
    if (!out.ok) throw new Error(`${r.type} ${r.name} could not be deleted: ${out.said}`);
    deleted.push(`${r.type} ${r.name} → ${r.content}`);
  }
  return { deleted, kept: all.length - deleted.length };
}

/**
 * The last build's log, read into plain words.
 *
 * This is the step the file's own header promised the website could do with
 * the laptop shut, and for a while it could not: `wrangler login`'s grant does
 * not cover Workers Builds, so the log is unreadable from the command line.
 * An API token WITH Workers Builds:Read can read it, which is why the owner is
 * told that permission by name when Cloudflare says no.
 *
 * Cloudflare has moved this response's shape more than once, so every shape it
 * has served is accepted here and anything unrecognised is skipped rather than
 * thrown — a reader that crashes on an unexpected line is worse than one that
 * shows eight lines of log.
 */
export async function buildLog(p: ClientProject): Promise<{ read: BuildRead; where: string }> {
  const folder = folderOf(p);
  const token = cloudflareTokenFor(folder);
  const account = valueOf(folder, "Hosting", "Account id");
  const worker = valueOf(folder, "Hosting", "Project / Worker name");
  if (!token) throw new Error("There is no Cloudflare token for this website yet — connect the account first.");
  if (!account) throw new Error("Connect Cloudflare first — there is no account on this client's folder.");
  if (!worker) throw new Error('Put the Worker name in the folder (Hosting › "Project / Worker name") so the right build can be found.');

  const where = `https://dash.cloudflare.com/${account}/workers/services/view/${encodeURIComponent(worker)}/production/builds`;

  const list = await cf<{ builds?: { status?: string; build_outcome?: string; build_uuid?: string; uuid?: string; id?: string }[] }>(
    token,
    `/accounts/${account}/builds/builds?per_page=1&script_name=${encodeURIComponent(worker)}`,
  );
  if (!list.ok) {
    throw new Error(
      /403|forbid|permission|authenticat/i.test(list.said)
        ? `Cloudflare refused the build log: ${list.said} The token needs Workers Builds:Read — remake it at dash.cloudflare.com → My Profile → API Tokens and paste it again.`
        : list.said,
    );
  }
  const last = (list.result?.builds ?? [])[0];
  if (!last) return { read: readBuildLog({ status: "", lines: [] }), where };

  const uuid = String(last.build_uuid ?? last.uuid ?? last.id ?? "");
  const status = String(last.status ?? last.build_outcome ?? "unknown");
  if (!uuid) return { read: readBuildLog({ status, lines: [] }), where };

  const logs = await cf<unknown>(token, `/accounts/${account}/builds/builds/${uuid}/logs?per_page=300`);
  return { read: readBuildLog({ status, lines: logLines(logs.result) }), where };
}

/** Every shape Cloudflare has served a build log in, flattened to lines. */
function logLines(result: unknown): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (typeof v === "number") out.push(String(v));
  };
  const walk = (v: unknown, depth: number) => {
    if (depth > 4 || v == null) return;
    if (Array.isArray(v)) {
      // [[timestamp, "line"], …] — the second element is the line.
      if (v.length === 2 && (typeof v[0] === "number" || typeof v[0] === "string") && typeof v[1] === "string") {
        push(v[1]);
        return;
      }
      for (const x of v) walk(x, depth + 1);
      return;
    }
    if (typeof v === "object") {
      const o = v as Record<string, unknown>;
      for (const key of ["line", "message", "content", "text"]) {
        if (typeof o[key] === "string") {
          push(o[key]);
          return;
        }
      }
      for (const key of ["lines", "logs", "entries", "result"]) if (o[key] !== undefined) walk(o[key], depth + 1);
      return;
    }
    push(v);
  };
  walk(result, 0);
  return out;
}

export { emptyFolder };
