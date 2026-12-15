// ---------------------------------------------------------------------------
// God's Army — account emails: welcome, and "your crew invited you".
//
// Sent through Resend, the hub's mail service (same as DTF Studio's order
// mail). With no RESEND_API_KEY nothing is sent: the mail is logged to the
// server console as "[would send]" and the caller is told it did not go out,
// so nothing ever pretends a message was delivered.
// ---------------------------------------------------------------------------

import "server-only";

/** Where this hub lives, as a link a stranger can open. */
export const DEFAULT_SITE = "https://bighomieai.com";

type SiteEnv = { NEXT_PUBLIC_SITE_URL?: string; GODS_ARMY_SITE_URL?: string; OPENROUTER_SITE_URL?: string };

/** Named one by one, so `npm run apps:records` can see which keys this app reads. */
const readSiteEnv = (): SiteEnv => ({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  GODS_ARMY_SITE_URL: process.env.GODS_ARMY_SITE_URL,
  OPENROUTER_SITE_URL: process.env.OPENROUTER_SITE_URL,
});

/**
 * A player's inbox is not this machine. `OPENROUTER_SITE_URL` is set to
 * `http://localhost:3000` on the laptop (it is a referrer header, not a public
 * address), and taking it would mail every new player a dead link to their own
 * computer — so anything that only resolves here is skipped, not used.
 */
export function publicSiteUrl(env: SiteEnv = readSiteEnv()): string {
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0|[^/]*\.local)(:\d+)?/i;
  for (const raw of [env.NEXT_PUBLIC_SITE_URL, env.GODS_ARMY_SITE_URL, env.OPENROUTER_SITE_URL]) {
    const v = raw?.trim();
    if (!v || !/^https?:\/\//i.test(v) || local.test(v)) continue;
    return v.replace(/\/$/, "");
  }
  return DEFAULT_SITE;
}

const SITE = () => publicSiteUrl();
const FROM = () =>
  process.env.GODS_ARMY_EMAIL_FROM?.trim() || process.env.EMAIL_FROM?.trim() || "God's Army <play@bighomieai.com>";

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Dark, gold-on-black, one button — the game's own look in a mail client. */
export function shell(heading: string, body: string, cta: { label: string; href: string }, why: string): string {
  return `<!doctype html><html><body style="margin:0;background:#05060a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f4ecd8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:540px;background:#0d0f16;border:1px solid #2a2d38;border-radius:18px">
<tr><td style="padding:26px 28px 4px;font-size:14px;letter-spacing:.2em;text-transform:uppercase;color:#ffd25e">God's Army · Son of the Highest</td></tr>
<tr><td style="padding:6px 28px 24px"><h1 style="margin:6px 0 14px;font-size:26px;color:#fff">${esc(heading)}</h1>${body}
<p style="margin:24px 0 0"><a href="${esc(cta.href)}" style="display:inline-block;background:#ffd25e;color:#1a1200;text-decoration:none;padding:14px 24px;border-radius:12px;font-weight:700;font-size:16px">${esc(cta.label)}</a></p>
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #2a2d38;font-size:13px;color:#9aa3bb;line-height:1.6">${esc(why)} God's Army is free — there is nothing to buy.</td></tr>
</table></td></tr></table></body></html>`;
}

async function send(to: string, subject: string, html: string): Promise<{ sent: boolean }> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    console.info(`[gods-army][would send] ${subject} -> ${to}`);
    return { sent: false };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM(), to: [to], subject, html }),
    });
    if (!res.ok) console.error("[gods-army] email failed", res.status, await res.text().catch(() => ""));
    return { sent: res.ok };
  } catch (e) {
    console.error("[gods-army] email failed", e);
    return { sent: false };
  }
}

export function sendWelcome(to: string, handle: string) {
  const p = (s: string) => `<p style="margin:0 0 12px;color:#c9cfdd;line-height:1.6;font-size:16px">${s}</p>`;
  const body =
    p(`Welcome to the army, <b style="color:#fff">${esc(handle)}</b>. Your Faith, fighters, weapons, skins, squads and record are now kept on your account, so they follow you to any phone or computer you sign in on.`) +
    p("Your team sees angels. The other team sees demons. Thirteen soldiers, seven maps, eight modes and bots that fight back.");
  return send(to, "Welcome to God's Army", shell("You're enlisted.", body, { label: "Play now", href: `${SITE()}/apps/gods-army` }, "You're getting this because you signed in to God's Army."));
}

export function sendCrewInvite(to: string, from: { handle: string; crew: string | null }, room: string | null) {
  const href = room ? `${SITE()}/apps/gods-army?room=${encodeURIComponent(room)}` : `${SITE()}/apps/gods-army`;
  const who = `<b style="color:#fff">${esc(from.handle)}</b>${from.crew ? ` of <b style="color:#ffd25e">${esc(from.crew)}</b>` : ""}`;
  const body = `<p style="margin:0 0 12px;color:#c9cfdd;line-height:1.6;font-size:16px">${who} wants you in the fight${room ? ` — their room code is <b style="color:#fff;font-family:ui-monospace,monospace">${esc(room)}</b>` : ""}. No download and no sign-up needed to play; sign in if you want your progress kept.</p>`;
  return send(
    to,
    `${from.handle} invited you to God's Army`,
    shell("Your crew invited you.", body, { label: room ? "Join the room" : "Open God's Army", href }, `${from.handle} entered your address in God's Army. If you don't know them, ignore this — nothing else will be sent.`),
  );
}
