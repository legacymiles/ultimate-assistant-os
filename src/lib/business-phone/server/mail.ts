// Email through Resend. With no key nothing is sent, and the callers say so.

import "server-only";
import { siteOrigin } from "./platform";

const key = () => process.env.RESEND_API_KEY?.trim() ?? "";
const from = () => process.env.BUSINESS_PHONE_EMAIL_FROM?.trim() ?? "";
export const mailReady = () => Boolean(key() && from());

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** False when email is not set up. Throws when it is and the send failed. */
export async function mail(to: string, subject: string, lines: string[], link?: { label: string; path: string }): Promise<boolean> {
  if (!mailReady() || !/^\S+@\S+\.\S+$/.test(to)) return false;
  const p = lines.map((l) => `<p style="margin:0 0 14px;font-size:17px;line-height:1.5">${esc(l)}</p>`).join("");
  const a = link && siteOrigin() ? `<p style="margin:22px 0 0"><a href="${esc(`${siteOrigin()}/apps/business-phone${link.path}`)}" style="display:inline-block;padding:14px 24px;border-radius:99px;background:#15180e;color:#fff;font-weight:600;text-decoration:none">${esc(link.label)}</a></p>` : "";
  const res = await fetch("https://api.resend.com/emails", { method: "POST", signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${key()}`, "content-type": "application/json" },
    body: JSON.stringify({ from: from(), to: [to], subject, text: lines.join("\n\n"), html: `<div style="max-width:560px;margin:auto;padding:32px 24px;font-family:system-ui,sans-serif;color:#15180e">${p}${a}</div>` }) });
  if (!res.ok) throw new Error(`Email was not sent (${res.status}).`);
  return true;
}
