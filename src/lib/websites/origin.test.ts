import { describe, expect, it } from "vitest";
import { originHref, originLabel } from "./origin";
import { SOURCE_WHERE } from "./types";
import type { SiteSourceKind } from "./types";

describe("originHref", () => {
  it("sends the owner back to the record a site came from", () => {
    expect(originHref("bill")).toBe("/apps/jarvis#calendar");
    expect(originHref("client-site")).toBe("/apps/client-review");
    expect(originHref("persona")).toBe("/apps/personas-studio");
  });

  it("gives no link where there is no stable route, rather than a guess", () => {
    for (const kind of ["folder-note", "list", "memory", "profile", "inbox"] as SiteSourceKind[]) {
      expect(originHref(kind)).toBeNull();
      expect(originLabel(kind)).toBeNull();
    }
  });

  it("names every kind it links, so a link is never unlabelled", () => {
    for (const kind of Object.keys(SOURCE_WHERE) as SiteSourceKind[]) {
      if (originHref(kind)) expect(originLabel(kind)).toBeTruthy();
    }
  });
});
