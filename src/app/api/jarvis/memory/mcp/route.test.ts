import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Every tool the connector lists has to reach something that handles it.
//
// `site_errors` and `download_failures` were listed for weeks while their cases
// sat inside the handler for `queue_…` names, so both answered "No tool named
// site_errors." The list (mcpProtocol.ts) and the handlers (route.ts) are two
// files, and nothing compared them. This does, through the real POST.
//
// Nothing here touches the owner's data: documents are in memory, the database
// client is a stub, and the network is off.
// ---------------------------------------------------------------------------

const docs = new Map<string, unknown>();
let email = "owner@example.com";

vi.mock("@/lib/server/docStore", () => ({
  isRemoteConfigured: () => false,
  readDoc: async (name: string) => docs.get(name) ?? null,
  readDocStrict: async (name: string) => docs.get(name) ?? null,
  writeDoc: async (name: string, _dir: string, data: unknown) => (docs.set(name, data), true),
  deleteDoc: async (name: string) => docs.delete(name),
  persistence: async () => ({ ok: true }),
}));
// `after` only works inside a real Next request; the bookkeeping it holds is not under test.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/jarvis/server/mcpAuth", () => ({
  mcpContext: () => ({
    available: true,
    userId: "user-1",
    profileId: "owner",
    db: {
      auth: { admin: { getUserById: async () => ({ data: { user: { email } } }) } },
      from: () => {
        throw new Error("no database in this test");
      },
    },
  }),
}));

import { TOOLS } from "@/lib/jarvis/mcpProtocol";
import { POST } from "./route";

async function call(name: string, args: Record<string, unknown> = {}): Promise<string> {
  const res = await POST(
    new Request("https://hub.test/api/jarvis/memory/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  const body = (await res.json()) as { result?: { content: { text: string }[] }; error?: { message: string } };
  return body.result?.content[0].text ?? body.error?.message ?? "";
}

describe("the connector's tools", () => {
  beforeEach(() => {
    docs.clear();
    email = "owner@example.com";
    vi.stubEnv("HUB_OWNER_EMAILS", "owner@example.com");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("no network in this test"))));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  // A tool may fail here for want of a database or an id. What it may not do is
  // say it does not exist.
  it.each(TOOLS.map((t) => t.name))("%s reaches a handler", async (name) => {
    const text = await call(name);
    expect(text).not.toBe("");
    expect(text).not.toContain("No tool named");
  });

  it("still says so for a name it does not list", async () => {
    expect(await call("not_a_tool")).toBe("No tool named not_a_tool.");
  });

  it("site_errors lists the open failures, for the owner only", async () => {
    const { reportServer } = await import("@/lib/site-errors/store");
    expect(await call("site_errors")).toBe("No open site errors in the last 7 days.");
    await reportServer(new Error("the clip reader fell over"), "seedance-studio/direct");
    expect(await call("site_errors")).toContain("the clip reader fell over");
    email = "stranger@example.com";
    expect(await call("site_errors")).toBe("The site's error log is for the owner's account only.");
  });
});
