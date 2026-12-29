// ---------------------------------------------------------------------------
// Mockups from the chat, there and back.
//
// `show_mockups` opens the edit board over Jarvis in a frame. When the owner
// picks one, the frame tells the page, and the page hands the pick to the same
// chat they asked in, which starts the build. So the job never leaves the
// conversation: no queue to go and look at, no brief to copy.
//
// Pure, so both halves and the tests share one shape.
// ---------------------------------------------------------------------------

import { APP_MAP, resolveApp } from "./brain/map";

const TYPE = "jarvis:mockup-pick";

export interface MockupPick {
  type: typeof TYPE;
  /** The app's slug, or empty for an outside website. */
  app: string;
  name: string;
  label: string;
  /** editBrief(): what was asked, which mockup won, and its tweaks. */
  brief: string;
  /** A picture of the picked mockup, as a data URL. Empty when none could be taken. */
  image: string;
}

/** Where the board opens, from what the model passed. Throws in plain words. */
export function mockupBoard(args: Record<string, unknown>): { url: string; name: string } {
  const change = String(args.change ?? "").trim();
  if (change.length < 4) throw new Error("Say what should change, in the owner's words.");
  const said = String(args.app ?? "").trim();
  const link = String(args.url ?? "").trim();
  const app = said ? resolveApp(said, APP_MAP) : null;
  if (said && !app && !link) throw new Error(`No single app is called "${said}". Look at the app map and pass its slug.`);
  if (!app && !link) throw new Error("Which page? Pass the app, or the website's address.");
  if (link && !/^(https?:\/\/|\/(?!\/))/i.test(link)) throw new Error("Pass the page's full address, starting with https://, or an /apps/ path.");
  const page = link || (app ? app.route || `/apps/${app.slug}` : "");
  const name = app?.title ?? link.replace(/^https?:\/\//i, "").split("/")[0];
  const q = new URLSearchParams({ section: "redesign", v: "edit", url: page, edit: change, name, go: "1", ...(app ? { app: app.slug } : {}) });
  return { url: `/apps/app-builder?${q.toString()}`, name };
}

/** Is this page the board Jarvis opened over the chat? Then the chat owns the pick, and its look. */
export function overChat(): boolean {
  try {
    return window.parent !== window && window.parent.location.pathname.startsWith("/apps/jarvis");
  } catch {
    return false; // framed by another site: this is not our chat
  }
}

export function pickMessage(p: Omit<MockupPick, "type">): MockupPick {
  return { type: TYPE, ...p };
}

/** A message from the frame, or null. Only this site's own pages are listened to. */
export function readPick(e: { origin: string; data: unknown }, origin: string): MockupPick | null {
  if (e.origin !== origin || !e.data || typeof e.data !== "object") return null;
  const d = e.data as Record<string, unknown>;
  if (d.type !== TYPE || typeof d.brief !== "string" || !d.brief.trim()) return null;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return { type: TYPE, app: s(d.app), name: s(d.name), label: s(d.label), brief: d.brief, image: /^data:image\//.test(s(d.image)) ? s(d.image) : "" };
}

/** The same message as the conversation shows it: their pick, without the brief written for the builder. */
export function shownAsk(command: string): string {
  return /^Build the "[^\n]+" mockup I just picked for [^\n]+\.(?=\n)/.exec(command)?.[0] ?? command;
}

/** What the chat is told. It reads as the owner's yes, because it is one. */
export function pickAsk(p: MockupPick): string {
  return [
    `Build the "${p.label}" mockup I just picked for ${p.name}.`,
    p.app
      ? `Start it now with work_start, app "${p.app}". If this PC can't run it, use queue_build for the same app. Pass on the whole brief below.`
      : "Start it now. Pass on the whole brief below.",
    "I have been shown the three mockups and this is my pick, so do not show more. The builder records that as the delivered board for the mockup gate.",
    "",
    p.brief,
  ].join("\n");
}
