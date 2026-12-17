import { describe, expect, it } from "vitest";

import { moveWidget, nudgeWidget, orderedWidgets } from "./widgetOrder";

const ALL = ["camera", "todo", "calendar", "queue"] as const;
type Id = (typeof ALL)[number];

describe("orderedWidgets", () => {
  it("is the app's own order when nothing has been arranged", () => {
    expect(orderedWidgets(ALL, undefined)).toEqual(["camera", "todo", "calendar", "queue"]);
    expect(orderedWidgets(ALL, [])).toEqual(["camera", "todo", "calendar", "queue"]);
  });

  it("keeps the arrangement that was saved", () => {
    expect(orderedWidgets(ALL, ["queue", "camera", "calendar", "todo"])).toEqual([
      "queue",
      "camera",
      "calendar",
      "todo",
    ]);
  });

  it("appends a widget that shipped after the arrangement was made", () => {
    // Arranged before "queue" existed: it must appear, at the end.
    expect(orderedWidgets(ALL, ["calendar", "camera", "todo"])).toEqual([
      "calendar",
      "camera",
      "todo",
      "queue",
    ]);
  });

  it("drops a saved id that is no longer a widget", () => {
    const saved = ["ship", "queue", "camera"] as unknown as readonly Id[];
    expect(orderedWidgets(ALL, saved)).toEqual(["queue", "camera", "todo", "calendar"]);
  });

  it("collapses a duplicate to its first mention", () => {
    expect(orderedWidgets(ALL, ["todo", "todo", "camera"])).toEqual([
      "todo",
      "camera",
      "calendar",
      "queue",
    ]);
  });
});

describe("moveWidget", () => {
  it("dropping right lands after the target", () => {
    expect(moveWidget(ALL, "camera", "calendar")).toEqual(["todo", "calendar", "camera", "queue"]);
  });

  it("dropping left lands before the target", () => {
    expect(moveWidget(ALL, "queue", "todo")).toEqual(["camera", "queue", "todo", "calendar"]);
  });

  it("dropping a widget on itself changes nothing", () => {
    expect(moveWidget(ALL, "todo", "todo")).toEqual([...ALL]);
  });

  it("ignores a widget that is not in the order", () => {
    expect(moveWidget(ALL, "ship" as Id, "todo")).toEqual([...ALL]);
    expect(moveWidget(ALL, "todo", "ship" as Id)).toEqual([...ALL]);
  });

  it("never mutates the order it was given", () => {
    const start: Id[] = [...ALL];
    moveWidget(start, "camera", "queue");
    expect(start).toEqual([...ALL]);
  });
});

describe("nudgeWidget", () => {
  it("steps one place either way", () => {
    expect(nudgeWidget(ALL, "todo", 1)).toEqual(["camera", "calendar", "todo", "queue"]);
    expect(nudgeWidget(ALL, "todo", -1)).toEqual(["todo", "camera", "calendar", "queue"]);
  });

  it("stays put at either end rather than wrapping", () => {
    expect(nudgeWidget(ALL, "camera", -1)).toEqual([...ALL]);
    expect(nudgeWidget(ALL, "queue", 1)).toEqual([...ALL]);
  });
});
