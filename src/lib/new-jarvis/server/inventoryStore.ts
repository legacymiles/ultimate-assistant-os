import "server-only";

// ---------------------------------------------------------------------------
// The last scan of the owner's PC, kept so their PHONE can see it.
//
// The scan itself only works on the machine it describes: the bridge reads
// C:\pinokio and nothing in the cloud can. That is correct, and it leaves one
// hole — open the Router on a phone, or with the laptop asleep, and there is
// nothing to show at all.
//
// So whenever the PC does scan, the page posts the result here, and every other
// device reads it with the time it was true. Never presented as live: the page
// stamps it "as of 2 hours ago, on LOQ", because a cached inventory shown as
// current is the exact lie this page was built to stop telling.
//
// One document per account, in public.server_docs — no migration, service role
// only, and nothing in it is secret: file names and sizes on the owner's own
// disk. Paths ARE included, because "show me the folder" is the next thing they
// want and the path is what makes that possible.
// ---------------------------------------------------------------------------

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import type { Scan } from "../inventory";

const NO_HOST = "This host can't remember the scan. On the live site it needs SUPABASE_SERVICE_ROLE_KEY.";

const safe = (uid: string) => uid.replace(/[^a-zA-Z0-9-]/g, "");
const docName = (uid: string) => `.pc-models.${safe(uid)}.json`;

/** A ceiling, so a mis-configured root cannot write a megabyte of paths. */
const MAX_FILES = 1500;

export interface Remembered {
  scan: Scan | null;
  /** When this copy was stored, which is not when the scan ran. */
  savedAt: string;
}

/** The machine's own memory, if the bridge that wrote this scan reported it. */
function cleanMemory(raw: unknown): Scan["memory"] {
  if (!raw || typeof raw !== "object") return undefined;
  const m = raw as Record<string, unknown>;
  const ramMb = Number(m.ramMb);
  if (!Number.isFinite(ramMb) || ramMb <= 0) return undefined;
  const vramMb = Number(m.vramMb);
  return {
    ramMb: Math.round(ramMb),
    gpu: typeof m.gpu === "string" ? m.gpu.slice(0, 80) : undefined,
    vramMb: Number.isFinite(vramMb) && vramMb > 0 ? Math.round(vramMb) : undefined,
  };
}

/** Only the fields the page draws, and only from a shape that really is one. */
export function clean(raw: unknown): Scan | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<Scan>;
  if (typeof s.scannedAt !== "string" || !Array.isArray(s.files)) return null;
  return {
    scannedAt: s.scannedAt,
    machine: typeof s.machine === "string" ? s.machine.slice(0, 60) : "a PC",
    // What that machine has to hold a model in. Kept so a phone can still say
    // how a model would run on the PC it is remembering, not just how big it is.
    memory: cleanMemory(s.memory),
    apps: Array.isArray(s.apps) ? s.apps.filter((a): a is string => typeof a === "string").slice(0, 40) : [],
    roots: Array.isArray(s.roots)
      ? s.roots
          .filter((r): r is Scan["roots"][number] => Boolean(r) && typeof r === "object")
          .slice(0, 40)
          .map((r) => ({
            id: String(r.id ?? ""),
            app: String(r.app ?? ""),
            label: String(r.label ?? ""),
            path: String(r.path ?? ""),
            files: Number(r.files) || 0,
            bytes: Number(r.bytes) || 0,
          }))
      : [],
    files: s.files
      .filter((f): f is Scan["files"][number] => Boolean(f) && typeof f === "object")
      .slice(0, MAX_FILES)
      .map((f) => ({
        name: String(f.name ?? "").slice(0, 200),
        rel: String(f.rel ?? "").slice(0, 400),
        path: String(f.path ?? "").slice(0, 400),
        bytes: Number(f.bytes) || 0,
        at: typeof f.at === "string" ? f.at : new Date(0).toISOString(),
        root: String(f.root ?? "").slice(0, 60),
        app: String(f.app ?? "").slice(0, 40),
      })),
    truncated: Boolean(s.truncated),
  };
}

export async function readScan(uid: string): Promise<Remembered> {
  const raw = await readDoc<Remembered>(docName(uid), dataDir());
  return {
    scan: clean(raw?.scan),
    savedAt: typeof raw?.savedAt === "string" ? raw.savedAt : "",
  };
}

export async function saveScan(uid: string, scan: unknown): Promise<Remembered> {
  const next: Remembered = { scan: clean(scan), savedAt: new Date().toISOString() };
  if (!next.scan) throw new Error("That is not a scan of a PC.");
  if (!(await writeDoc(docName(uid), dataDir(), next))) throw new Error(NO_HOST);
  return next;
}
