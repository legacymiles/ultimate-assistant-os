/** 4.2 MB, 1.8 GB, 2 TB. Decimal, the way Google Drive counts. */
export function size(bytes: number | null): string {
  if (bytes === null) return "unlimited";
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let n = Math.max(0, bytes), i = 0;
  while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
  return `${i > 0 && n < 10 ? n.toFixed(1).replace(/\.0$/, "") : Math.round(n)} ${units[i]}`;
}
/** 0:42, 12:05, 1:02:09. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
}
/** "just now", "3 hours ago", "last night", then a date. */
export function ago(iso: string | null, now = new Date()): string {
  if (!iso) return "not yet";
  const d = new Date(iso), min = (now.getTime() - d.getTime()) / 60000;
  if (min < 2) return "just now";
  if (min < 60) return `${Math.floor(min)} minutes ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} hour${min < 120 ? "" : "s"} ago`;
  if (min < 48 * 60) return "yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
/** The little lean every print has. Same position, same lean. */
export const tilt = (i: number) => [-2, 3, -3, 1.5, -1.5, 2.5][i % 6];
