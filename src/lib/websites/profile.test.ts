// ---------------------------------------------------------------------------
// The profile stores as website sources.
//
// There are two of them and the owner means both by "my profiles" — the
// Four-Cs intake and Recall's per-person records, which is what the rail tab
// labelled Profiles actually shows. Reading only one is how the library came up
// short of what they could see on screen, so what is tested here is coverage:
// every place in a profile that can hold an address is read, and the places
// that hold a secret are not.
// ---------------------------------------------------------------------------

import { describe, expect, it } from "vitest";
import { recallProfileSources } from "./profile";
import { collectWebsites } from "./collect";
import type { Profile as RecallProfile } from "@/lib/recall/types";

function profile(partial: Partial<RecallProfile> = {}): RecallProfile {
  return {
    id: "p1",
    kind: "person",
    displayName: "Osh",
    folderId: null,
    fields: [],
    accounts: [],
    tags: [],
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
    ...partial,
  } as RecallProfile;
}

describe("recallProfileSources", () => {
  it("reads an account's address, which is a field whose whole job is to hold one", () => {
    const out = recallProfileSources([
      profile({
        accounts: [
          {
            id: "a1",
            label: "Domain registrar",
            kind: "subscription",
            provider: "Namecheap",
            url: "https://www.namecheap.com/myaccount/",
          },
        ],
      } as Partial<RecallProfile>),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].section).toBe("Profiles · Osh");
    expect(out[0].title).toBe("Domain registrar");
    expect(out[0].text).toContain("namecheap.com");
  });

  it("names the person, so a row can say which profile it came from", () => {
    const out = recallProfileSources([
      profile({ displayName: "Honey Suite Studios", kind: "business", notes: "site: https://honeysuite.example" }),
    ]);
    expect(out[0].section).toBe("Profiles · Honey Suite Studios");
  });

  it("never reads a sensitive field", () => {
    const out = recallProfileSources([
      profile({
        fields: [
          { id: "f1", label: "Website", value: "https://osh.example", type: "url" },
          { id: "f2", label: "Recovery codes", value: "https://secret.example", type: "secret" },
          { id: "f3", label: "SSN", value: "https://ssn.example", type: "ssn" },
          { id: "f4", label: "Backup", value: "https://flagged.example", type: "text", sensitive: true },
        ],
      } as Partial<RecallProfile>),
    ]);
    expect(out.map((p) => p.text)).toEqual(["https://osh.example"]);
  });

  it("never reads a password, even on an account it does read", () => {
    const out = recallProfileSources([
      profile({
        accounts: [
          {
            id: "a1",
            label: "Bank",
            kind: "account",
            url: "https://bank.example/login",
            login: "osh@example.com",
            password: "hunter2",
            accountNumber: "12345678",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      } as Partial<RecallProfile>),
    ]);
    const text = JSON.stringify(out);
    expect(text).toContain("bank.example");
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("12345678");
    expect(text).not.toContain("osh@example.com");
  });

  it("skips an empty field rather than making a row out of a placeholder", () => {
    const out = recallProfileSources([
      profile({ fields: [{ id: "f1", label: "Website", value: "   ", type: "url" }] } as Partial<RecallProfile>),
    ]);
    expect(out).toEqual([]);
  });

  it("lands in the library as a SAVED source, not a mention", () => {
    const found = collectWebsites({
      recall: { folders: [], items: [], profiles: [] },
      profile: recallProfileSources([
        profile({
          accounts: [
            { id: "a1", label: "Host", kind: "subscription", url: "https://vercel.com/dashboard" },
          ],
        } as Partial<RecallProfile>),
      ]),
    });
    expect(found).toHaveLength(1);
    expect(found[0].sources[0].kind).toBe("profile");
    expect(found[0].sources[0].label).toBe("Profiles · Osh");
  });
});
