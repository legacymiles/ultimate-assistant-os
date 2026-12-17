import { describe, expect, it } from "vitest";
import { findDumbThing } from "./addons";
import { demoDevices } from "./demo";
import { addSample, kwhByDevice } from "./energy";
import { applyCommand, canControl, cleanCommand, mergeDevices, presetScenes } from "./engine";
import { parseCommand } from "./parse";
import { dueSchedules, homeClock, sunUtcMinutes } from "./schedule";
import type { Device, Member, Schedule } from "./types";

const devices = demoDevices();
const by = (id: string) => devices.find((d) => d.id === `demo-${id}`)!;

describe("commands", () => {
  it("clamps values and refuses what a device can't do", () => {
    expect(cleanCommand(by("lamp"), { action: "brightness", value: 400 }).value).toBe(100);
    expect(cleanCommand(by("thermostat"), { action: "temp", value: 20 }).value).toBe(50);
    expect(() => cleanCommand(by("fan"), { action: "color", value: "#ff0000" })).toThrow("can't do that");
    expect(() => cleanCommand(by("lamp"), { action: "color", value: "red; rm" })).toThrow();
    expect(() => cleanCommand(by("lamp"), { action: "toString" as never })).toThrow();
  });
  it("turns a dimmed light on", () => {
    expect(applyCommand({ on: false }, { action: "brightness", value: 30 })).toMatchObject({ on: true, brightness: 30 });
  });
});

describe("parse", () => {
  const steps = (t: string) => {
    const r = parseCommand(t, devices, []);
    if ("error" in r) throw new Error(r.error);
    return r.steps;
  };
  it("finds a room's lights", () => {
    expect(steps("turn off the living room lights")).toEqual([{ deviceId: "demo-lamp", cmd: { action: "power", value: false } }]);
  });
  it("sets a named device to a percent", () => {
    expect(steps("set the bedside light to 30%")[0]).toEqual({ deviceId: "demo-bed-light", cmd: { action: "brightness", value: 30 } });
  });
  it("sets temperature and colour", () => {
    expect(steps("set the thermostat to 70 degrees")[0].cmd).toEqual({ action: "temp", value: 70 });
    expect(steps("make the floor lamp blue")[0].cmd.action).toBe("color");
  });
  it("runs a scene by name", () => {
    expect(steps("movie night").length).toBeGreaterThan(1);
  });
  it("asks which device instead of guessing", () => {
    expect(parseCommand("turn it off", devices, [])).toHaveProperty("error");
  });
});

describe("household", () => {
  const member: Member = { uid: "m", email: "m@x.test", name: "M", role: "member", all: false, allow: ["room:Bedroom", "demo-plug"], joinedAt: "" };
  it("limits a member to what was shared", () => {
    expect(devices.filter((d) => canControl(member, d)).map((d) => d.id)).toEqual(["demo-bed-light", "demo-fan", "demo-plug"]);
  });
});

describe("merge", () => {
  const found: Device = { ...by("lamp"), id: "helper-wiz-1", via: "helper", name: "wiz-abc", room: "" };
  it("drops the practice home once something real arrives, and keeps the owner's names", () => {
    const first = mergeDevices(devices, [found], "helper", "2026-01-01T00:00:00Z");
    expect(first).toHaveLength(1);
    const renamed = [{ ...first[0], name: "Desk lamp", room: "Office" }];
    expect(mergeDevices(renamed, [found], "helper", "2026-01-02T00:00:00Z")[0]).toMatchObject({ name: "Desk lamp", room: "Office", online: true });
    expect(mergeDevices(renamed, [], "helper", "2026-01-03T00:00:00Z")[0].online).toBe(false);
  });
  it("builds scenes only from real capabilities", () => {
    expect(presetScenes([by("fan")]).map((s) => s.name)).toEqual(["All off"]);
  });
});

describe("schedules", () => {
  const base: Schedule = { id: "s", name: "n", enabled: true, at: "07:00", offset: 0, days: [0, 1, 2, 3, 4, 5, 6] };
  const home = (s: Schedule) => ({ schedules: [s], tz: "America/Chicago", location: { lat: 41.88, lng: -87.63 } });
  it("fires once inside the grace window, in home time", () => {
    const at = new Date("2026-06-01T12:05:00Z"); // 07:05 in Chicago
    expect(dueSchedules(home(base), at)).toHaveLength(1);
    expect(dueSchedules(home({ ...base, lastRun: homeClock(at, "America/Chicago").date }), at)).toHaveLength(0);
    expect(dueSchedules(home(base), new Date("2026-06-01T13:00:00Z"))).toHaveLength(0);
  });
  it("knows when the sun sets in Chicago in June (about 01:30 UTC)", () => {
    const sunset = sunUtcMinutes("2026-06-21", 41.88, -87.63)!.sunset % 1440;
    expect(sunset).toBeGreaterThan(60);
    expect(sunset).toBeLessThan(120);
  });
});

describe("energy", () => {
  it("turns watts into kWh without guessing across a gap", () => {
    let s = addSample([], { at: "2026-01-01T00:00:00Z", deviceId: "p", watts: 1000 });
    s = addSample(s, { at: "2026-01-01T00:06:00Z", deviceId: "p", watts: 0 });
    expect(kwhByDevice(s, new Date("2026-01-01T02:00:00Z"), 1).p).toBeCloseTo(0.1, 5);
  });
});

describe("dumb things", () => {
  it("matches what the owner types", () => {
    expect(findDumbThing("my old window AC")?.id).toBe("ac");
    expect(findDumbThing("zzz")).toBeNull();
  });
});
