import { describe, expect, it } from "vitest";
import { clientSiteSourcesFrom } from "./clientSites";
import type { ClientProject, ReviewIndex } from "@/lib/client-review/types";

const row = (extra: object = {}) =>
  ({ id: "p1", token: "t", name: "Rosa's Bakery", clientName: "Rosa", updatedAt: "2026-12-16", ...extra }) as ReviewIndex["projects"][number];
const project = (extra: object) => ({ id: "p1", ...extra }) as unknown as ClientProject;

describe("clientSiteSourcesFrom", () => {
  it("reads live, preview and code from the project brief", () => {
    const out = clientSiteSourcesFrom(
      row(),
      project({
        projectBrief: { where: { liveUrl: "https://rosas.com", previewUrl: "https://p.rosas.com", repo: "legacymiles/rosas" } },
      }),
    );
    expect(out.map((s) => [s.which, s.url])).toEqual([
      ["Live", "https://rosas.com"],
      ["Preview", "https://p.rosas.com"],
      ["Code", "https://github.com/legacymiles/rosas"],
    ]);
  });

  it("still finds the repo on a project with no brief", () => {
    const out = clientSiteSourcesFrom(row(), project({ repo: "legacymiles/rosas" }));
    expect(out.map((s) => s.url)).toEqual(["https://github.com/legacymiles/rosas"]);
  });

  it("skips the owner's hub apps, archived projects and missing documents", () => {
    const p = project({ repo: "legacymiles/ultimate-assistant-os" });
    expect(clientSiteSourcesFrom(row({ appSlug: "cook-connect" }), p)).toEqual([]);
    expect(clientSiteSourcesFrom(row({ archived: true }), p)).toEqual([]);
    expect(clientSiteSourcesFrom(row(), null)).toEqual([]);
  });
});
