import { describe, expect, it } from "vitest";
import { collectWebsites } from "./collect";
import { aiToolSources, builtAppSources, dealScoutSources, prefill, profileAppSources, recordSources, supplierSources } from "./saved";
import type { ProfilesData } from "@/lib/profiles/types";
import type { BuilderProject } from "@/lib/app-builder/types";
import type { LifeRecord } from "@/lib/jarvis/record/types";

describe("the rest of Jarvis as website sources", () => {
  it("files an AI Rankings tool, described already so no AI call is needed", () => {
    const items = aiToolSources([{ id: "1", name: "Claude", url: "https://claude.ai", summary: "An assistant." }]);
    const rows = collectWebsites({ saved: items });
    expect(rows[0].title).toBe("Claude");
    expect(rows[0].saved).toBe(true);
    expect(prefill(items)[rows[0].key]).toMatchObject({ status: "ok", summary: "An assistant." });
  });

  it("reads profile pages but never a secret, never-for-AI or example one", () => {
    const item = (id: string, v: string, extra = {}) => ({ id, k: "Website", v, ...extra });
    const node = (id: string, items: unknown[], extra = {}) => ({ id, name: id, sections: [{ title: "Links", items }], ...extra });
    const data = {
      nodes: {
        a: node("Shop", [item("1", "myshop.com"), item("2", "https://secret.example.org", { secret: true }), item("3", "https://no-ai.example.org", { noAi: true }), item("4", "bob@gmail.com")]),
        b: node("Sample", [item("5", "https://sample.org")], { example: true }),
        c: node("Hidden", [item("6", "https://hidden.org")], { hidden: true }),
      },
    } as unknown as ProfilesData;
    expect(profileAppSources(data).map((s) => s.url)).toEqual(["myshop.com"]);
  });

  it("reads a built app's live site, code and redesign source, and skips client edits", () => {
    const p = (extra: object) => ({ id: "p", idea: "Booking app", updatedAt: "x", ...extra }) as unknown as BuilderProject;
    const out = builtAppSources([
      p({ handoff: { built: { url: "https://book.app", repo: "legacymiles/book" } }, redesign: { url: "https://old.com" } }),
      p({ edit: {}, handoff: { built: { url: "https://client.com" } } }),
    ]);
    expect(out.map((s) => s.url)).toEqual(["https://book.app", "https://github.com/legacymiles/book", "https://old.com"]);
  });

  it("finds a supplier however deep the plan nests it", () => {
    const out = supplierSources([{ title: "Frames", plan: { stages: [{ steps: [{ suppliers: [{ id: "s", name: "Acme", url: "https://acme.com" }] }] }] } }]);
    expect(out).toMatchObject([{ url: "https://acme.com", title: "Acme", label: "Frames" }]);
  });

  it("never reads a sensitive or unknown Life Record field", () => {
    const record = { version: 1, fields: { not_a_real_key: { value: "https://private.example.org" } }, groups: {} } as unknown as LifeRecord;
    expect(recordSources(record)).toEqual([]);
  });
});

describe("Deal Scout sources in the library", () => {
  it("takes only the sites the owner added, filed under Deal Scout", () => {
    const out = dealScoutSources({ added: [{ id: "o1", name: "Ohio land bank", url: "https://cuyahogalandbank.org", why: "Vacant homes for $100", app: "property" }, { id: "bad" }], changed: { x: {} }, removed: [] });
    expect(out).toEqual([{ id: "deal-source:o1", kind: "money", url: "https://cuyahogalandbank.org", title: "Ohio land bank", label: "Deal Scout › Sources › Property deals", note: "Vacant homes for $100" }]);
    expect(dealScoutSources(null)).toEqual([]);
    expect(dealScoutSources({ added: "nope" })).toEqual([]);
  });
});
