// ---------------------------------------------------------------------------
// queue_build: a change to an existing app, handed to Claude Code through
// In Queue. Pure, so it is tested; the posting is in NewJarvis.tsx.
// ---------------------------------------------------------------------------

import { MAX_PROMPT_CHARS } from "./promptLimit";
import { INBOX } from "./requests";
import { APP_MAP, placeText, resolveApp } from "./brain/map";

export interface AppRef {
  slug: string;
  title: string;
}

/** Which app the owner means — the one resolver every tool shares (brain/map.ts). */
export function findApp(said: string, apps: AppRef[]): AppRef | null {
  return resolveApp(said, apps);
}

/** Where it is filed and the text Claude Code reads. */
export function buildRequest(appSaid: string, request: string, apps: AppRef[]): { folder: string; text: string; app: AppRef | null } {
  const app = findApp(appSaid, apps);
  const body = request.replace(/\s+\n/g, "\n").trim();
  const text = app
    ? `${app.title} (/apps/${app.slug}): ${body}`
    : `${appSaid.trim() || "App"}: ${body}`;
  // The builder starts from the right folder and the app's record instead of
  // searching for them. In Queue shows the first lines, so the ask stays first.
  const place = app ? APP_MAP.find((a) => a.slug === app.slug) : undefined;
  const where = place ? `\n\nWhere it lives:\n${placeText(place)}` : "";
  return { folder: app ? `app:${app.slug}` : INBOX, text: text.slice(0, MAX_PROMPT_CHARS - where.length) + where, app };
}
