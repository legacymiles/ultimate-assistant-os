import { describe, expect, it } from "vitest";
import {
  addField,
  addNode,
  clientBrief,
  filledCount,
  folderText,
  guessKind,
  recordMarks,
  removeNode,
  seedFolder,
  setField,
  valueOf,
  write,
} from "./folder";
import { CLIENT_PACKS } from "./packs";

describe("a client folder", () => {
  it("is seeded from what the website already knows, so the first open is never empty", () => {
    const f = seedFolder({ clientName: "Glow Spa", liveUrl: "https://www.glowspa.com", repo: "legacymiles/glow-spa" });
    expect(valueOf(f, "The client", "Business name")).toBe("Glow Spa");
    expect(valueOf(f, "Domain", "Domain")).toBe("glowspa.com");
    expect(valueOf(f, "Code", "Repository")).toBe("legacymiles/glow-spa");
    expect(valueOf(f, "Hosting", "Live address")).toBe("https://www.glowspa.com");
  });

  it("gives a packed folder its empty rows, because an empty row is the prompt that fills it", () => {
    const { folder, id } = addNode(seedFolder(), "Their accountant", null, "contact");
    const node = folder.nodes.find((n) => n.id === id)!;
    expect(node.fields.map((f) => f.label)).toContain("Email");
    expect(node.fields.every((f) => f.value === "")).toBe(true);
  });

  it("deletes a branch with its root rather than orphaning children", () => {
    let f = seedFolder();
    const parent = addNode(f, "Access they gave me", null, "access");
    f = parent.folder;
    const child = addNode(f, "Their Mailchimp", parent.id, "access");
    f = child.folder;
    f = removeNode(f, parent.id);
    expect(f.nodes.some((n) => n.id === parent.id)).toBe(false);
    expect(f.nodes.some((n) => n.id === child.id)).toBe(false);
  });

  it("writes by the names a person would say, creating the folder and the row when they are missing", () => {
    const seeded = seedFolder();
    const first = write(seeded, { folder: "Hosting", field: "Account id", value: "f494ff1c" });
    expect(valueOf(first.folder, "Hosting", "Account id")).toBe("f494ff1c");
    expect(first.said).toContain("Account id");

    // A folder that does not exist yet is made, with a pack guessed from its name.
    const second = write(first.folder, { folder: "Money", field: "What they pay", value: "$400" });
    expect(valueOf(second.folder, "Money", "What they pay")).toBe("$400");
    expect(second.folder.nodes.find((n) => n.name === "Money")?.pack).toBe("billing");
  });

  it("never echoes a secret back in what it says it saved", () => {
    const out = write(seedFolder(), { folder: "Hosting", field: "API token", value: "cf-super-secret", kind: "secret" });
    expect(out.said).not.toContain("cf-super-secret");
    expect(out.said).toContain("[held]");
  });

  it("counts only rows that actually have something in them", () => {
    const f = seedFolder({ clientName: "Glow Spa" });
    const before = filledCount(f);
    const client = f.nodes.find((n) => n.name === "The client")!;
    const field = client.fields.find((x) => x.label === "Phone")!;
    expect(filledCount(setField(f, client.id, field.id, "555-0100"))).toBe(before + 1);
  });

  it("reads a kind off the row's name, so the chat never has to pass one", () => {
    expect(guessKind("Email")).toBe("email");
    expect(guessKind("Registrar login")).toBe("secret");
    expect(guessKind("API token")).toBe("secret");
    expect(guessKind("Renews")).toBe("date");
    expect(guessKind("What they pay")).toBe("money");
    expect(guessKind("Live address")).toBe("url");
  });
});

describe("what leaves for a model", () => {
  it("strips every secret, however the row was typed", () => {
    let f = seedFolder({ clientName: "Glow Spa" });
    f = write(f, { folder: "Hosting", field: "API token", value: "cf-super-secret", kind: "secret" }).folder;
    // Typed into a plain text row but NAMED like a credential: still held.
    f = addField(f, f.nodes.find((n) => n.name === "Hosting")!.id, "Registrar password", "text", "hunter2");
    const text = folderText(f);
    expect(text).not.toContain("cf-super-secret");
    expect(text).not.toContain("hunter2");
    expect(text).toContain("held in vault");
  });

  it("briefs the client with where the site lives and who to call, and names secrets without showing them", () => {
    let f = seedFolder({ clientName: "Glow Spa", liveUrl: "https://glowspa.com", repo: "legacymiles/glow-spa" });
    f = { ...f, headline: "Pays on the 1st. Hates stock photography." };
    f = write(f, { folder: "The client", field: "Main contact", value: "Dana" }).folder;
    f = write(f, { folder: "The client", field: "Email", value: "dana@glowspa.com" }).folder;
    f = write(f, { folder: "Hosting", field: "Host", value: "Cloudflare Workers" }).folder;
    f = write(f, { folder: "Hosting", field: "API token", value: "cf-secret", kind: "secret" }).folder;
    f = write(f, { folder: "Money", field: "What they pay", value: "$400" }).folder;

    const brief = clientBrief(f, "Glow Spa site");
    expect(brief).toContain("Glow Spa");
    expect(brief).toContain("Pays on the 1st");
    expect(brief).toContain("https://glowspa.com");
    expect(brief).toContain("legacymiles/glow-spa");
    expect(brief).toContain("dana@glowspa.com");
    expect(brief).toContain("$400");
    expect(brief).toContain("held, never shown");
    expect(brief).not.toContain("cf-secret");
  });
});

describe("the packs", () => {
  it("have unique ids and an icon the component knows", () => {
    const ids = CLIENT_PACKS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of CLIENT_PACKS) expect(p.icon.length).toBeGreaterThan(0);
  });

  it("marks every credential row secret, so none of them can reach a model", () => {
    const credentials = CLIENT_PACKS.flatMap((p) => p.fields).filter((f) => /login|password|token/i.test(f.label));
    expect(credentials.length).toBeGreaterThan(0);
    for (const f of credentials) expect(f.kind).toBe("secret");
  });
});

describe("what a client card reads off the folder", () => {
  it("says what is written down, and nothing more", () => {
    const seeded = seedFolder({ clientName: "Glow Spa", liveUrl: "https://glowspa.com", repo: "legacymiles/glow-spa" });
    const marks = recordMarks(seeded);
    // The repo and the domain came with the website; nobody has connected a
    // Cloudflare account yet, so hosting is NOT on record.
    expect(marks.repo).toBe(true);
    expect(marks.domain).toBe(true);
    expect(marks.hosting).toBe(false);
    expect(marks.filled).toBeGreaterThan(0);
  });

  it("needs both halves of hosting before it says hosting is on record", () => {
    let f = seedFolder({ clientName: "Glow Spa" });
    f = write(f, { folder: "Hosting", field: "Account id", value: "abc123" }).folder;
    expect(recordMarks(f).hosting).toBe(false);
    f = write(f, { folder: "Hosting", field: "Project / Worker name", value: "glow-spa" }).folder;
    expect(recordMarks(f).hosting).toBe(true);
  });
});
