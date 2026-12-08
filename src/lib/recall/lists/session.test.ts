import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Who the board thinks is asking.
//
// The board is a PUBLIC route now — it has to be, or the family member holding
// the invite can never reach it — so this resolution is the only thing between
// a stranger and the admin's view. These tests exist for one line in
// particular: "no app password set" must no longer mean "you are the admin".
// ---------------------------------------------------------------------------

const jar = new Map<string, string>();
const gated = { value: false };
const hubOwner = { value: false };
const supabase = { configured: true };

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (jar.has(n) ? { value: jar.get(n) } : undefined) }),
}));
vi.mock("@/lib/hubOwner", () => ({ callerIsHubOwner: async () => hubOwner.value }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => supabase.configured }));
vi.mock("../gateStore", () => ({
  status: async () => ({ gated: gated.value, source: "store", persistent: true }),
  sessionToken: async () => "the-admin-token",
  tokenMatches: (a: string, b: string) => a === b,
}));
vi.mock("./store", () => ({
  adminCaller: async () => ({ member: { id: "admin", name: "Owner" }, isAdmin: true }),
  memberCaller: async (id: string) =>
    id === "kid" ? { member: { id: "kid", name: "Kid" }, isAdmin: false } : null,
  signingSecret: async () => "test-signing-secret",
  ListsError: class extends Error {},
}));

const session = async () => import("./session");

beforeEach(() => {
  jar.clear();
  gated.value = false;
  hubOwner.value = false;
  supabase.configured = true;
});
afterEach(() => vi.clearAllMocks());

describe("resolveCaller", () => {
  it("refuses a stranger on an ungated board — no cookies is not admin", async () => {
    const { resolveCaller } = await session();
    await expect(resolveCaller()).resolves.toBeNull();
  });

  it("still opens an install with no sign-in at all (no Supabase, no password)", async () => {
    supabase.configured = false;
    const { resolveCaller } = await session();
    await expect(resolveCaller()).resolves.toMatchObject({ isAdmin: true });
  });

  it("makes the signed-in owner the admin with no app password typed", async () => {
    hubOwner.value = true;
    const { resolveCaller } = await session();
    await expect(resolveCaller()).resolves.toMatchObject({ isAdmin: true });
  });

  it("refuses a stranger on a gated board, and accepts the app-password cookie", async () => {
    gated.value = true;
    const { resolveCaller } = await session();
    await expect(resolveCaller()).resolves.toBeNull();

    jar.set("recall_auth", "the-admin-token");
    await expect(resolveCaller()).resolves.toMatchObject({ isAdmin: true });
  });

  it("refuses a wrong app-password cookie", async () => {
    gated.value = true;
    jar.set("recall_auth", "not-the-admin-token");
    const { resolveCaller } = await session();
    await expect(resolveCaller()).resolves.toBeNull();
  });

  it("lets a member in, as a member — never as the admin", async () => {
    const { resolveCaller, mintMemberToken } = await session();
    jar.set("recall_member", await mintMemberToken("kid"));
    await expect(resolveCaller()).resolves.toMatchObject({
      isAdmin: false,
      member: { id: "kid" },
    });
  });

  it("keeps the member token winning even when the owner is signed in here", async () => {
    hubOwner.value = true;
    const { resolveCaller, mintMemberToken } = await session();
    jar.set("recall_member", await mintMemberToken("kid"));
    await expect(resolveCaller()).resolves.toMatchObject({ isAdmin: false });
  });

  it("resolves a removed member to nobody, which is how revoking works", async () => {
    const { resolveCaller, mintMemberToken } = await session();
    jar.set("recall_member", await mintMemberToken("deleted-person"));
    await expect(resolveCaller()).resolves.toBeNull();
  });

  it("refuses a forged member token", async () => {
    const { resolveCaller } = await session();
    jar.set("recall_member", `kid.${Date.now() + 60_000}.deadbeef`);
    await expect(resolveCaller()).resolves.toBeNull();
  });
});
