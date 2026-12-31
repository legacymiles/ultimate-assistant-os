import { describe, expect, it, vi } from "vitest";

// Accounts connected, nobody signed in: every door of the library says 401.
vi.mock("@/lib/supabase/config", async (real) => ({ ...(await real<object>()), isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: null }, error: null }) } }) }));

const id = "00000001-0000-4000-8000-000000000001", variant = "thumb";
const doors: Record<string, () => Promise<object>> = {
  files: () => import("@/app/api/images-videos/files/route"),
  file: () => import("@/app/api/images-videos/files/[id]/route"),
  words: () => import("@/app/api/images-videos/files/[id]/words/route"),
  notes: () => import("@/app/api/images-videos/files/[id]/notes/route"),
  preview: () => import("@/app/api/images-videos/preview/[id]/[variant]/route"),
  piles: () => import("@/app/api/images-videos/piles/route"),
  pile: () => import("@/app/api/images-videos/piles/[id]/route"),
  keep: () => import("@/app/api/images-videos/piles/[id]/keep/route"),
  undo: () => import("@/app/api/images-videos/approvals/[id]/undo/route"),
  albums: () => import("@/app/api/images-videos/albums/route"),
  album: () => import("@/app/api/images-videos/albums/[id]/route"),
  find: () => import("@/app/api/images-videos/find/route"),
};

describe("nobody signed in", () => {
  it.each(Object.keys(doors))("%s is shut", async (name) => {
    for (const [method, run] of Object.entries(await doors[name]()) as [string, (r: Request, c: unknown) => Promise<Response>][]) {
      const res = await run(new Request("http://localhost/x", { method, ...(method === "GET" ? {} : { body: "{}" }) }), { params: Promise.resolve({ id, variant }) });
      expect([method, res.status, (await res.json()).code]).toEqual([method, 401, "sign_in"]);
    }
  });
});
