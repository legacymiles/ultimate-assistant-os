// ---------------------------------------------------------------------------
// The `playbook` tool: Jarvis opens the same rulebooks Claude Code does.
//
// Everything it reads is in the hub's own GitHub repo — claude-home/ is the
// nightly copy of the owner's ~/.claude — so it works with the PC off and is
// always what `main` says. Reading is through the existing github tool; this
// file only knows which path a question means, and which part answers it.
// ---------------------------------------------------------------------------

import { APP_MAP, placeText, recordPath, resolveApp } from "./map";

export type ReadRepoFile = (path: string) => Promise<{ text: string; truncated: boolean }>;

/** A tool result competes with the conversation for room. */
const LIMIT = 14_000;

const RULEBOOKS = ["claude-home/CLAUDE.md", "AGENTS.md", "CLAUDE.md"];

interface Section {
  title: string;
  text: string;
}

export function sections(md: string): Section[] {
  const out: Section[] = [];
  let cur: Section = { title: "Top", text: "" };
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^#{1,3}\s+(.*)$/);
    if (h) {
      if (cur.text.trim()) out.push(cur);
      cur = { title: h[1].trim(), text: "" };
    }
    cur.text += `${line}\n`;
  }
  if (cur.text.trim()) out.push(cur);
  return out;
}

/** The sections that answer a question, best first. A word in the heading counts most. */
export function findSections(md: string, about: string, max = 3): Section[] {
  const words = [...new Set(about.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])];
  if (!words.length) return [];
  return sections(md)
    .map((s) => {
      const title = s.title.toLowerCase();
      const body = s.text.toLowerCase();
      return { s, n: words.reduce((n, w) => n + (title.includes(w) ? 5 : 0) + (body.includes(w) ? 1 : 0), 0) };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.s);
}

const cut = (s: string) => (s.length > LIMIT ? `${s.slice(0, LIMIT)}\n… (cut here; ask about a narrower part)` : s);

export async function runPlaybook(args: Record<string, unknown>, read: ReadRepoFile): Promise<Record<string, unknown>> {
  const open = String(args.open ?? "app");
  const name = String(args.name ?? "").trim();
  const about = String(args.about ?? "").trim();

  if (open === "app") {
    const app = resolveApp(name, APP_MAP);
    if (!app) {
      return { found: false, apps: APP_MAP.map((a) => `${a.title} = ${a.slug}`), note: `No single app matches "${name}". Pick the one they mean from this list; ask only if two really fit.` };
    }
    const path = recordPath(app.slug);
    const file = await read(path);
    const hits = about ? findSections(file.text, about) : [];
    return { found: true, app: app.title, slug: app.slug, where: placeText(app), record: cut(hits.length ? hits.map((h) => h.text).join("\n") : file.text), from: path };
  }

  if (open === "skill") {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) throw new Error("Which skill? Pass its name, like felix or website-edit-mockups.");
    const path = `claude-home/skills/${slug}/SKILL.md`;
    const file = await read(path);
    return { skill: slug, text: cut(file.text), from: path, note: "Follow this for the job in hand." };
  }

  if (open === "rules") {
    if (!about) throw new Error("What about? For example: mockups, errors, design, images, where things live.");
    // One unreadable book must not hide the other two, but it is said out loud.
    const missed: string[] = [];
    const found: { from: string; title: string; text: string }[] = [];
    for (const path of RULEBOOKS) {
      try {
        const file = await read(path);
        for (const s of findSections(file.text, about, 2)) found.push({ from: path, title: s.title, text: s.text.slice(0, 5_000) });
      } catch (e) {
        missed.push(`${path}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (!found.length && missed.length) throw new Error(`The rulebooks could not be read. ${missed[0]}`);
    return { about, rules: found, ...(missed.length ? { couldNotRead: missed } : {}) };
  }

  throw new Error("Open what? Use app, rules or skill.");
}
