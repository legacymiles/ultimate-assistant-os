// ---------------------------------------------------------------------------
// The one-time move of posts and drafts out of the board blob and into their
// own tables.
//
// Safe to run any number of times. Every row keeps the id it already had, so a
// second run is an upsert onto the same primary keys and changes nothing (D5) —
// which also means a run that failed half way is finished simply by running it
// again, with no cleanup and no "did it get as far as…?".
//
// What it does NOT do is delete anything from the blob. The blob stays the
// studio's read path until these tables have been verified live with real
// data; trimming it is a separate, later change, and doing both at once would
// leave no way back if the import turned out to be wrong.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";
import { readDoc, writeDoc } from "@/lib/server/docStore";
import { BOARD_KEY } from "../key";
import { planImport } from "../rows";
import { isTablesConfigured, readBoardBlob, rowCounts, upsertDrafts, upsertPosts } from "./tables";

const dir = () => process.env.SOCIAL_PERSONAS_DATA_DIR || path.resolve(".data");
const safe = (uid: string) => uid.replace(/[^a-z0-9_-]/gi, "").slice(0, 80) || "local";
const docName = (uid: string) => `social-personas-import:${safe(uid)}`;

/** What the last run of the import did, kept so the owner can see it happened. */
export interface ImportMark {
  at: string;
  posts: number;
  drafts: number;
  personas: number;
  /** Rows dropped as duplicates of one already planned — 0 in the normal case. */
  skipped: number;
}

export async function lastImport(uid: string): Promise<ImportMark | null> {
  return (await readDoc<ImportMark>(docName(uid), dir())) ?? null;
}

export interface ImportReport extends Partial<ImportMark> {
  ok: boolean;
  /** Plain English, with a next step when there is one (R3). */
  note: string;
  /** What is actually in each table for this account, after the run. */
  counts?: Record<string, number>;
  previous?: ImportMark | null;
}

/**
 * Read the saved board, write its posts and drafts as rows, record what
 * happened.
 *
 * Returns rather than throws on every failure path, because the caller is a
 * route whose job is to say what went wrong in words.
 */
export async function runImport(uid: string): Promise<ImportReport> {
  if (!isTablesConfigured()) {
    return {
      ok: false,
      note: "The database isn't connected on this install, so there's nothing to import into. The studio keeps working from its saved copy either way.",
    };
  }

  const previous = await lastImport(uid);
  const board = await readBoardBlob(uid, BOARD_KEY);
  if (!board) {
    return {
      ok: true,
      note: previous
        ? "No saved board to read right now — the earlier import still stands."
        : "Nothing saved to import yet. Open the studio on a signed-in device first, then run this again.",
      previous,
      counts: await rowCounts(uid),
    };
  }

  const plan = planImport(uid, board);
  const inBlob =
    board.personas.reduce((n, p) => n + (p.posts?.length ?? 0), 0) + board.personas.reduce((n, p) => n + (p.drafts?.length ?? 0), 0);
  const skipped = inBlob - plan.posts.length - plan.drafts.length;

  if (!plan.posts.length && !plan.drafts.length) {
    return {
      ok: true,
      note: `Read ${plan.personas} persona${plan.personas === 1 ? "" : "s"}, and there are no posts or drafts to move yet.`,
      personas: plan.personas,
      posts: 0,
      drafts: 0,
      skipped: 0,
      previous,
      counts: await rowCounts(uid),
    };
  }

  const posts = await upsertPosts(plan.posts);
  const drafts = posts.error ? { written: 0, error: posts.error } : await upsertDrafts(plan.drafts);
  const error = posts.error ?? drafts.error;

  const mark: ImportMark = {
    at: new Date().toISOString(),
    posts: posts.written,
    drafts: drafts.written,
    personas: plan.personas,
    skipped: Math.max(0, skipped),
  };
  // Record even a partial run: the mark is the record of what reached the
  // tables, not a claim that the job finished.
  await writeDoc(docName(uid), dir(), mark);

  return {
    ok: !error,
    ...mark,
    note: error
      ? `${error} ${posts.written} post${posts.written === 1 ? "" : "s"} and ${drafts.written} draft${drafts.written === 1 ? "" : "s"} did save. Run it again to finish — nothing is duplicated by a second run.`
      : `Moved ${mark.posts} post${mark.posts === 1 ? "" : "s"} and ${mark.drafts} draft${mark.drafts === 1 ? "" : "s"} from ${mark.personas} persona${mark.personas === 1 ? "" : "s"}. The studio's saved copy is untouched.`,
    previous,
    counts: await rowCounts(uid),
  };
}
