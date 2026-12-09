// ---------------------------------------------------------------------------
// Client folder — the store, and the briefing derived from it.
//
// Modelled on Profile, and sharing its primitives on purpose: the same flat
// `Node[]` with parent pointers, the same `Field`, the same `secret` kind, and
// the same ONE redactor (`redactForAi`) between the folder and any model. What
// is different is where it lives: Profile is one store for one owner, and a
// client folder belongs to a website — so it is a field on the Client Review
// project (`ClientProject.folder`), written where that project already lives.
//
// `portalView` is a whitelist, so a folder is owner-only for free: the client's
// own link cannot see it because nothing copies it into their view.
//
// Everything here is pure and synchronous, so the tests need no browser and no
// network.
// ---------------------------------------------------------------------------

import {
  childrenOf,
  countFilled,
  newField,
  nodeById,
  pathOf,
  roots,
  today,
  uid,
} from "@/lib/profile/model";
import { isSecret, redactForAi } from "@/lib/profile/redact";
import { currentVersion } from "@/lib/client-review/logic";
import type { ClientProject } from "@/lib/client-review/types";
import type { Field, FieldKind, IconName, Node, Source } from "@/lib/profile/types";
import { CLIENT_ROOTS, clientPack } from "./packs";

export interface ClientFolder {
  version: 1;
  nodes: Node[];
  /** One short line the owner wants carried into every brief. Never derived. */
  headline: string;
  /** The derived briefing, and when it was built. */
  brief: string;
  briefAt: string;
  updatedAt: string;
}

export function emptyFolder(): ClientFolder {
  return { version: 1, nodes: [], headline: "", brief: "", briefAt: "", updatedAt: "" };
}

/** A node shaped by a CLIENT pack (profile's `newNode` only knows profile's). */
export function newClientNode(
  name: string,
  parentId: string | null,
  pack = "",
  icon: IconName = "Folder",
): Node {
  const p = clientPack(pack);
  return {
    id: uid(),
    parentId,
    name,
    pack,
    icon: p?.icon ?? icon,
    // Empty rows rather than absent ones: an empty "Account id" row is the
    // prompt that gets it filled, which a missing row never is.
    fields: (p?.fields ?? []).map((f) => newField(f.label, f.kind, "", "you")),
    notes: "",
    createdAt: today(),
    updatedAt: today(),
  };
}

/**
 * A folder for a website that has none yet.
 *
 * Seeded from what the project already knows, so the first open is never an
 * empty screen: the client's name, the live address, the repo. Those are facts
 * the owner typed somewhere else, and re-asking for them is the thing a folder
 * is supposed to stop.
 */
export function seedFolder(known: {
  clientName?: string;
  siteName?: string;
  liveUrl?: string;
  repo?: string;
} = {}): ClientFolder {
  const nodes: Node[] = CLIENT_ROOTS.map((r) => newClientNode(r.name, null, r.pack, r.icon));
  const set = (nodeName: string, label: string, value: string) => {
    if (!value) return;
    const node = nodes.find((n) => n.name === nodeName);
    const field = node?.fields.find((f) => f.label === label);
    if (field) field.value = value;
  };
  set("The client", "Business name", known.clientName ?? "");
  set("Domain", "Domain", hostOnly(known.liveUrl ?? ""));
  set("Hosting", "Live address", known.liveUrl ?? "");
  set("Code", "Repository", known.repo ?? "");
  // Filled in rather than spread over: spreading emptyFolder() let the
  // bundler inline its literal and write nodes and updatedAt twice in one
  // object, which reads as a mistake even though the last value wins.
  const folder = emptyFolder();
  folder.nodes = nodes;
  folder.updatedAt = today();
  return folder;
}

function hostOnly(url: string): string {
  if (!url) return "";
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// --- writing --------------------------------------------------------------

export function addNode(
  folder: ClientFolder,
  name: string,
  parentId: string | null,
  pack = "",
): { folder: ClientFolder; id: string } {
  const node = newClientNode(name.trim() || "Untitled", parentId, pack);
  const children = (clientPack(pack)?.children ?? []).map((c) => newClientNode(c.name, node.id, c.pack ?? "", c.icon));
  return {
    folder: { ...folder, nodes: [...folder.nodes, node, ...children], updatedAt: today() },
    id: node.id,
  };
}

export function renameNode(folder: ClientFolder, id: string, name: string): ClientFolder {
  return {
    ...folder,
    nodes: folder.nodes.map((n) => (n.id === id ? { ...n, name: name.trim() || n.name, updatedAt: today() } : n)),
    updatedAt: today(),
  };
}

export function removeNode(folder: ClientFolder, id: string): ClientFolder {
  const doomed = new Set<string>([id]);
  // Walk until nothing new is caught, so a deep branch goes with its root.
  for (let pass = 0; pass < folder.nodes.length; pass++) {
    const before = doomed.size;
    for (const n of folder.nodes) if (n.parentId && doomed.has(n.parentId)) doomed.add(n.id);
    if (doomed.size === before) break;
  }
  return { ...folder, nodes: folder.nodes.filter((n) => !doomed.has(n.id)), updatedAt: today() };
}

export function setField(
  folder: ClientFolder,
  nodeId: string,
  fieldId: string,
  value: string,
  source: Source = "you",
): ClientFolder {
  return {
    ...folder,
    nodes: folder.nodes.map((n) =>
      n.id !== nodeId
        ? n
        : {
            ...n,
            updatedAt: today(),
            fields: n.fields.map((f) =>
              f.id === fieldId ? { ...f, value, source, confirmed: source !== "ai", updatedAt: today() } : f,
            ),
          },
    ),
    updatedAt: today(),
  };
}

export function addField(
  folder: ClientFolder,
  nodeId: string,
  label: string,
  kind: FieldKind = "text",
  value = "",
  source: Source = "you",
): ClientFolder {
  const field = newField(label.trim() || "Note", kind, value, source);
  return {
    ...folder,
    nodes: folder.nodes.map((n) => (n.id !== nodeId ? n : { ...n, fields: [...n.fields, field], updatedAt: today() })),
    updatedAt: today(),
  };
}

export function removeField(folder: ClientFolder, nodeId: string, fieldId: string): ClientFolder {
  return {
    ...folder,
    nodes: folder.nodes.map((n) =>
      n.id !== nodeId ? n : { ...n, fields: n.fields.filter((f) => f.id !== fieldId), updatedAt: today() },
    ),
    updatedAt: today(),
  };
}

export function setNotes(folder: ClientFolder, nodeId: string, notes: string): ClientFolder {
  return {
    ...folder,
    nodes: folder.nodes.map((n) => (n.id !== nodeId ? n : { ...n, notes, updatedAt: today() })),
    updatedAt: today(),
  };
}

/**
 * Write a value by the names a person (or a model) would say it in — "Hosting
 * › Account id" — creating the folder and the row if they are not there.
 *
 * This is what the chat writes through. Matching on labels rather than on ids
 * is what lets "put their account id in the hosting folder" work without the
 * model having first read the folder and memorised eight random ids.
 */
export function write(
  folder: ClientFolder,
  where: { folder: string; field: string; value: string; kind?: FieldKind; source?: Source },
): { folder: ClientFolder; said: string } {
  const source = where.source ?? "ai";
  const wanted = norm(where.folder);
  let node = folder.nodes.find((n) => norm(n.name) === wanted);
  let next = folder;
  if (!node) {
    const pack = bestPack(where.folder);
    const made = addNode(next, where.folder, null, pack);
    next = made.folder;
    node = nodeById(next.nodes, made.id)!;
  }
  const field = node.fields.find((f) => norm(f.label) === norm(where.field));
  if (field) {
    next = setField(next, node.id, field.id, where.value, source);
  } else {
    const kind = where.kind ?? guessKind(where.field);
    next = addField(next, node.id, where.field, kind, where.value, source);
  }
  const shown = isSecret(where.field, where.kind ?? "") ? "[held]" : where.value;
  return { folder: next, said: `${node.name} › ${where.field} = ${shown}` };
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function bestPack(name: string): string {
  const n = norm(name);
  if (/host|cloudflare|vercel|worker|deploy/.test(n)) return "hosting";
  if (/domain|dns|registrar|nameserver/.test(n)) return "domain";
  if (/repo|github|code|branch/.test(n)) return "repo";
  if (/money|bill|invoice|pay|price/.test(n)) return "billing";
  if (/brand|colour|color|logo|font/.test(n)) return "brand";
  if (/contact|person|people/.test(n)) return "contact";
  if (/access|login|credential/.test(n)) return "access";
  if (/agree|scope|contract/.test(n)) return "agreement";
  if (/client|business|company/.test(n)) return "client";
  return "note";
}

/** A kind from the row's name, so a model never has to pass one. */
export function guessKind(label: string): FieldKind {
  if (isSecret(label, "")) return "secret";
  const n = norm(label);
  if (/email/.test(n)) return "email";
  if (/phone|mobile|tel/.test(n)) return "phone";
  if (/address/.test(n) && !/live address|web address/.test(n)) return "address";
  if (/url|site|link|live address|web address|posting/.test(n)) return "url";
  if (/date|renews|due|started|ended|paid on|given on|agreed on|last paid/.test(n)) return "date";
  if (/price|pay|cost|fee|rate|amount|retainer|deposit/.test(n)) return "money";
  if (/notes|scope|tone|how |what |who else|nameservers/.test(n)) return "multiline";
  return "text";
}

// --- reading --------------------------------------------------------------

/** The value of a row named like this, anywhere in the folder. "" when there is none. */
export function valueOf(folder: ClientFolder, folderName: string, fieldName: string): string {
  const node = folder.nodes.find((n) => norm(n.name) === norm(folderName));
  return node?.fields.find((f) => norm(f.label) === norm(fieldName))?.value.trim() ?? "";
}

/** Every row named like this across the whole folder, with its path. */
export function findRows(folder: ClientFolder, fieldName: string): { path: string; field: Field }[] {
  const out: { path: string; field: Field }[] = [];
  for (const n of folder.nodes) {
    for (const f of n.fields) {
      if (norm(f.label).includes(norm(fieldName)) && f.value.trim()) {
        out.push({ path: pathOf(folder.nodes, n.id), field: f });
      }
    }
  }
  return out;
}

export function filledCount(folder: ClientFolder): number {
  return folder.nodes.reduce((n, node) => n + countFilled(node), 0);
}

/**
 * The folder as text for a model — the ONE representation allowed to leave the
 * browser, and the reason this file imports Profile's redactor rather than
 * serialising nodes itself. Secrets come out as `[held in vault]`.
 */
export function folderText(folder: ClientFolder, opts: { maxChars?: number; withIds?: boolean } = {}): string {
  return redactForAi(
    folder.nodes,
    { name: "", birthday: "", pronouns: "", email: "", phone: "", location: "", headline: folder.headline },
    { maxChars: opts.maxChars ?? 8_000, values: true, withIds: opts.withIds ?? false, onlyFilled: true },
  );
}

/**
 * "About this client" — the derived briefing.
 *
 * Profile's About Me is a page because a person's tree gets to 300 folders. A
 * client folder is smaller and more operational, so this is shorter and
 * ordered by what the owner needs in the first five seconds: who they are, what
 * is live, where the code is, who to talk to, what they owe.
 *
 * Built with no model at all. An offline briefing that is always right beats a
 * written one that needs a key, and this is read on every chat turn.
 */
export function clientBrief(folder: ClientFolder, siteName = ""): string {
  const lines: string[] = [];
  const name = valueOf(folder, "The client", "Business name");
  const what = valueOf(folder, "The client", "What they do");
  const head = folder.headline.trim();

  lines.push(`# ${name || siteName || "This client"}`);
  if (head) lines.push(head);
  if (what) lines.push(what);

  const domain = valueOf(folder, "Domain", "Domain");
  const live = valueOf(folder, "Hosting", "Live address");
  const host = valueOf(folder, "Hosting", "Host");
  const repo = valueOf(folder, "Code", "Repository");
  const branch = valueOf(folder, "Code", "Branch that deploys");
  const where: string[] = [];
  if (live) where.push(`Live at ${live}`);
  else if (domain) where.push(`Domain ${domain}, not live yet`);
  if (host) where.push(`hosted on ${host}`);
  if (repo) where.push(`code in ${repo}${branch ? ` (${branch} deploys)` : ""}`);
  if (where.length) lines.push("", "## Where it lives", `- ${where.join(" · ")}`);

  const people = folder.nodes
    .filter((n) => n.pack === "contact" || n.pack === "client")
    .flatMap((n) => {
      const who = valueOf(folder, n.name, "Name") || valueOf(folder, n.name, "Main contact");
      const mail = n.fields.find((f) => f.kind === "email" && f.value.trim())?.value.trim() ?? "";
      const tel = n.fields.find((f) => f.kind === "phone" && f.value.trim())?.value.trim() ?? "";
      const bits = [who, mail, tel].filter(Boolean);
      return bits.length ? [`- ${bits.join(" · ")}`] : [];
    });
  if (people.length) lines.push("", "## Who to talk to", ...people);

  const pays = valueOf(folder, "Money", "What they pay");
  const often = valueOf(folder, "Money", "How often");
  if (pays) lines.push("", "## Money", `- ${pays}${often ? ` ${often}` : ""}`);

  const held = folder.nodes.flatMap((n) =>
    n.fields.filter((f) => isSecret(f.label, f.kind) && f.value.trim()).map((f) => `- ${n.name} › ${f.label} (held, never shown)`),
  );
  if (held.length) lines.push("", "## Access on file", ...held);

  const open = folder.nodes.flatMap((n) => (n.notes.trim() ? [`- ${n.name}: ${n.notes.trim()}`] : []));
  if (open.length) lines.push("", "## Notes", ...open.slice(0, 6));

  return lines.join("\n").slice(0, 3_000);
}

/** Rebuild the stored briefing. Pure — the caller saves the result. */
export function rebuildBrief(folder: ClientFolder, siteName = ""): ClientFolder {
  return { ...folder, brief: clientBrief(folder, siteName), briefAt: today() };
}

// --- browsing -------------------------------------------------------------

/**
 * The folder a website already has, or one seeded from what the project
 * knows. Pure, so the library can read a client's record without a round
 * trip — the desk and the card then say the same thing about the same client.
 */
export function folderOf(p: ClientProject): ClientFolder {
  if (p.folder) return p.folder;
  return seedFolder({
    clientName: p.clientName,
    siteName: p.name,
    liveUrl: currentVersion(p)?.siteUrl ?? "",
    repo: p.repo,
  });
}

/** What a folder is carrying, as three yes/nos plus how many rows are filled. */
export interface RecordMarks {
  /** A repository is written down. NOT a claim that it holds the site. */
  repo: boolean;
  /** A Cloudflare account and a Worker are written down. */
  hosting: boolean;
  /** A domain is written down. */
  domain: boolean;
  filled: number;
}

/**
 * Read the three rows that decide whether a site can be delivered at all.
 *
 * This says what is ON RECORD, never what is true: the ladder in ./deliver.ts
 * is the only thing that may say a step is done, and it asks GitHub and
 * Cloudflare before it does. A card that went green because a box was typed
 * into would be lying in the one place the owner trusts it.
 */
export function recordMarks(folder: ClientFolder): RecordMarks {
  const has = (f: string, k: string) => Boolean(valueOf(folder, f, k).trim());
  return {
    repo: has("Code", "Repository"),
    hosting: has("Hosting", "Account id") && has("Hosting", "Project / Worker name"),
    domain: has("Domain", "Domain"),
    filled: filledCount(folder),
  };
}

export { childrenOf, countFilled, nodeById, pathOf, roots };
