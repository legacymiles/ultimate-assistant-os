import { describe, expect, it } from "vitest";
import type { SaleDate } from "./board";
import {
  addDays,
  agendaWeeks,
  checkDateForm,
  daysBetween,
  fmtDay,
  icsEscape,
  icsFileName,
  icsFold,
  icsFor,
  laneOf,
  orbitAngle,
  orbitIndex,
  toSaleDates,
  untilText,
  windowOf,
} from "./calendar";

const sale = (over: Partial<SaleDate> = {}): SaleDate => ({
  id: "date-1",
  date: "2027-01-04",
  kind: "sheriff-sale",
  title: "Sheriff sale, first offering",
  county: "Cuyahoga",
  state: "OH",
  url: "https://cuyahoga.sheriffsaleauction.ohio.gov",
  note: "Foreclosed homes",
  origin: "found",
  ...over,
});

describe("calendar lanes and days", () => {
  it("puts each sale kind on its lane", () => {
    expect(laneOf("sheriff-sale")).toBe("sheriff");
    expect(laneOf("foreclosure")).toBe("sheriff");
    expect(laneOf("tax-lien")).toBe("tax");
    expect(laneOf("tax-deed")).toBe("tax");
    expect(laneOf("land-bank")).toBe("land");
    expect(laneOf("whatever")).toBe("other");
  });

  it("counts whole days across a month and a year", () => {
    expect(daysBetween("2026-12-27", "2027-01-04")).toBe(8);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(untilText("2026-12-27", "2026-12-28")).toBe("tomorrow");
    expect(untilText("2026-12-27", "2026-12-27")).toBe("today");
    expect(untilText("2026-12-27", "2027-01-04")).toBe("in 8 days");
  });

  it("formats a day, with the year only when it differs", () => {
    expect(fmtDay("2027-01-04", 2027)).toBe("Mon 4 Jan");
    expect(fmtDay("2027-01-04", 2026)).toBe("Mon 4 Jan 2027");
  });

  it("places a day on the 35-day orbit or off it", () => {
    expect(orbitIndex("2026-12-27", "2026-12-27")).toBe(0);
    expect(orbitIndex("2026-12-27", "2027-01-30")).toBe(34);
    expect(orbitIndex("2026-12-27", "2027-01-31")).toBeNull();
    expect(orbitIndex("2026-12-27", "2026-12-26")).toBeNull();
    expect(windowOf("2026-12-27", "2027-02-10")).toBe(1);
    // slot 0 is a hair clockwise of twelve o'clock
    expect(orbitAngle(0)).toBeGreaterThan(-Math.PI / 2);
    expect(orbitAngle(0)).toBeLessThan(-Math.PI / 2 + 0.2);
  });

  it("groups the agenda by Monday weeks", () => {
    const weeks = agendaWeeks([{ date: "2026-12-27" }, { date: "2026-12-29" }, { date: "2027-01-04" }, { date: "2027-01-20" }], "2026-12-27");
    // 27 Dec 2026 is a Sunday: its week began Mon 21 Dec; Tue 29 Dec is the next week.
    expect(weeks.map((w) => w.label)).toEqual(["This week", "Next week", "Week of Mon 4 Jan 2027", "Week of Mon 18 Jan 2027"]);
    expect(weeks[1].items).toHaveLength(1);
  });
});

describe("found dates and the form", () => {
  it("keeps only real, upcoming days with a title and a web link", () => {
    const out = toSaleDates(
      [
        { date: "2027-01-04", kind: "sheriff-sale", title: " Sheriff sale ", url: "https://a.gov/x", note: "n" },
        { date: "2026-01-04", kind: "tax-deed", title: "Old", url: null, note: "" },
        { date: "2027-13-40", kind: "tax-deed", title: "Bad", url: null, note: "" },
        { date: "2027-02-01", kind: "", title: "No kind", url: "javascript:alert(1)", note: "" },
      ],
      "Cuyahoga",
      "OH",
      "2026-12-27",
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ title: "Sheriff sale", origin: "found", county: "Cuyahoga", state: "OH" });
    expect(out[1]).toMatchObject({ kind: "other", url: null });
  });

  it("checks the add form in plain words", () => {
    const blank = { date: "", kind: "other", title: "", url: "", note: "" };
    const e = checkDateForm(blank, [], "2026-12-27");
    expect(e.date).toBeTruthy();
    expect(e.title).toBeTruthy();
    expect(checkDateForm({ ...blank, date: "2026-12-01", title: "x" }, [], "2026-12-27").date).toMatch(/passed/);
    expect(checkDateForm({ ...blank, date: "2027-01-04", title: "x", url: "cuyahoga.gov" }, [], "2026-12-27").url).toMatch(/http/);
    expect(checkDateForm({ ...blank, date: "2027-01-04", title: "Sheriff sale, first offering" }, [sale()], "2026-12-27").title).toMatch(/already/);
    expect(checkDateForm({ ...blank, date: "2027-01-04", title: "Something new" }, [sale()], "2026-12-27")).toEqual({});
  });
});

describe(".ics", () => {
  it("escapes and folds text the way calendars expect", () => {
    expect(icsEscape("a, b; c\\d\ne")).toBe("a\\, b\\; c\\\\d\\ne");
    const folded = icsFold(`DESCRIPTION:${"x".repeat(200)}`);
    expect(folded.split("\r\n").every((l) => l.length <= 75)).toBe(true);
    expect(folded.split("\r\n")[1].startsWith(" ")).toBe(true);
  });

  it("writes one all-day event with a reminder and the source", () => {
    const ics = icsFor(sale(), { alarmDays: 2, now: new Date("2026-12-27T12:00:00Z") });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270104");
    expect(ics).toContain("DTEND;VALUE=DATE:20270105");
    expect(ics).toContain("SUMMARY:Sheriff sale\\, first offering");
    expect(ics).toContain("TRIGGER;RELATED=START:-P2D");
    expect(ics).toContain("DTSTAMP:20261227T120000Z");
    expect(ics.replace(/\r\n /g, "")).toContain("confirm the day");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(icsFor(sale(), { alarmDays: 0 })).toContain("TRIGGER;RELATED=START:PT9H");
    expect(icsFileName(sale())).toBe("2027-01-04-sheriff-sale-first-offering.ics");
  });
});
