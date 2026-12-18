import { describe, expect, it } from "vitest";

import { decodeEntities, hasFinished, readRrule, scoutSourceKind, tidyTitle, worthKeeping } from "./eventScout";

describe("scoutSourceKind", () => {
  // The spec's own words: community submitted, officially sourced, or AI
  // discovered — and never presenting the unverified as confirmed. That rule
  // is only as good as this function, because this is where a row gets the
  // label the badge reads.
  it("calls a venue's own published calendar official", () => {
    expect(scoutSourceKind("feed")).toBe("official");
    expect(scoutSourceKind("feed:https://library.example/events.ics")).toBe("official");
    expect(scoutSourceKind("feeds")).toBe("official");
    expect(scoutSourceKind("organizers")).toBe("official");
  });

  it("calls a ticket seller official — they take the money", () => {
    expect(scoutSourceKind("ticketmaster")).toBe("official");
  });

  it("calls OpenStreetMap what it is", () => {
    expect(scoutSourceKind("overpass")).toBe("osm");
  });

  it("calls a person's submission community", () => {
    expect(scoutSourceKind("community")).toBe("community");
  });

  it("falls back to ai for anything a model turned up", () => {
    expect(scoutSourceKind("aiSweep")).toBe("ai");
    expect(scoutSourceKind("")).toBe("ai");
    expect(scoutSourceKind("something-new")).toBe("ai");
  });
});

describe("readRrule", () => {
  // Why this matters more than it looks: a weekly story time rendered as its
  // next date reads as a one-off, so a parent who misses Saturday thinks it is
  // gone. The words are what the Happening now list shows.
  it("reads a weekly rule as the day it falls on", () => {
    expect(readRrule("FREQ=WEEKLY;BYDAY=SA")).toEqual({ recurrence: "weekly", note: "Saturdays" });
  });

  it("reads two days", () => {
    expect(readRrule("RRULE:FREQ=WEEKLY;BYDAY=TU,TH")?.note).toBe("Tuesdays and Thursdays");
  });

  it("reads a fortnightly rule as weeks, not days", () => {
    expect(readRrule("FREQ=WEEKLY;INTERVAL=2;BYDAY=WE")?.note).toBe("Every 2 weeks, Wednesdays");
  });

  it("reads the ordinal on a monthly rule", () => {
    expect(readRrule("FREQ=MONTHLY;BYDAY=1SA")).toEqual({
      recurrence: "monthly",
      note: "First Saturday of the month",
    });
    expect(readRrule("FREQ=MONTHLY;BYDAY=-1FR")?.note).toBe("Last Friday of the month");
  });

  it("reads a day-of-month rule", () => {
    expect(readRrule("FREQ=MONTHLY;BYMONTHDAY=15")?.note).toBe("Day 15 of each month");
  });

  it("carries an end date into the words", () => {
    expect(readRrule("FREQ=WEEKLY;BYDAY=SU;UNTIL=20270301T000000Z")?.note).toBe("Sundays until 2027-03-01");
  });

  it("treats a daily rule limited to weekdays as weekly", () => {
    const got = readRrule("FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR");
    expect(got?.recurrence).toBe("weekly");
    expect(got?.note).toContain("Mondays");
  });

  it("treats a true daily rule as ongoing", () => {
    expect(readRrule("FREQ=DAILY")).toEqual({ recurrence: "ongoing", note: "Every day" });
  });

  it("answers null for nothing and for a rule it cannot read", () => {
    expect(readRrule(undefined)).toBeNull();
    expect(readRrule("")).toBeNull();
    expect(readRrule("BYDAY=SA")).toBeNull();
    expect(readRrule("FREQ=HOURLY")).toBeNull();
  });
});

describe("hasFinished", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");

  it("never expires a recurring event on its start date", () => {
    expect(hasFinished({ recurrence: "weekly", startsAt: "2026-01-03T14:00:00.000Z" }, now)).toBe(false);
    expect(hasFinished({ recurrence: "ongoing", startsAt: "2020-01-01T00:00:00.000Z" }, now)).toBe(false);
  });

  it("expires a one-off whose end time has passed", () => {
    expect(hasFinished({ recurrence: "once", endsAt: "2026-12-17T22:00:00.000Z" }, now)).toBe(true);
  });

  it("gives a one-off with no end time the rest of its evening", () => {
    // 9am today: the event is on, somebody is still there at noon.
    expect(hasFinished({ recurrence: "once", startsAt: "2026-12-18T09:00:00.000Z" }, now)).toBe(false);
    // Yesterday morning: long over.
    expect(hasFinished({ recurrence: "once", startsAt: "2026-12-17T09:00:00.000Z" }, now)).toBe(true);
  });

  it("never expires an event with no date at all", () => {
    expect(hasFinished({ recurrence: "once" }, now)).toBe(false);
    expect(hasFinished({ recurrence: "once", startsAt: "not a date" }, now)).toBe(false);
  });
});

describe("worthKeeping", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");

  it("drops a placeholder title", () => {
    expect(worthKeeping({ title: "TBA", startsAt: "2026-12-20T00:00:00.000Z" }, now)).toBe(false);
    expect(worthKeeping({ title: "Event" }, now)).toBe(false);
    expect(worthKeeping({ title: "  " }, now)).toBe(false);
  });

  it("drops a date so far out it is a placeholder", () => {
    expect(worthKeeping({ title: "Spring fair", startsAt: "2029-05-01T00:00:00.000Z" }, now)).toBe(false);
  });

  it("keeps an event with no date — ongoing things have none", () => {
    expect(worthKeeping({ title: "Open studio, most weekdays" }, now)).toBe(true);
  });

  it("keeps a normal upcoming event", () => {
    expect(worthKeeping({ title: "Winter market", startsAt: "2026-12-20T15:00:00.000Z" }, now)).toBe(true);
  });
});

describe("tidyTitle", () => {
  it("calms a SHOUTING feed title", () => {
    expect(tidyTitle("WINTER MARKET AT THE COMMONS")).toBe("Winter Market At The Commons");
  });

  it("leaves a short acronym alone", () => {
    expect(tidyTitle("COSI after dark")).toBe("COSI after dark");
  });

  it("strips a date the feed baked into the title", () => {
    expect(tidyTitle("12/20 - Story time")).toBe("Story time");
  });

  it("squashes the whitespace feeds arrive with", () => {
    expect(tidyTitle("  Story   time \n at the library ")).toBe("Story time at the library");
  });
});

describe("worthKeeping — the press-release filter", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");

  // The first real sweep over Columbus brought back eighteen museum press
  // releases, because an RSS post has a title and a date exactly like a
  // listing does. "The date is still ahead" is what separates them.
  it("drops a one-off whose date has passed", () => {
    expect(worthKeeping({ title: "AMA Mourns the Passing of a Member", startsAt: "2026-11-10T00:00:00.000Z" }, now)).toBe(
      false,
    );
  });

  it("keeps a recurring thing however old its first date is", () => {
    expect(
      worthKeeping({ title: "Story time", startsAt: "2019-01-05T15:00:00.000Z", recurrence: "weekly" }, now),
    ).toBe(true);
  });

  it("keeps today's event that has already started", () => {
    expect(worthKeeping({ title: "Winter market", startsAt: "2026-12-18T09:00:00.000Z" }, now)).toBe(true);
  });
});

describe("decodeEntities", () => {
  it("turns numeric entities into the characters they stand for", () => {
    expect(decodeEntities("Motorcycle Ohio to Present &#8220;Saved by the Bell&#8221;")).toBe(
      "Motorcycle Ohio to Present \u201cSaved by the Bell\u201d",
    );
  });

  it("handles named and hex entities", () => {
    expect(decodeEntities("Tea &amp; cake &mdash; 2&#x2013;4pm")).toBe("Tea & cake — 2–4pm");
  });

  it("leaves an unknown entity alone rather than eating it", () => {
    expect(decodeEntities("A &notanentity; B")).toBe("A &notanentity; B");
  });

  it("drops a control character rather than writing one into a title", () => {
    expect(decodeEntities("A&#1;B")).toBe("AB");
  });
});
