// ---------------------------------------------------------------------------
// Getting a client's website live — as eight steps that each know their own
// state, and each know honestly whether anything but a person can do them.
//
// This file exists because the owner watched a migration get diagnosed by
// hand, in a browser, and asked for that as a feature. So the honest answer is
// written down here rather than implied by a button:
//
//   SEVEN of the eight steps are a token and an HTTPS call. They run from the
//   website, which means they work with the laptop shut — the repo, the DNS
//   records, the custom domain, the deployments, the build log, the live check.
//
//   ONE of them is not. Connecting a GitHub repo to Cloudflare Workers Builds
//   is an OAuth grant between two companies: there is no API that can accept
//   it, because the entire point of the screen is that a human accepts it. So
//   that step hands over, and it hands over PRECISELY — the exact clicks, in
//   order, with the two traps that cost a day already written into them. The
//   chat can drive that screen with the PC's browser when the PC is on; when it
//   is off, the owner gets the clicks and nothing pretends otherwise.
//
// Everything here is pure: it takes facts and returns the state. The caller
// gathers the facts (from GitHub, from Cloudflare, from the folder) and runs
// the actions. Pure is what makes "what is left to do" testable without a
// network, and it is what lets the same answer be drawn on screen and spoken
// by the chat.
// ---------------------------------------------------------------------------

export type StepId = "repo" | "pushed" | "account" | "builds" | "deployed" | "dns" | "domain" | "live";

/** Who can do a step. The honesty lives in this type. */
export type Doer =
  /** The website can do it: a token and an HTTPS call, PC off. */
  | "hub"
  /** No API exists. A browser has to click it — the PC's, or the owner's. */
  | "browser";

export type StepState = "done" | "ready" | "blocked" | "waiting";

export interface Step {
  id: StepId;
  label: string;
  /** What this step means, in the owner's words. */
  what: string;
  doer: Doer;
  state: StepState;
  /** What is true now — a repo name, a commit, an address, a reason. */
  detail: string;
  /** The button's words when the state is `ready`. "" when there is no button. */
  action: string;
  /** Why it cannot run yet, when the state is `blocked` or `waiting`. */
  why: string;
}

/** Everything the steps are judged against. Every field optional: unknown is a state. */
export interface DeliveryFacts {
  /** "owner/name", when the site has a repo on record. */
  repo?: string;
  /** The newest commit on the deploying branch, short sha. */
  commit?: string;
  branch?: string;
  /**
   * How many files the deploying branch holds.
   *
   * "Is there a commit?" is the wrong question and it was the first version of
   * this step: creating a repository writes a README, so a brand-new empty
   * repository has a commit and the step went green with no site in it. A
   * checklist that marks a step done because a field was filled in is a
   * checklist that lies, and the owner finds out at the worst moment.
   */
  fileCount?: number;
  /** A Cloudflare account is connected and its token verified. */
  accountId?: string;
  accountName?: string;
  /** The Worker (or Pages project) this site deploys to. */
  worker?: string;
  /** True once Cloudflare reports a build connected to this repo. */
  buildsConnected?: boolean;
  /** How many deployments Cloudflare has for the worker. */
  deployments?: number;
  /** The last build's outcome, when one is known. */
  lastBuild?: { status: string; said?: string };
  /** The domain the client's site should answer on. */
  domain?: string;
  /** The Cloudflare zone holding that domain, when the account has one. */
  zoneId?: string;
  /**
   * DNS rows at the apex or on `www` that are NOT Cloudflare's own.
   *
   * This is the trap that blocks everything downstream: Cloudflare refuses a
   * Custom Domain while an old host's A or CNAME is sitting there, and the
   * error it gives names neither the record nor the host. MX and TXT rows are
   * never in here — they are the domain's email, and nothing in this file ever
   * offers to touch them.
   */
  blockingRecords?: { id: string; type: string; name: string; content: string }[];
  /** True once the custom domain is attached to the worker. */
  domainAttached?: boolean;
  /** The status code the live address answered with, when it was checked. */
  liveStatus?: number;
}

const WAITING = (why: string) => ({ state: "waiting" as StepState, why });

export function deliverySteps(f: DeliveryFacts): Step[] {
  const steps: Step[] = [];

  // 1 — the code has somewhere to live.
  steps.push({
    id: "repo",
    label: "A repository",
    what: "The site's code in a GitHub repo of its own, so a push is what deploys it.",
    doer: "hub",
    state: f.repo ? "done" : "ready",
    detail: f.repo ?? "No repo on record for this website.",
    action: f.repo ? "" : "Create the repository",
    why: "",
  });

  // 2 — and the code is actually in it.
  // A repository with nothing but the README it was born with is not pushed.
  const hasSite = (f.fileCount ?? 0) > 1;
  steps.push({
    id: "pushed",
    label: "The code is pushed",
    what: "The deploying branch holds this site's current build — not just the README the repo was created with.",
    doer: "hub",
    ...(!f.repo
      ? { state: "waiting" as StepState, why: "There is no repository yet." }
      : hasSite
        ? { state: "done" as StepState, why: "" }
        : { state: "ready" as StepState, why: "" }),
    detail: hasSite
      ? `${f.branch ?? "main"} at ${f.commit ?? "?"} · ${f.fileCount} files`
      : f.repo
        ? f.commit
          ? `${f.repo} holds only the README it was created with.`
          : `${f.repo} has no commits on ${f.branch ?? "main"} yet.`
        : "",
    action: f.repo && !hasSite ? "Push this site" : "",
  });

  // 3 — a Cloudflare account to put it on.
  steps.push({
    id: "account",
    label: "Cloudflare connected",
    what: "An API token for the account that will host this site — yours, or the client's own.",
    doer: "hub",
    state: f.accountId ? "done" : "ready",
    detail: f.accountId ? `${f.accountName || "Account"} · ${f.accountId}` : "No Cloudflare account on this client.",
    action: f.accountId ? "" : "Connect Cloudflare",
    why: "",
  });

  // 4 — the one step no API can do.
  const buildsReady = Boolean(f.repo && f.accountId);
  steps.push({
    id: "builds",
    label: "Cloudflare watches the repo",
    what: "Workers Builds connected to the repo, so every push to the branch builds and deploys by itself.",
    doer: "browser",
    ...(f.buildsConnected
      ? { state: "done" as StepState, why: "" }
      : buildsReady
        ? { state: "ready" as StepState, why: "" }
        : WAITING(!f.repo ? "There is no repository yet." : "Cloudflare is not connected yet.")),
    detail: f.buildsConnected
      ? `Building from ${f.repo ?? "the repo"}${f.worker ? ` into ${f.worker}` : ""}.`
      : "Cloudflare has to be given access to the repo. That grant is a screen a person accepts — no API can accept it.",
    action: f.buildsConnected ? "" : "Show me the clicks",
  });

  // 5 — did it build.
  const deployed = (f.deployments ?? 0) > 0;
  const failed = (f.lastBuild?.status ?? "").toLowerCase().includes("fail");
  steps.push({
    id: "deployed",
    label: "It deployed",
    what: "Cloudflare has built the repo at least once and is serving it.",
    doer: "hub",
    ...(deployed && !failed
      ? { state: "done" as StepState, why: "" }
      : failed
        ? { state: "blocked" as StepState, why: f.lastBuild?.said || "The last build failed." }
        : WAITING("Nothing has been built yet.")),
    detail: failed
      ? `Last build failed. ${f.lastBuild?.said ?? ""}`.trim()
      : deployed
        ? `${f.deployments} deployment${f.deployments === 1 ? "" : "s"} on ${f.worker ?? "the worker"}.`
        : "",
    action: failed ? "Read the build log" : "",
  });

  // 6 — the DNS trap, before the domain step that it breaks.
  const blocking = f.blockingRecords ?? [];
  steps.push({
    id: "dns",
    label: "DNS is clear",
    what: "No record from an old host left at the apex or on www. Email records are never touched.",
    doer: "hub",
    ...(!f.zoneId
      ? WAITING(f.domain ? `${f.domain} is not on this Cloudflare account yet.` : "No domain on record yet.")
      : blocking.length
        ? { state: "blocked" as StepState, why: `${blocking.length} record${blocking.length === 1 ? "" : "s"} will make Cloudflare refuse the domain.` }
        : { state: "done" as StepState, why: "" }),
    detail: blocking.length
      ? blocking.map((r) => `${r.type} ${r.name} → ${r.content}`).join(" · ")
      : f.zoneId
        ? "Nothing in the way. MX and TXT records left alone."
        : "",
    action: blocking.length ? `Delete ${blocking.length === 1 ? "that record" : `those ${blocking.length} records`}` : "",
  });

  // 7 — the custom domain.
  const domainReady = Boolean(f.domain && f.accountId && deployed && !blocking.length);
  steps.push({
    id: "domain",
    label: "The domain is attached",
    what: "The client's own address pointed at the deployment, with a certificate.",
    doer: "hub",
    ...(f.domainAttached
      ? { state: "done" as StepState, why: "" }
      : domainReady
        ? { state: "ready" as StepState, why: "" }
        : WAITING(
            blocking.length
              ? "Clear the DNS records first — Cloudflare refuses the domain while they are there."
              : !deployed
                ? "Nothing is deployed to point it at."
                : !f.domain
                  ? "No domain on record yet."
                  : "Cloudflare is not connected yet.",
          )),
    detail: f.domainAttached ? `${f.domain} is on ${f.worker ?? "the worker"}.` : f.domain ? `${f.domain} is not attached yet.` : "",
    action: f.domainAttached ? "" : "Attach the domain",
  });

  // 8 — and it actually answers.
  const ok = f.liveStatus === 200;
  steps.push({
    id: "live",
    label: "It answers",
    what: "The address loads over HTTPS and returns a page, checked from outside.",
    doer: "hub",
    ...(ok
      ? { state: "done" as StepState, why: "" }
      : f.domainAttached
        ? { state: "ready" as StepState, why: "" }
        : WAITING("The domain is not attached yet.")),
    detail: ok
      ? `${f.domain} answered 200.`
      : typeof f.liveStatus === "number"
        ? `${f.domain} answered ${f.liveStatus}. A certificate can take a few minutes on a fresh domain.`
        : "",
    action: ok ? "" : "Check it now",
  });

  return steps;
}

/** How far along, as "5 of 8" — and whether anything is actually wrong. */
export function deliveryProgress(steps: Step[]): { done: number; total: number; blocked: Step[]; next: Step | null } {
  return {
    done: steps.filter((s) => s.state === "done").length,
    total: steps.length,
    blocked: steps.filter((s) => s.state === "blocked"),
    next: steps.find((s) => s.state === "ready") ?? null,
  };
}

/**
 * What is next, without the count.
 *
 * The screen already draws "N of 8 done" as the big number, so repeating it in
 * the sentence beside it reads as a stutter. The chat wants the whole thing,
 * which is `deliveryLine`.
 */
export function deliveryNext(steps: Step[]): string {
  const { done, total, blocked, next } = deliveryProgress(steps);
  if (blocked.length) return `Stuck on ${blocked[0].label.toLowerCase()}: ${blocked[0].why}`;
  if (done === total && total > 0) return "Live, and answering.";
  if (next) return `Next: ${next.action || next.label}.`;
  return "Waiting on something earlier in the list.";
}

/** One sentence for the chat and for the card: what is true, and what is next. */
export function deliveryLine(steps: Step[]): string {
  const { done, total, blocked, next } = deliveryProgress(steps);
  if (blocked.length) return `${done} of ${total} done — stuck on ${blocked[0].label.toLowerCase()}: ${blocked[0].why}`;
  if (done === total) return "Live, and answering.";
  if (next) return `${done} of ${total} done — next: ${next.action || next.label}.`;
  return `${done} of ${total} done — waiting on something earlier in the list.`;
}

// ---------------------------------------------------------------------------
// The one hand-over
// ---------------------------------------------------------------------------

export interface ClickStep {
  /** Where to be. A full URL when there is one that lands on the right screen. */
  where: string;
  /** What to click or type, in the words on the screen. */
  do: string;
  /** The trap at this step, when there is one. Written from what already went wrong. */
  careful?: string;
}

/**
 * Connecting the repo to Cloudflare Workers Builds, click by click.
 *
 * Two of these notes cost real time and are the reason this function says the
 * quiet parts out loud:
 *
 *   - the Custom Domain dialog asks for the SUBDOMAIN on its own ("www"), not
 *     the whole hostname — the zone was chosen a step earlier;
 *   - `wrangler login`'s grant does NOT include Workers Builds, so the build
 *     log cannot be read from the command line at all. It is dashboard-only,
 *     which is exactly why this step is a browser step.
 */
export function buildsClicks(f: { accountId?: string; repo?: string; worker?: string }): ClickStep[] {
  const base = f.accountId ? `https://dash.cloudflare.com/${f.accountId}` : "https://dash.cloudflare.com";
  return [
    {
      where: `${base}/workers-and-pages`,
      do: "Compute (Workers) › Create › Import a repository.",
    },
    {
      where: "the GitHub consent screen",
      do: `Connect GitHub and grant access to ${f.repo ?? "the site's repository"} only — not every repository.`,
      careful: "This is the grant no API can make. It is the whole reason this step is done by hand.",
    },
    {
      where: `${base}/workers-and-pages`,
      do: "Set the build command to what the repo's README says, the deploy command to `npx wrangler deploy`, and the root directory to `/`.",
      careful: "A wrong root directory builds nothing and reports success.",
    },
    {
      where: `${base}/workers/services/view/${f.worker ?? "<worker>"}/production/settings`,
      do: "Settings › Domains & Routes › Add › Custom domain.",
      careful: "The dialog wants the SUBDOMAIN alone — \"www\" — not \"www.example.com\". The zone was chosen on the step before.",
    },
    {
      where: "the same screen, if it refuses",
      do: "Delete the old host's A or CNAME record in DNS first, then add the domain again.",
      careful: "Cloudflare refuses a Custom Domain while an \"externally managed\" record exists, and it names neither the record nor the host. Never touch MX or TXT — those are the client's email.",
    },
  ];
}

/** The clicks as text, for the chat to say when the PC is off. */
export function clicksAsText(clicks: ClickStep[]): string {
  return clicks
    .map((c, i) => `${i + 1}. ${c.where} — ${c.do}${c.careful ? `\n   Careful: ${c.careful}` : ""}`)
    .join("\n");
}

/**
 * The records that block a Custom Domain, picked out of a zone's DNS.
 *
 * Only A, AAAA and CNAME, only at the apex or on the hostname being attached,
 * and only when they are not already Cloudflare's own. Everything else in the
 * zone — MX, TXT, SRV, CAA — is the domain's mail and verification and is not
 * this feature's business.
 */
export function blockingRecords(
  records: { id?: string; type?: string; name?: string; content?: string; proxied?: boolean }[],
  domain: string,
): { id: string; type: string; name: string; content: string }[] {
  const apex = domain.replace(/^www\./, "").toLowerCase();
  if (!apex) return [];
  const wanted = new Set([apex, `www.${apex}`]);
  return records
    .filter((r) => ["A", "AAAA", "CNAME"].includes(String(r.type ?? "").toUpperCase()))
    .filter((r) => wanted.has(String(r.name ?? "").toLowerCase()))
    // A record Cloudflare is already proxying for this site is not in the way.
    .filter((r) => !String(r.content ?? "").toLowerCase().endsWith(".workers.dev"))
    .map((r) => ({
      id: String(r.id ?? ""),
      type: String(r.type ?? "").toUpperCase(),
      name: String(r.name ?? ""),
      content: String(r.content ?? ""),
    }))
    .filter((r) => r.id);
}

// ---------------------------------------------------------------------------
// The build log, in plain words
// ---------------------------------------------------------------------------

/** A build log read for the owner rather than handed to them raw. */
export interface BuildRead {
  /** What happened, in one line. */
  headline: string;
  /** Why it happened, when the log gives it away. "" when it does not. */
  why: string;
  /** What to do about it. "" when the log does not say. */
  fix: string;
  /** The lines worth looking at: what was matched, then the end of the log. */
  lines: string[];
}

/**
 * Known failure signatures, written from builds that actually failed here.
 *
 * The owner should never have to read a 400-line log to learn that a source
 * map blew a limit nobody mentions. Each entry is one real thing Cloudflare
 * does, said the way a person would say it. Order matters: the first match
 * wins, so the specific ones come before "the build command failed".
 */
const SIGNS: { test: RegExp; why: string; fix: string }[] = [
  {
    test: /source\s*map|sourcemap/i,
    why: "The source maps pushed the upload past its own limit. Workers allow 64 MiB of script but only 60 MiB of source maps, and the two are counted separately.",
    fix: "Turn source maps off for the production build, then push again. A dry run does not catch this — it only measures the script.",
  },
  {
    test: /exceed(s|ed)?\s+(the\s+)?(size|limit)|too large|larger than the \d+ ?MiB|startup (cpu )?time limit/i,
    why: "The bundle is over the size Workers accepts.",
    fix: "Drop what the site does not need at runtime — big dependencies, bundled images, dev-only code — and push again.",
  },
  {
    test: /cannot find module|module not found|failed to resolve import/i,
    why: "The build asked for a package that is not in the repository's lockfile.",
    fix: "Install it and commit both package.json and the lockfile, then push again.",
  },
  {
    test: /type error|TS\d{4}:/i,
    why: "TypeScript refused the code, so the build stopped before it bundled anything.",
    fix: "The first type error in the log is the one to fix — the rest are usually its echo.",
  },
  {
    test: /missing (required )?(env|environment)|is not set|undefined environment variable/i,
    why: "A secret the build needs is not set on this Worker.",
    fix: "Add it in Cloudflare → the Worker → Settings → Variables, as a secret, then run the build again. Nothing in this folder is sent there automatically.",
  },
  {
    test: /out of memory|heap out of memory|killed/i,
    why: "The build ran out of memory and was killed.",
    fix: "Usually one step doing too much at once — a full type check and a bundle together. Split the build command.",
  },
  {
    test: /repository not found|permission denied|authentication failed|could not read from remote/i,
    why: "Cloudflare could not read the repository.",
    fix: "The GitHub grant has lapsed or no longer covers this repo. Reconnect it on the \"Cloudflare builds from it\" step.",
  },
  {
    test: /no wrangler\.(toml|json|jsonc)|wrangler configuration/i,
    why: "There is no wrangler config in the repository, so Cloudflare does not know what to deploy.",
    fix: "Commit a wrangler.jsonc at the root naming the Worker and its entry point.",
  },
  {
    test: /command not found|ENOENT|exit code (1|2|127)|build command failed|npm err!/i,
    why: "The build command itself failed.",
    fix: "The lines above the failure say which command and on which file.",
  },
];

/**
 * Read a Cloudflare build log the way a person would.
 *
 * Pure on purpose: the same answer is drawn on the client's desk and spoken by
 * the chat, and it is testable without a network. It never invents a cause —
 * with nothing recognised it says so and shows the end of the log, which is
 * where the real reason almost always is.
 */
export function readBuildLog(input: { status?: string; lines?: string[] }): BuildRead {
  const lines = (input.lines ?? []).map((l) => l.replace(/\s+$/, "")).filter(Boolean);
  const status = (input.status ?? "").toLowerCase();
  const failed = /fail|error|cancel|time.?out/.test(status);

  if (!lines.length) {
    return {
      headline: failed ? "The last build failed, and Cloudflare kept no log for it." : `The last build is "${input.status || "unknown"}".`,
      why: "",
      fix: failed ? "Run it again from Cloudflare — a build with no log usually means it never started." : "",
      lines: [],
    };
  }

  if (!failed) {
    return {
      headline: `The last build finished${status ? ` — "${input.status}"` : ""}.`,
      why: "",
      fix: "",
      lines: lines.slice(-8),
    };
  }

  const hit = SIGNS.find((s) => lines.some((l) => s.test.test(l)));
  const matched = hit ? lines.filter((l) => hit.test.test(l)).slice(0, 3) : [];
  const tail = lines.slice(-8).filter((l) => !matched.includes(l));

  return {
    headline: hit ? "The build failed, and the log says why." : "The build failed, and the log does not name a cause this reader knows.",
    why: hit?.why ?? "",
    fix: hit?.fix ?? "The end of the log is below — the last line before the failure is nearly always the real one.",
    lines: [...matched, ...tail],
  };
}
