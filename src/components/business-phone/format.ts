import { pretty } from "@/lib/business-phone/phone";

export { pretty };
export const usd = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** $39, or $39.50 when there are cents to show. */
export const price = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
/** 1 min 48 s */
export const length = (secs: number) => { const s = Math.round(secs || 0); return s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}` : `${s} s`; };
export const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

const zone = (tz?: string) => (tz ? { timeZone: tz } : {});
export const clock = (iso: string, tz?: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", ...zone(tz) });
/** 2026-12-30, in the shop's own time zone. */
export const dayKey = (d: Date | string, tz?: string) => new Date(d).toLocaleDateString("en-CA", zone(tz));
export const date = (iso: string, tz?: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(new Date(iso).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }), ...zone(tz) });
export function day(iso: string, tz?: string): string {
  const k = dayKey(iso, tz);
  return k === dayKey(new Date(), tz) ? "Today" : k === dayKey(new Date(Date.now() - 864e5), tz) ? "Yesterday" : date(iso, tz);
}
/** The shortest useful time for a list: 6:42 PM, Yesterday, December 12. */
export const when = (iso: string, tz?: string) => (day(iso, tz) === "Today" ? clock(iso, tz) : day(iso, tz));
/** "17:00" to "5 PM" */
export const hour = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };
/** "2026-12-31", "08:00" to "Thursday, December 31 at 8 AM". Plain dates, no time zone involved. */
export const asked = (d?: string, t?: string) => [d && new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }), t && hour(t)].filter(Boolean).join(" at ");

/** Plain letters fit 160 to a text (153 when split). Anything else, such as an emoji, fits 70 (67). */
export function textParts(s: string): number {
  const plain = /^[\x20-\x7e\n£¥èéùìòÇØøÅåÄÖÑÜäöñüà]*$/.test(s), n = s.length;
  return n ? (plain ? (n <= 160 ? 1 : Math.ceil(n / 153)) : n <= 70 ? 1 : Math.ceil(n / 67)) : 0;
}
export const textCount = (s: string) => (s ? `${many(s.length, "character")}, ${textParts(s) === 1 ? "sends as 1 text" : `sends as ${textParts(s)} texts`}` : "Nothing written yet");
