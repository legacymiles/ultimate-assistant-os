import { afterEach, describe, expect, it, vi } from "vitest";

// The module under test reads the session through the server Supabase client,
// which needs request cookies. Standing it in lets every branch be exercised —
// including the two that must fail CLOSED.
const getUser = vi.fn();
const getSupabaseServerClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: () => getSupabaseServerClient(),
}));

const signedInAs = (email: string | undefined) => {
  getUser.mockResolvedValue({ data: { user: email ? { email } : null } });
  getSupabaseServerClient.mockResolvedValue({ auth: { getUser } });
};

async function callerIsHubOwner() {
  const mod = await import("./hubOwner");
  return mod.callerIsHubOwner();
}

afterEach(() => {
  vi.clearAllMocks();
  delete process.env.HUB_OWNER_EMAILS;
});

describe("callerIsHubOwner", () => {
  it("is true for a signed-in owner — the password screen is skipped", async () => {
    process.env.HUB_OWNER_EMAILS = "owner@example.com";
    signedInAs("Owner@Example.com"); // case and spacing must not matter
    await expect(callerIsHubOwner()).resolves.toBe(true);
  });

  it("is false for a signed-in stranger", async () => {
    process.env.HUB_OWNER_EMAILS = "owner@example.com";
    signedInAs("someone@else.com");
    await expect(callerIsHubOwner()).resolves.toBe(false);
  });

  it("is false when nobody is signed in", async () => {
    process.env.HUB_OWNER_EMAILS = "owner@example.com";
    signedInAs(undefined);
    await expect(callerIsHubOwner()).resolves.toBe(false);
  });

  it("fails closed with HUB_OWNER_EMAILS unset", async () => {
    signedInAs("owner@example.com");
    await expect(callerIsHubOwner()).resolves.toBe(false);
  });

  it("fails closed when Supabase is not configured at all", async () => {
    process.env.HUB_OWNER_EMAILS = "owner@example.com";
    getSupabaseServerClient.mockResolvedValue(null);
    await expect(callerIsHubOwner()).resolves.toBe(false);
  });

  it("fails closed when Supabase throws", async () => {
    process.env.HUB_OWNER_EMAILS = "owner@example.com";
    getUser.mockRejectedValue(new Error("auth is down"));
    getSupabaseServerClient.mockResolvedValue({ auth: { getUser } });
    await expect(callerIsHubOwner()).resolves.toBe(false);
  });
});
