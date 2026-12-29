import { describe, expect, it } from "vitest";
import { AGENT_TOOLS } from "@/lib/new-jarvis/agentTools";
import { DEFAULT_PURPOSE, isOffLane, laneChips, purposeById, purposeNote, PURPOSES } from "./purposes";

// ---------------------------------------------------------------------------
// The one rule these tests exist to hold: a purpose narrows what the chat
// reaches for FIRST and nothing else. The moment a purpose can take a power
// away, "powerful enough to push to GitHub" stops being true on four of the
// five pages, and the owner finds out by being refused.
// ---------------------------------------------------------------------------

describe("purposes", () => {
  it("names every page the owner asked for", () => {
    expect(PURPOSES.map((p) => p.id).sort()).toEqual(["assets", "bills", "build-lab", "content", "forms", "library", "main",
      "motion", "music", "notes", "onboarding", "sourcing", "swap", "video", "website"]);
  });

  it("gives the casting lane the sheet's own jobs, and never takes a power away", () => {
    const swap = purposeById("swap");
    // Opening the sheet and drawing a face that is not a persona ARE the lane.
    for (const tool of ["video_swap", "draw_image"]) expect(isOffLane(swap, tool)).toBe(false);
    // Pushing to GitHub from the casting sheet is off-lane — never refused.
    expect(isOffLane(swap, "github")).toBe(true);
    expect(purposeNote(swap)).toContain("Never tell the owner something is not what this chat is for");
  });

  it("gives Forms the tools that fill one, and still holds everything else", () => {
    const forms = purposeById("forms");
    // Aiming the fill is the lane: which page, what is on it, what goes in it.
    for (const tool of ["form_fill", "browser_tabs", "page_fields", "profile_propose", "record_fill"]) {
      expect(isOffLane(forms, tool)).toBe(false);
    }
    // Building a website from the Forms chat is off-lane — never refused.
    expect(isOffLane(forms, "app_builder")).toBe(true);
    expect(purposeNote(forms)).toContain("Never tell the owner something is not what this chat is for");
  });

  it("sends a told detail to the card with a profile on it, not silently into the Record", () => {
    // The owner, 2026-12-24: "it should have a way of showing me which profile
    // the info is going to and if i accept or reject the info entry." record_set
    // writes with no card, no profile and no yes, so in this lane it is not a
    // first reach — profile_propose is the door.
    const forms = purposeById("forms");
    expect(forms.tools).toContain("profile_propose");
    expect(forms.tools).not.toContain("record_set");
    expect(purposeNote(forms)).toContain("profile_propose");
  });

  it("keeps the library lane and the website lane apart", () => {
    // One letter apart and easy to confuse, so the difference is asserted:
    // the library FINDS a saved site and goes to look at it; the website lane
    // BUILDS and ships one.
    const lib = purposeById("library");
    const site = purposeById("website");
    expect(lib.id).toBe("library");
    for (const tool of ["browser_open", "browser_read", "web_search"]) {
      expect(isOffLane(lib, tool)).toBe(false);
    }
    // Compiling is not what the library is for — off-lane, and still never refused.
    expect(isOffLane(lib, "shell_run")).toBe(true);
    expect(isOffLane(lib, "app_builder")).toBe(true);
    expect(isOffLane(site, "browser_open")).toBe(false);
    expect(purposeNote(lib, "Osh")).toContain("off-lane here, not forbidden");
  });

  it("falls back to the main chat for an unknown id instead of throwing", () => {
    expect(purposeById("nonsense").id).toBe(DEFAULT_PURPOSE);
    expect(purposeById(undefined).id).toBe("main");
    expect(purposeById(null).id).toBe("main");
    expect(purposeById("video").id).toBe("video");
  });

  it("treats nothing as off-lane in the main chat", () => {
    const main = purposeById("main");
    for (const tool of AGENT_TOOLS) expect(isOffLane(main, tool.name)).toBe(false);
  });

  it("marks GitHub off-lane in the video chat — and still never forbids it", () => {
    const video = purposeById("video");
    expect(isOffLane(video, "github")).toBe(true);
    // The note has to say BOTH halves, because a model told only the first
    // half refuses, and a model told only the second half ignores the lane.
    const note = purposeNote(video, "Osh");
    expect(note).toContain("specialise in");
    expect(note).toContain("pushing to GitHub");
    expect(note).toContain("off-lane here, not forbidden");
    expect(note).toContain("Never tell Osh something is not what this chat is for");
  });

  it("puts website work in lane for the website chat", () => {
    const site = purposeById("website");
    for (const tool of ["github", "vercel", "app_builder", "files_write", "shell_run"]) {
      expect(isOffLane(site, tool)).toBe(false);
    }
    // And video work is the off-lane direction there, symmetrically.
    expect(isOffLane(site, "video_plan")).toBe(true);
  });

  it("gives every lane the jobs that belong to no studio", () => {
    for (const p of PURPOSES.filter((x) => x.tools.length)) {
      for (const tool of ["web_search", "web_read", "propose_memory", "queue_build"]) {
        expect(isOffLane(p, tool)).toBe(false);
      }
    }
  });

  it("only lists tools that really exist", () => {
    const known = new Set(AGENT_TOOLS.map((t) => t.name));
    for (const p of PURPOSES) {
      for (const tool of p.tools) {
        expect(known.has(tool), `${p.id} lists ${tool}, which is not a tool`).toBe(true);
      }
    }
  });

  it("says nothing is off-limits in the main chat's note", () => {
    const note = purposeNote(purposeById("main"), "Osh");
    expect(note).toContain("nothing is off-lane");
    expect(note).not.toContain("off-lane here, not forbidden");
  });

  it("gives a pane something to show before anyone types", () => {
    for (const p of PURPOSES) {
      expect(p.placeholder.length).toBeGreaterThan(8);
      expect(laneChips(p).length).toBeGreaterThan(2);
      expect(laneChips(p).length).toBeLessThanOrEqual(5);
    }
  });
});

describe("the website lane can deliver a client's site", () => {
  const website = purposeById("website");

  it("holds the client folder, the delivery and Cloudflare in lane", () => {
    for (const tool of ["client_folder", "client_deliver", "cloudflare", "github"]) {
      expect(isOffLane(website, tool)).toBe(false);
    }
  });

  it("holds the tools that can READ a dashboard, because one delivery step is a screen", () => {
    for (const tool of ["browser_open", "browser_read", "browser_click", "page_fields", "system_screenshot"]) {
      expect(isOffLane(website, tool)).toBe(false);
    }
  });

  it("still never refuses an off-lane job — the note says both halves", () => {
    const note = purposeNote(website, "Osh");
    expect(note).toContain("off-lane here, not forbidden");
    expect(note).toContain("Never tell Osh something is not what this chat is for");
  });
});

describe("the dev company reaches the building lanes", () => {
  it("the website and Build Lab lanes tell the model a build runs as the eight-phase dev company", () => {
    for (const id of ["website", "build-lab"] as const) {
      const note = purposeNote(purposeById(id));
      expect(note).toMatch(/eight-phase dev company/);
      expect(note).toMatch(/evidence line/);
    }
  });
});
