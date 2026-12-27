import "server-only";

import { mcpContext, sameToken, tokenFrom } from "@/lib/jarvis/server/mcpAuth";

/**
 * Whose library the PC's builder is working on. Live, that is the one account
 * the connector's token belongs to. In local demo mode (no Supabase at all) the
 * page keeps its library under "local", so the builder may reach the same one,
 * still only with the token this machine was started with.
 */
export function builderAccount(req: Request): { available: true; userId: string } | { available: false; reason: string; status: number } {
  const demo = !process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (demo && sameToken(tokenFrom(req), process.env.JARVIS_MCP_TOKEN ?? "")) return { available: true, userId: "local" };
  return mcpContext(req);
}
