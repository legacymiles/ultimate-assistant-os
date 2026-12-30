import "server-only";

// ---------------------------------------------------------------------------
// Reading the owner's record for an agent that has no browser.
//
// Both halves of the record live in `app_state` rows the browser writes:
// the Profiles board (`profiles:v1`) and the Profile tree (`jarvis-profile-v1`).
// A Claude Code session has no cookie session, so it arrives through the memory
// connector's pinned account (see server/mcpAuth) and this file reads those two
// rows with the service role.
//
// READ ONLY. Nothing here writes, and the text it produces is already redacted
// by the two functions that own that job: `agentView` masks the board's private
// rows, `redactForAi` drops the tree's secrets. Neither is re-implemented here.
// ---------------------------------------------------------------------------

import { agentView } from "../forAgent";
import { redactForAi } from "@/lib/profile/redact";
import { STORE_KEY } from "@/lib/profile/model";
import type { ProfilesData } from "../types";
import type { DriveFacts } from "../mail/storage";
import type { Basics, Node } from "@/lib/profile/types";

const BOARD_KEY = "profiles:v1";

interface Reader {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client type is not wired up in this repo.
  db: any;
  userId: string;
}

async function row<T>(ctx: Reader, key: string): Promise<T | null> {
  try {
    const { data } = await ctx.db.from("app_state").select("data").eq("user_id", ctx.userId).eq("key", key).maybeSingle();
    return (data?.data as T) ?? null;
  } catch {
    return null;
  }
}

/**
 * The website's Drive backup registry (Dashboard › Drive backup): every
 * connected Google account with Google's storage numbers, its last backup and
 * the files the backup put there. Tokens are never in this row.
 */
export async function readDriveAccounts(ctx: Reader): Promise<{ accounts: DriveFacts[]; target: string | null }> {
  const data = await row<{ accounts?: DriveFacts[]; target?: string | null }>(ctx, "drive-backup-accounts:v1");
  return { accounts: Array.isArray(data?.accounts) ? data!.accounts! : [], target: data?.target ?? null };
}

/** The board as the browser last saved it, or null when there is no row yet. */
export async function readBoard(ctx: Reader): Promise<ProfilesData | null> {
  const data = await row<ProfilesData>(ctx, BOARD_KEY);
  return data && typeof data === "object" && data.nodes ? data : null;
}

/** The record as an outside agent may read it: both halves, already redacted. */
export async function readRecord(ctx: Reader): Promise<string> {
  const [board, tree] = await Promise.all([
    readBoard(ctx),
    row<{ nodes?: Node[]; basics?: Basics }>(ctx, STORE_KEY),
  ]);

  const parts: string[] = [];
  if (board) parts.push(agentView(board));

  const nodes = Array.isArray(tree?.nodes) ? tree.nodes : [];
  if (nodes.length) {
    const text = redactForAi(nodes, (tree?.basics ?? {}) as Basics, { maxChars: 6_000, values: true, onlyFilled: true });
    if (text.trim()) parts.push(["THEIR FOLDERS", "", text].join("\n"));
  }

  if (!parts.length) {
    return [
      "The owner's record has not been set up on this deployment yet, or it is empty.",
      "",
      "Do not invent anything. If they tell you something that belongs in it, say you will pass it to Jarvis to save \u2014 the capture hook does that for you.",
    ].join("\n");
  }
  return parts.join("\n\n");
}
