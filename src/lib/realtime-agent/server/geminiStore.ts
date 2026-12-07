import "server-only";

// Google's side of the fourth agent, kept the same way Anam's key is:
//
//   .realtime-agent-gemini.json   (server_docs, service role only)
//
// A service-account JSON, a project id and a region. The JSON holds a private
// key, so it goes one way — nothing here ever returns it, only the service
// account's email address, which is public by nature and is what lets the page
// say WHICH key is in use.
//
// The environment wins when it sets GOOGLE_SERVICE_ACCOUNT_JSON, so a properly
// configured host behaves exactly as it would without any of this.

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { DEFAULT_REGION, REGIONS } from "../gemini";
import { forgetToken, readServiceAccount, type ServiceAccount } from "./googleAuth";

const DOC = ".realtime-agent-gemini.json";

interface GeminiDoc {
  serviceAccount?: string;
  project?: string;
  region?: string;
  savedAt?: string;
}

const CACHE_MS = 30_000;
let cache: { at: number; doc: GeminiDoc } | null = null;

async function doc(): Promise<GeminiDoc> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.doc;
  let next: GeminiDoc = {};
  try {
    const raw = await readDoc<GeminiDoc>(DOC, dataDir());
    if (raw && typeof raw === "object") next = raw;
  } catch {
    /* unreadable is the same as unset: the page then offers the paste box */
  }
  cache = { at: Date.now(), doc: next };
  return next;
}

function okRegion(r: string | undefined): string {
  return r && (REGIONS as readonly string[]).includes(r) ? r : DEFAULT_REGION;
}

export interface GeminiSetup {
  sa: ServiceAccount | null;
  project: string;
  region: string;
  /** Where the credentials came from, so the page can say so. */
  source: "env" | "saved" | null;
}

export async function geminiSetup(): Promise<GeminiSetup> {
  const envJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (envJson) {
    const sa = readServiceAccount(envJson);
    if (sa) {
      return {
        sa,
        project: process.env.GOOGLE_CLOUD_PROJECT || sa.project_id || "",
        region: okRegion(process.env.GOOGLE_CLOUD_LOCATION),
        source: "env",
      };
    }
  }
  const d = await doc();
  const sa = d.serviceAccount ? readServiceAccount(d.serviceAccount) : null;
  if (!sa) return { sa: null, project: "", region: DEFAULT_REGION, source: null };
  return { sa, project: d.project || sa.project_id || "", region: okRegion(d.region), source: "saved" };
}

/** What the page may know: who, where, and never the key. */
export async function geminiState() {
  const s = await geminiSetup();
  return {
    set: Boolean(s.sa && s.project),
    source: s.source,
    account: s.sa?.client_email ?? "",
    project: s.project,
    region: s.region,
  };
}

export async function saveGemini(o: { serviceAccount: string; project?: string; region?: string }): Promise<boolean> {
  const sa = readServiceAccount(o.serviceAccount);
  if (!sa) return false;
  const next: GeminiDoc = {
    serviceAccount: o.serviceAccount,
    project: (o.project || sa.project_id || "").trim(),
    region: okRegion(o.region),
    savedAt: new Date().toISOString(),
  };
  try {
    const ok = await writeDoc(DOC, dataDir(), next);
    if (ok) {
      cache = { at: Date.now(), doc: next };
      // The old token belongs to the old key.
      forgetToken();
    }
    return ok;
  } catch {
    return false;
  }
}

export async function clearGemini(): Promise<boolean> {
  try {
    const ok = await writeDoc(DOC, dataDir(), {});
    if (ok) {
      cache = { at: Date.now(), doc: {} };
      forgetToken();
    }
    return ok;
  } catch {
    return false;
  }
}
