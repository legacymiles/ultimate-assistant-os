import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The admin API is public in middleware (the game's owner need not be the hub's
// owner), so the route's own check is the one that keeps a player out. These
// tests stand in the session and the stored role, and prove it refuses.

const getUser = vi.fn();
let storedRole: string | null = "player";

vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: () => true,
  SUPABASE_URL: "http://sb.test",
  SUPABASE_ANON_KEY: "anon",
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: async () => ({
    auth: { getUser },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: storedRole ? { role: storedRole } : null }) }),
      }),
    }),
  }),
}));

const listPlayers = vi.fn(async () => []);
const getPlayer = vi.fn();
const writePlayer = vi.fn();
const setRole = vi.fn();
vi.mock("@/lib/gods-army/server/store", () => ({
  admin: () => ({}),
  countEvents: async () => 0,
  getPlayer: (...a: unknown[]) => getPlayer(...a),
  listPlayers: () => listPlayers(),
  logAdminEvent: async () => undefined,
  setRole: (...a: unknown[]) => setRole(...a),
  writePlayer: (...a: unknown[]) => writePlayer(...a),
  SetupError: class extends Error {},
}));

const signedInAs = (email: string | null) =>
  getUser.mockResolvedValue({ data: { user: email ? { id: "u-" + email, email } : null }, error: null });

const post = (body: unknown) =>
  new Request("http://x/api/gods-army/admin", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  process.env.HUB_OWNER_EMAILS = "owner@example.com";
  storedRole = "player";
});
afterEach(() => {
  vi.clearAllMocks();
  delete process.env.HUB_OWNER_EMAILS;
  delete process.env.GODS_ARMY_OWNER_EMAILS;
});

describe("/api/gods-army/admin — owner-only at the API", () => {
  it("refuses a signed-out caller with 401", async () => {
    signedInAs(null);
    const { GET } = await import("./route");
    const res = await GET(new Request("http://x/api/gods-army/admin"));
    expect(res.status).toBe(401);
    expect(listPlayers).not.toHaveBeenCalled();
  });

  it("refuses a signed-in player with 403 — list, one record, reset and role", async () => {
    signedInAs("player@example.com");
    const { GET, POST } = await import("./route");
    expect((await GET(new Request("http://x/api/gods-army/admin"))).status).toBe(403);
    expect((await GET(new Request("http://x/api/gods-army/admin?id=u-1"))).status).toBe(403);
    expect((await POST(post({ action: "reset", userId: "u-1" }))).status).toBe(403);
    expect((await POST(post({ action: "role", userId: "u-player@example.com", role: "owner" }))).status).toBe(403);
    expect(listPlayers).not.toHaveBeenCalled();
    expect(getPlayer).not.toHaveBeenCalled();
    expect(writePlayer).not.toHaveBeenCalled();
    expect(setRole).not.toHaveBeenCalled();
  });

  it("lets the owner in by the server's owner emails", async () => {
    signedInAs("owner@example.com");
    const { GET } = await import("./route");
    const res = await GET(new Request("http://x/api/gods-army/admin"));
    expect(res.status).toBe(200);
    expect(listPlayers).toHaveBeenCalled();
  });

  it("lets in a player the owner promoted (stored role owner)", async () => {
    signedInAs("willie@example.com");
    storedRole = "owner";
    const { GET } = await import("./route");
    expect((await GET(new Request("http://x/api/gods-army/admin"))).status).toBe(200);
  });

  it("won't let an owner remove their own owner role", async () => {
    signedInAs("willie@example.com");
    storedRole = "owner";
    getPlayer.mockResolvedValue({ row: { email: "willie@example.com", matches: 0, faith: 0 }, profile: {} });
    const { POST } = await import("./route");
    const res = await POST(post({ action: "role", userId: "u-willie@example.com", role: "player" }));
    expect(res.status).toBe(400);
    expect(setRole).not.toHaveBeenCalled();
  });
});
