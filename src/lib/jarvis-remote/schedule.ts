// When schedules fire. Pure: the clock is passed in.

import type { Home, Schedule } from "./types";

const RAD = Math.PI / 180;

/** Sunrise and sunset in UTC minutes for a date and place (NOAA's short form). Null near the poles. */
export function sunUtcMinutes(date: string, lat: number, lng: number): { sunrise: number; sunset: number } | null {
  const [y, m, d] = date.split("-").map(Number);
  const day = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86_400_000);
  const g = ((2 * Math.PI) / 365) * (day - 1);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cos = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) - Math.tan(lat * RAD) * Math.tan(decl);
  if (cos < -1 || cos > 1) return null;
  const ha = Math.acos(cos) / RAD;
  return { sunrise: 720 - 4 * (lng + ha) - eqtime, sunset: 720 - 4 * (lng - ha) - eqtime };
}

/** The home's local date, weekday, minute of day and UTC offset in minutes. */
export function homeClock(now: Date, tz: string): { date: string; day: number; minutes: number; offset: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  } catch {
    return homeClock(now, "UTC");
  }
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const [y, m, d, h, min] = [get("year"), get("month"), get("day"), get("hour"), get("minute")];
  const date = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const offset = Math.round((Date.UTC(y, m - 1, d, h, min) - now.getTime()) / 60_000);
  return { date, day: new Date(Date.UTC(y, m - 1, d)).getUTCDay(), minutes: h * 60 + min, offset };
}

/** Minute of the local day this schedule fires, or null if it can't be known. */
export function fireMinute(s: Schedule, clock: { date: string; offset: number }, location: Home["location"]): number | null {
  if (s.at === "sunset" || s.at === "sunrise") {
    if (!location) return null;
    const sun = sunUtcMinutes(clock.date, location.lat, location.lng);
    if (!sun) return null;
    const local = Math.round(sun[s.at] + clock.offset + (s.offset || 0));
    return ((local % 1440) + 1440) % 1440;
  }
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s.at);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** How late a schedule may still run (the laptop was briefly away). */
export const GRACE_MINUTES = 15;

export function dueSchedules(home: Pick<Home, "schedules" | "tz" | "location">, now: Date): { schedule: Schedule; date: string }[] {
  const clock = homeClock(now, home.tz);
  return home.schedules.flatMap((s) => {
    if (!s.enabled || s.lastRun === clock.date || !s.days.includes(clock.day)) return [];
    const at = fireMinute(s, clock, home.location);
    if (at === null) return [];
    const late = clock.minutes - at;
    return late >= 0 && late < GRACE_MINUTES ? [{ schedule: s, date: clock.date }] : [];
  });
}
