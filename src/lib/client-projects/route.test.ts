import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The whole routing path, against the file backend in a directory of its own.
//
// Everything below the route is exercised for real: the recogniser, the Client
// Review store, the client folder, the reference bucket. That is deliberate —
// the thing worth proving here is not that a regex matches, it is that saying
// "this one's for a client" ends with a client who has a website, a brief and
// the pictures that came with it, and that saying nothing of the kind ends
// with none of that.

type Store = typeof import("./server/store");

let store: Store;
let home: string;

beforeAll(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), "client-projects-"));
  // No service-role key: documents and reference bytes go to `<cwd>/.data`,
  // so this test never touches the owner's real store. Read at module load,
  // hence set before the dynamic import below.
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "";
  vi.spyOn(process, "cwd").mockReturnValue(home);
  store = await import("./server/store");
});

afterAll(async () => {
  vi.restoreAllMocks();
  await fs.rm(home, { recursive: true, force: true }).catch(() => {});
});

describe("a build that is the owner's own", () => {
  it("is not filed under anyone, and says so", async () => {
    const out = await store.routeClientProject({
      text: "Build me a dashboard for my trading bots",
      prompt: "Build me a dashboard for my trading bots",
      source: "jarvis",
    });
    expect(out.routed).toBe(false);
    expect(out.created).toBe(false);
    expect(out.project).toBeNull();
    expect(out.said).toMatch(/one of your own/i);
    expect((await store.clientNames()).length).toBe(0);
  });
});

describe("a build for a client nobody named", () => {
  it("files nothing and asks whose it is", async () => {
    const out = await store.routeClientProject({
      text: "I'm building a website for a client.",
      prompt: "I'm building a website for a client.",
      source: "claude-code",
    });
    expect(out.needsClient).toBe(true);
    expect(out.created).toBe(false);
    expect(out.project).toBeNull();
    expect((await store.clientNames()).length).toBe(0);
  });
});

describe("a build for a named client", () => {
  let id = "";

  it("creates the client, their website and the brief — owner-only", async () => {
    const out = await store.routeClientProject({
      text: "I'm building a booking website for my client Rosa's Bakery",
      prompt: "I'm building a booking website for my client Rosa's Bakery — warm, simple, takes table bookings.",
      overview: "Table bookings and the daily menu for a neighbourhood bakery.",
      repo: "legacymiles/rosa-bakery",
      source: "jarvis",
    });
    expect(out.routed).toBe(true);
    expect(out.created).toBe(true);
    expect(out.project?.clientName).toBe("Rosa's Bakery");
    id = out.project!.id;

    // The original brief, and what it is for.
    expect(out.project?.projectBrief?.prompt).toContain("warm, simple");
    expect(out.project?.projectBrief?.overview).toContain("Table bookings");
    expect(out.project?.projectBrief?.where.repo).toBe("legacymiles/rosa-bakery");
    expect(out.project?.projectBrief?.source).toBe("jarvis");
    expect(out.project?.projectBrief?.signal).toBeTruthy();

    // Nothing reaches the client until the owner presses Send.
    expect(out.project?.sentAt).toBeUndefined();

    // And the same facts in the folder the owner actually reads.
    const { valueOf } = await import("@/lib/client-folder/folder");
    expect(valueOf(out.project!.folder!, "The client", "Business name")).toBe("Rosa's Bakery");
    expect(valueOf(out.project!.folder!, "Code", "Repository")).toBe("legacymiles/rosa-bakery");
  });

  it("shows up under that client, and the owner's own website stays out", async () => {
    // One of the owner's own, written the way App Builder writes it: a review
    // project with no client on it. It must be counted apart, never listed as
    // somebody's.
    const { builderProject } = await import("@/lib/client-review/logic");
    const { writeProject, updateIndex } = await import("@/lib/client-review/store");
    const { upsertIndex } = await import("@/lib/client-review/logic");
    const { project: ownProject } = builderProject({ name: "My trading dashboard", clientName: "" });
    await writeProject(ownProject);
    await updateIndex((i) => upsertIndex(i, ownProject));

    const { clients, mine } = await store.listClients();
    expect(clients.map((c) => c.client)).toEqual(["Rosa's Bakery"]);
    expect(clients[0].websites[0].id).toBe(id);
    expect(mine).toBe(1);
    expect(clients.flatMap((c) => c.websites.map((w) => w.id))).not.toContain(ownProject.id);
  });

  it("matches the client they already have, however it is spelled", async () => {
    const out = await store.routeClientProject({
      forClient: true,
      client: "rosas bakery",
      name: "Rosa's Bakery — gift cards",
      prompt: "A second little site for gift cards",
      source: "claude-code",
    });
    expect(out.created).toBe(true);
    expect(out.project?.clientName).toBe("Rosa's Bakery"); // the existing spelling
    expect((await store.clientNames())).toEqual(["Rosa's Bakery"]);
    const { clients } = await store.listClients();
    expect(clients).toHaveLength(1);
    expect(clients[0].websites).toHaveLength(2);
  });

  it("is the same project to Claude Code, found by the repository it is working in", async () => {
    const found = await store.findProject({ repo: "https://github.com/legacymiles/rosa-bakery.git" });
    expect(found?.id).toBe(id);
    const idea = store.ideaOf(found!);
    expect(idea).toContain("Built for Rosa's Bakery");
    expect(idea).toContain("warm, simple");
  });

  it("keeps the original brief when a later prompt arrives", async () => {
    const out = await store.routeClientProject({
      project: id,
      prompt: "Actually make the hero dark",
      previewUrl: "https://rosa-preview.example.com",
      source: "claude-code",
    });
    expect(out.project?.projectBrief?.prompt).toContain("warm, simple");
    expect(out.project?.projectBrief?.prompt).toContain("Actually make the hero dark");
    expect(out.project?.projectBrief?.where.repo).toBe("legacymiles/rosa-bakery");
    expect(out.project?.projectBrief?.where.previewUrl).toBe("https://rosa-preview.example.com");
  });

  it("keeps the reference pictures, and gives them back", async () => {
    const png = Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001",
      "hex",
    );
    const out = await store.putReference({
      projectId: id,
      bytes: png,
      mime: "image/png",
      name: "hero-mood.png",
      note: "this feeling for the hero",
      source: "claude-code",
    });
    expect(out.reference.kind).toBe("image");
    expect(out.reference.name).toBe("hero-mood.png");
    expect(out.project.references).toHaveLength(1);

    const back = await store.readReference(id, out.reference.id);
    expect(back?.bytes.equals(png)).toBe(true);

    // And the owner sees the count where they look for it.
    const { clients } = await store.listClients();
    const site = clients[0].websites.find((w) => w.id === id);
    expect(site?.references).toBe(1);

    // It is also named in what a model is told about the project.
    expect(store.ideaOf((await store.findProject({ project: id }))!)).toContain("hero-mood.png — this feeling for the hero");

    const after = await store.dropReference(id, out.reference.id);
    expect(after.references).toHaveLength(0);
    expect(await store.readReference(id, out.reference.id)).toBeNull();
  });

  it("refuses a file that is not a picture or a clip", async () => {
    await expect(
      store.putReference({ projectId: id, bytes: Buffer.from("not media"), mime: "application/pdf", source: "owner" }),
    ).rejects.toThrow(/pictures and videos/i);
  });
});
