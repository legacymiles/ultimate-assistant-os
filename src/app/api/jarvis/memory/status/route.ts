import { NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// The status probe for the Memory tab's "Same memory everywhere" card.
//
// This used to be the GET on /api/jarvis/memory/mcp, which was a mistake: to
// an MCP client a GET on the server endpoint is the request to OPEN the
// server-to-client stream. Answering it with a JSON body reads as a stream
// that opened and died, so the client reconnected about twice a second,
// forever. That one bug was 96% of all traffic to this site (86,601 requests
// in 24 hours) and took the Worker over its memory limit often enough to 503
// every page. The MCP endpoint now answers GET with 405, as the spec says, and
// the probe lives here where no MCP client will ever look for it.
//
// Booleans only, never a secret: the card has to be able to say "you still
// need to set the token" to someone who, by definition, has not got one yet.
// ---------------------------------------------------------------------------

import { TOOLS } from "@/lib/jarvis/mcpProtocol";
import { mcpConfig, mcpReady } from "@/lib/jarvis/server/mcpAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    server: "jarvis-memory",
    ready: mcpReady(),
    config: mcpConfig(),
    tools: TOOLS.map((t) => t.name),
  });
}
