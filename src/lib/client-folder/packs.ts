// ---------------------------------------------------------------------------
// Client folder — the schema packs.
//
// This is Profile's mechanic (src/lib/profile/packs.ts) pointed at a client
// instead of at the owner: a stated fact fires a pack, and the pack writes the
// shape, so the owner answers fields instead of designing a folder structure.
//
// The types come straight from Profile rather than being re-declared. That is
// the whole point of modelling it on Profile: one `Node`, one `Field`, one
// `Pack`, one redactor. A second set would mean a second thing to keep right.
//
// The packs themselves are DELIVERY-shaped, because that is what a client
// folder is for. Every field here is one the owner has actually had to go and
// find in the middle of shipping a site: which repo, which Cloudflare account,
// which zone the domain is on, who to invoice, who to email when it breaks.
// ---------------------------------------------------------------------------

import type { IconName, Pack } from "@/lib/profile/types";

export type { Field, FieldKind, IconName, Node, Pack, Source } from "@/lib/profile/types";

export const CLIENT_PACKS: Pack[] = [
  {
    id: "client",
    label: "The client",
    icon: "Users",
    cues: ["the client is", "my client", "company name", "they run", "their business"],
    fields: [
      { label: "Business name", kind: "text" },
      { label: "What they do", kind: "multiline" },
      { label: "Main contact", kind: "text" },
      { label: "Phone", kind: "phone" },
      { label: "Email", kind: "email" },
      { label: "Address", kind: "address" },
      { label: "How we started", kind: "multiline" },
      { label: "Time zone", kind: "text" },
    ],
  },
  {
    id: "contact",
    label: "A person there",
    icon: "Users",
    cues: ["talk to", "their manager", "the owner is", "cc", "ask for"],
    fields: [
      { label: "Name", kind: "text" },
      { label: "Their job", kind: "text" },
      { label: "Phone", kind: "phone" },
      { label: "Email", kind: "email" },
      { label: "Best way to reach them", kind: "text" },
      { label: "Notes", kind: "multiline" },
    ],
  },
  {
    id: "domain",
    label: "Domain",
    icon: "Globe",
    cues: ["their domain", "the address is", "dot com", "registered with", "nameservers"],
    fields: [
      { label: "Domain", kind: "text" },
      { label: "Registered with", kind: "text" },
      { label: "Who owns the account", kind: "text" },
      { label: "Renews", kind: "date" },
      { label: "Nameservers", kind: "multiline" },
      { label: "Registrar login", kind: "secret" },
    ],
  },
  {
    id: "hosting",
    label: "Hosting",
    icon: "Server",
    cues: ["hosted on", "cloudflare", "vercel", "the worker", "their account"],
    fields: [
      { label: "Host", kind: "text" },
      { label: "Account name", kind: "text" },
      { label: "Account id", kind: "text" },
      { label: "Project / Worker name", kind: "text" },
      { label: "Live address", kind: "url" },
      { label: "API token", kind: "secret" },
    ],
  },
  {
    id: "repo",
    label: "Code",
    icon: "Database",
    cues: ["the repo", "github", "the branch", "source code"],
    fields: [
      { label: "Repository", kind: "text" },
      { label: "Branch that deploys", kind: "text" },
      { label: "Who else has access", kind: "multiline" },
      { label: "Build command", kind: "text" },
    ],
  },
  {
    id: "brand",
    label: "Brand",
    icon: "Star",
    cues: ["their colours", "their logo", "the font", "brand"],
    fields: [
      { label: "Colours", kind: "text" },
      { label: "Fonts", kind: "text" },
      { label: "Logo files", kind: "text" },
      { label: "Tone of voice", kind: "multiline" },
      { label: "What they do not want", kind: "multiline" },
    ],
  },
  {
    id: "billing",
    label: "Money",
    icon: "Cash",
    cues: ["they pay", "invoice", "retainer", "the price", "deposit"],
    fields: [
      { label: "What they pay", kind: "money" },
      { label: "How often", kind: "text" },
      { label: "Invoice to", kind: "text" },
      { label: "Paid by", kind: "text" },
      { label: "Last paid", kind: "date" },
      { label: "Notes", kind: "multiline" },
    ],
  },
  {
    id: "access",
    label: "Access they gave me",
    icon: "Key",
    cues: ["they gave me", "the login is", "invited me", "access to"],
    fields: [
      { label: "What it is", kind: "text" },
      { label: "Where", kind: "url" },
      { label: "Username", kind: "text" },
      { label: "Password", kind: "secret" },
      { label: "Given on", kind: "date" },
      { label: "Must be removed when done", kind: "text" },
    ],
  },
  {
    id: "agreement",
    label: "What was agreed",
    icon: "Flag",
    cues: ["we agreed", "the scope", "deadline", "they asked for"],
    fields: [
      { label: "Scope", kind: "multiline" },
      { label: "Agreed on", kind: "date" },
      { label: "Due", kind: "date" },
      { label: "Not included", kind: "multiline" },
      { label: "Where it is written down", kind: "url" },
    ],
  },
  {
    id: "note",
    label: "Just a folder",
    icon: "Folder",
    cues: ["keep this", "a note about"],
    fields: [],
  },
];

const BY_ID = new Map(CLIENT_PACKS.map((p) => [p.id, p]));

export function clientPack(id: string): Pack | undefined {
  return BY_ID.get(id);
}

/**
 * The roots a new client folder is born with.
 *
 * Deliberately short. Profile learned this the hard way: a seeded tree of
 * twenty empty folders reads as a chore, and a model shown an empty one writes
 * "Brand folder is on file" into the briefing as though it were a fact. These
 * four are the ones every client has, and the rest are one click away.
 */
export const CLIENT_ROOTS: { name: string; pack: string; icon: IconName }[] = [
  { name: "The client", pack: "client", icon: "Users" },
  { name: "Domain", pack: "domain", icon: "Globe" },
  { name: "Hosting", pack: "hosting", icon: "Server" },
  { name: "Code", pack: "repo", icon: "Database" },
];

/** Packs ranked for the add menu — the ones a client folder wants first. */
export function addMenu(): Pack[] {
  return CLIENT_PACKS;
}
