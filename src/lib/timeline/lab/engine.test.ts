import { describe, expect, it } from "vitest";
import {
  addFeatureByHand,
  applyTurn,
  audit,
  diffLines,
  editSection,
  labAtVersion,
  markPrompted,
  openingFor,
  parseTurn,
  plainReply,
  addReference,
  referenceImages,
  referenceRefusal,
  removeReference,
  startFromApp,
  repairJson,
  prototypeDoc,
  readyToHandOff,
  rejectFeature,
  renderMasterPrompt,
  SECTIONS,
  seedLab,
  setStatus,
  statusCounts,
  type Lab,
} from "./engine";
import { foldInRequest, handOffText, labMessages, labSystem } from "./labPrompt";
import { OPERATING_PROMPT } from "./operatingPrompt";

const NOW = "2026-12-14T12:00:00.000Z";
const LATER = "2026-12-14T13:00:00.000Z";

function lab(): Lab {
  return seedLab({
    projectId: "p1",
    name: "Client Review",
    oneLiner: "Send clients their site, collect edits, ship v2",
    overview: "One page for clients and the owner.",
    projectFeatures: [{ title: "Site picker", description: "Every client site in one dropdown." }],
    record: {
      whatItDoes: "Collects client edits.",
      features: ["Send & build — approves and queues in one press", "Mark ready"],
      mustKeep: ["Clients sign in with Google"],
      category: "AI",
      route: "/apps/client-review",
      routes: ["/api/client-review/admin"],
      tables: [],
    },
    now: NOW,
  });
}

/** A lab every block-level audit rule is happy with. */
function complete(): Lab {
  let l = lab();
  for (const s of SECTIONS) l = editSection(l, s.id, `${s.title}: ${"a full description of this part of the product. ".repeat(2)}`, NOW);
  return l;
}

describe("seeding a lab", () => {
  it("starts a catalog app from its record, so it never opens blank", () => {
    const l = lab();
    expect(l.opening).toBe("Create an app that send clients their site, collect edits, ship v2.");
    expect(l.features.map((f) => [f.name, f.status])).toEqual([
      ["Send & build", "implemented"],
      ["Mark ready", "implemented"],
      ["Site picker", "implemented"],
    ]);
    expect(l.sections.existing).toContain("Clients sign in with Google");
    expect(l.sections.architecture).toContain("/api/client-review/admin");
  });

  it("writes the opening the way the owner's rule 8 says it must start", () => {
    expect(openingFor("website", "Shows a bakery's menu")).toBe("Create a website that shows a bakery's menu.");
    expect(openingFor("game", "Create a game that races karts.")).toBe("Create a game that races karts.");
  });
});

describe("the Master Remake Prompt", () => {
  it("is rendered whole, with all twelve sections in order and the hand-off protocol", () => {
    const text = renderMasterPrompt(lab());
    const at = SECTIONS.map((s, i) => text.indexOf(`## ${i + 1}. ${s.title}`));
    expect(at.every((n) => n > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).toContain("Inspect the existing codebase before changing anything");
  });

  it("lists only features that are part of the product, and names what not to build", () => {
    let l = applyTurn(lab(), parseTurn(JSON.stringify({ reply: "ok", proposals: [{ name: "Voice notes" }] })), NOW).lab;
    l = setStatus(l, "Mark ready", "deferred", NOW);
    const text = renderMasterPrompt(l);
    expect(text).not.toContain("### Voice notes");
    expect(text).not.toContain("### Mark ready");
    expect(text).toContain("Deferred — do not build these now: Mark ready.");
  });
});

describe("reading a turn", () => {
  it("reads JSON even inside a code fence or after chatter", () => {
    const t = parseTurn('Sure!\n```json\n{"reply":"Hi","sections":{"design":"Dark glass.","nope":"x"},"statusChanges":[{"name":"A","status":"verified"},{"name":"B","status":"done"}]}\n```');
    expect(t.reply).toBe("Hi");
    expect(t.sections).toEqual({ design: "Dark glass." });
    expect(t.statusChanges).toEqual([{ name: "A", status: "verified" }]);
  });

  it("shows a model's words as the reply when it ignored the format, changing nothing", () => {
    const t = parseTurn("I think you should add a slider.");
    expect(t).toMatchObject({ reply: "I think you should add a slider.", proposals: [], featureEdits: [] });
  });

  it("ignores a prototype that is not HTML", () => {
    expect(parseTurn('{"reply":"x","prototype":"coming soon"}').prototype).toBeUndefined();
  });
});

describe("applying a turn", () => {
  it("adds suggestions as Proposed and does not count them as a new version", () => {
    const r = applyTurn(lab(), parseTurn(JSON.stringify({ reply: "ok", proposals: [{ name: "Before / after slider", why: "fewer re-edits" }] })), NOW);
    expect(r.proposed).toEqual(["Before / after slider"]);
    expect(r.lab.features.at(-1)).toMatchObject({ status: "proposed", why: "fewer re-edits" });
    expect(r.lab.versions).toHaveLength(0);
  });

  it("records a new version when the product changes", () => {
    const r = applyTurn(lab(), parseTurn(JSON.stringify({ reply: "ok", sections: { design: "Dark glass on #0a0b0f." }, summary: "Set the look" })), NOW);
    expect(r.lab.versions.at(-1)).toMatchObject({ n: 1, summary: "Set the look" });
    expect(r.lab.versions.at(-1)?.sections.design).toBe("Dark glass on #0a0b0f.");
  });

  it("never re-proposes something the owner rejected", () => {
    let l = applyTurn(lab(), parseTurn(JSON.stringify({ reply: "ok", proposals: [{ name: "Voice notes" }] })), NOW).lab;
    l = rejectFeature(l, "Voice notes", NOW);
    expect(l.rejected.map((r) => r.name)).toEqual(["Voice notes"]);
    const again = applyTurn(l, parseTurn(JSON.stringify({ reply: "ok", proposals: [{ name: "voice notes" }] })), LATER);
    expect(again.proposed).toEqual([]);
  });

  it("keeps the last prototypes for undo", () => {
    const html = (n: number) => `<!doctype html><html><body>v${n}</body></html>`;
    let l = lab();
    for (const n of [1, 2, 3]) l = applyTurn(l, parseTurn(JSON.stringify({ reply: "ok", prototype: html(n) })), NOW).lab;
    expect(l.prototype?.html).toBe(html(3));
    expect(l.prototypeHistory.map((p) => p.html)).toEqual([html(2), html(1)]);
  });
});

describe("approving by button", () => {
  it("makes it a requirement, records a version, and asks for it to be folded into the prose", () => {
    let l = applyTurn(lab(), parseTurn(JSON.stringify({ reply: "ok", proposals: [{ name: "Pinned comments" }] })), NOW).lab;
    l = setStatus(l, "Pinned comments", "approved", LATER);
    expect(l.unfolded).toEqual(["Pinned comments"]);
    expect(l.versions.at(-1)?.summary).toBe("Pinned comments: Proposed → Approved");
    expect(foldInRequest(l.unfolded)).toContain("Pinned comments");
    // The next turn that rewrites prose clears the reminder.
    const folded = applyTurn(l, parseTurn(JSON.stringify({ reply: "ok", sections: { ux: "Comments pin to the page." } })), LATER).lab;
    expect(folded.unfolded).toEqual([]);
  });

  it("counts every status", () => {
    expect(statusCounts(lab())).toMatchObject({ implemented: 3, proposed: 0, verified: 0 });
  });
});

describe("the audit before hand-off", () => {
  it("blocks a prompt with empty sections", () => {
    const items = audit(lab());
    expect(items.some((i) => i.level === "block" && i.at === "design")).toBe(true);
    expect(readyToHandOff(lab())).toBe(false);
  });

  it("passes a complete prompt, but still warns that implemented is not verified", () => {
    const l = complete();
    expect(readyToHandOff(l)).toBe(true);
    expect(audit(l).some((i) => i.text.includes("implemented but not verified"))).toBe(true);
  });

  it("catches a feature that vanished between versions without being removed", () => {
    const l = addFeatureByHand(complete(), "Receipts", NOW);
    const gone = { ...l, features: l.features.filter((f) => f.name !== "Receipts") };
    expect(audit(gone).some((i) => i.level === "block" && i.text.includes('"Receipts"'))).toBe(true);
  });
});

describe("versions", () => {
  it("can show any version and diff two of them line by line", () => {
    let l = editSection(lab(), "design", "Light paper look.", NOW);
    l = editSection(l, "design", "Dark glass look.", LATER);
    const v1 = labAtVersion(l, 1);
    expect(v1?.sections.design).toBe("Light paper look.");
    const d = diffLines(renderMasterPrompt(v1!), renderMasterPrompt(l));
    expect(d.filter((x) => x.kind === "del").map((x) => x.text)).toContain("Light paper look.");
    expect(d.filter((x) => x.kind === "add").map((x) => x.text)).toContain("Dark glass look.");
  });
});

describe("the prototype frame", () => {
  it("puts a no-network policy first in the head and drops a refresh", () => {
    const doc = prototypeDoc('<html><head><meta http-equiv="refresh" content="0;url=https://x"><title>t</title></head><body></body></html>');
    expect(doc.startsWith("<!doctype html>")).toBe(true);
    expect(doc).toMatch(/<head><meta http-equiv="Content-Security-Policy" content="default-src 'none';[^"]*connect-src 'none'/);
    expect(doc).not.toContain("refresh");
  });

  it("wraps a bare fragment in a full document", () => {
    expect(prototypeDoc("<div>hi</div>")).toMatch(/^<!doctype html><html><head><meta http-equiv="Content-Security-Policy"[\s\S]*<body><div>hi<\/div><\/body><\/html>$/);
  });
});

describe("what the model is told", () => {
  it("starts with the owner's operating instructions and carries the whole state", () => {
    const l = applyTurn(lab(), parseTurn(JSON.stringify({ reply: "ok", prototype: "<html><body>proto</body></html>" })), NOW).lab;
    const sys = labSystem(l);
    expect(sys.startsWith(OPERATING_PROMPT)).toBe(true);
    expect(sys).toContain("Answer with ONE JSON object");
    expect(sys).toContain("- Send & build [implemented]");
    expect(sys).toContain("<html><body>proto</body></html>");
  });

  it("the operating instructions are the owner's text in sentences, with every part kept", () => {
    for (const part of ["Part 1", "Part 2", "Part 3", "Part 4", "Part 5", "Part 6"]) expect(OPERATING_PROMPT).toContain(part);
    expect(OPERATING_PROMPT).not.toContain("ChatGPT");
    expect(OPERATING_PROMPT).toContain("Never confuse implemented with verified");
  });

  it("ends the conversation with the new message", () => {
    const msgs = labMessages(lab(), "Add a slider");
    expect(msgs.at(-1)?.role).toBe("user");
    expect(msgs.at(-1)?.content.startsWith("Add a slider\n\n")).toBe(true);
    expect(msgs.at(-1)?.content).toContain("ANSWER FORMAT");
  });
});

describe("handing off", () => {
  it("moves approved features to Prompted and sends the prototype along as the reference", () => {
    let l = addFeatureByHand(complete(), "Receipts", NOW);
    l = applyTurn(l, parseTurn(JSON.stringify({ reply: "ok", prototype: "<html><body>proto</body></html>" })), NOW).lab;
    const sent = markPrompted(l, LATER);
    expect(sent.features.find((f) => f.name === "Receipts")?.status).toBe("prompted");
    const text = handOffText(sent);
    expect(text.startsWith("# Client Review — Master Remake Prompt")).toBe(true);
    expect(text).toContain("```html\n<html><body>proto</body></html>\n```");
  });
});

describe("long answers with broken brackets", () => {
  it("keeps every section when the sections object closes too early", () => {
    const broken =
      '{"reply":"Done.","sections":{"overview":"An app for client edits.","ux":"Tap a spot to pin it."}}, "features":"# 3. Inventory text", "qa":"Test the pin on a phone."}, "proposals":[{"name":"Pinned requests","purpose":"Exact spot"}]}';
    const t = parseTurn(broken);
    expect(t.reply).toBe("Done.");
    expect(Object.keys(t.sections).sort()).toEqual(["features", "overview", "qa", "ux"]);
    expect(t.proposals.map((p) => p.name)).toEqual(["Pinned requests"]);
  });

  it("finishes an answer that was cut off mid-string", () => {
    const t = parseTurn('{"reply":"Here is the plan","sections":{"overview":"An app that');
    expect(t.reply).toBe("Here is the plan");
    expect(t.sections.overview).toBe("An app that");
  });

  it("leaves braces inside strings alone", () => {
    expect(repairJson('{"prototype":"<style>a{color:red}</style>"}, "reply":"x"}')).toBe('{"prototype":"<style>a{color:red}</style>", "reply":"x"}');
  });
});

describe("answers that copy an earlier mistake", () => {
  it("unwraps a whole answer nested inside reply", () => {
    const inner = JSON.stringify({ reply: "Folded it in.", sections: { qa: "Test the pin." }, statusChanges: [{ name: "Pins", status: "designed" }] });
    const t = parseTurn(JSON.stringify({ reply: inner }));
    expect(t.reply).toBe("Folded it in.");
    expect(t.sections.qa).toBe("Test the pin.");
    expect(t.statusChanges).toEqual([{ name: "Pins", status: "designed" }]);
  });

  it("shows only the reply words of JSON it cannot read", () => {
    expect(plainReply('{"reply":"Added \\"Pins\\" to the prompt.","sections":{"qa":"x"')).toBe('Added "Pins" to the prompt.');
    expect(plainReply("Just words.")).toBe("Just words.");
  });

  it("never sends raw JSON back as history", () => {
    const base = lab();
    const withJson = { ...base, messages: [{ id: "m1", role: "jarvis" as const, text: '{"reply":"Hello there","sections":{', at: "2026-12-14" }] };
    const sent = labMessages(withJson, "next");
    expect(sent[0].content).toBe("Hello there\n\n[Nothing was applied to the lab.]");
  });
});

describe("strings a model wrote by hand", () => {
  it("reads raw line breaks and invalid escapes inside strings", () => {
    const raw = '{"reply":"Line one\nline two","prototype":"<html><body><p class=\\\'x\\\'>Hi</p>\n\t</body></html>"}';
    const t = parseTurn(raw);
    expect(t.reply).toBe("Line one\nline two");
    expect(t.prototype).toBe("<html><body><p class='x'>Hi</p>\n\t</body></html>");
  });

  it("closes an answer cut off right after a backslash", () => {
    const t = parseTurn('{"reply":"Half a quote \\');
    expect(t.reply).toBe("Half a quote");
  });
});

const KART = {
  slug: "kart-showcase",
  title: "APEX/01 Kart Teardown",
  category: "Websites",
  route: "/apps/kart-showcase",
  whatItDoes: "A 3D kart you take apart by scrolling.",
  features: ["Exploded view — parts fly apart on scroll", "Part labels"],
  mustKeep: ["Scroll never janks on a phone"],
  routes: ["/api/kart"],
  tables: [],
};

describe("starting from an existing app", () => {
  const blank = () =>
    seedLab({ projectId: "n1", name: "Bike Teardown", oneLiner: "", overview: "", projectFeatures: [], now: NOW });

  it("brings the app's features in as Approved and fills only empty sections", () => {
    const start = { ...blank(), sections: { ...blank().sections, overview: "A bicycle you take apart, written by me and long enough to keep." } };
    const { lab: l, added } = startFromApp(start, KART, LATER);
    expect(added).toEqual(["Exploded view", "Part labels"]);
    expect(l.features.every((f) => f.status === "approved")).toBe(true);
    expect(l.sections.overview).toBe("A bicycle you take apart, written by me and long enough to keep.");
    expect(l.sections.existing).toContain("Scroll never janks on a phone");
    expect(l.sections.architecture).toContain("/api/kart");
    expect(l.kind).toBe("website");
    expect(l.opening.startsWith("Create a website that works like APEX/01 Kart Teardown")).toBe(true);
    expect(l.basedOn?.map((b) => b.slug)).toEqual(["kart-showcase"]);
    expect(l.versions.at(-1)?.summary).toContain("Started from APEX/01 Kart Teardown");
    expect(renderMasterPrompt(l)).toContain("Started from the existing app APEX/01 Kart Teardown (kart-showcase)");
  });

  it("never duplicates a feature or brings back a rejected one", () => {
    let l = addFeatureByHand(blank(), "Part labels", NOW);
    l = { ...l, rejected: [{ name: "Exploded view", at: NOW }] };
    expect(startFromApp(l, KART, LATER).added).toEqual([]);
  });

  it("counts the features as built when the lab is that app", () => {
    const { lab: l } = startFromApp(blank(), KART, LATER, true);
    expect(l.features.every((f) => f.status === "implemented")).toBe(true);
  });
});

describe("references", () => {
  const PIC = "data:image/jpeg;base64,AAAA";

  it("adds pictures, links and notes and numbers the pictures in the prompt", () => {
    let l = addReference(lab(), { kind: "image", name: "hero.png", image: PIC, take: "the glass header" }, NOW);
    l = addReference(l, { kind: "link", name: "linear.app", url: "https://linear.app", take: "the keyboard-first feel" }, NOW);
    l = addReference(l, { kind: "note", name: "Clients hate logging in twice", take: "" }, NOW);
    const text = renderMasterPrompt(l);
    expect(text).toContain('- Picture 1, "hero.png" — take from it: the glass header');
    expect(text).toContain("- Link https://linear.app — take from it: the keyboard-first feel");
    expect(text).toContain("- Note: Clients hate logging in twice");
    expect(referenceImages(l)).toEqual([PIC]);
    expect(labSystem(l)).toContain("attached to my latest message");
    expect(handOffText(l)).toContain("Picture 1 of the reference material is attached to this request.");
  });

  it("refuses what it can't use, in plain words", () => {
    const l = lab();
    expect(referenceRefusal(l, { kind: "link", name: "x", url: "linear.app", take: "" })).toMatch(/https:/);
    expect(referenceRefusal(l, { kind: "image", name: "a.pdf", image: "data:application/pdf;base64,AA", take: "" })).toMatch(/isn't a picture/);
    let full = l;
    for (let i = 0; i < 6; i++) full = addReference(full, { kind: "image", name: `p${i}`, image: PIC, take: "" }, NOW);
    expect(referenceRefusal(full, { kind: "image", name: "p7", image: PIC, take: "" })).toMatch(/Up to 6 pictures/);
  });

  it("removes a reference", () => {
    const l = addReference(lab(), { kind: "note", name: "n", take: "" }, NOW);
    expect(removeReference(l, l.references![0].id, LATER).references).toEqual([]);
  });
});

describe("starting from an app that adds nothing", () => {
  it("records the source but no empty version", () => {
    const full = { ...lab(), opening: "Create an app that reviews sites." };
    for (const id of Object.keys(full.sections)) (full.sections as Record<string, string>)[id] = "Already written, and long enough to be kept as it is.";
    const out = startFromApp(full, { ...KART, features: [] }, LATER);
    expect(out.added).toEqual([]);
    expect(out.lab.versions.length).toBe(full.versions.length);
    expect(out.lab.basedOn?.[0].slug).toBe("kart-showcase");
  });
});

