// ---------------------------------------------------------------------------
// "Where did this come from?" → the way back.
//
// The library already SAYS where a site is saved ("Bills", "Rosa › Rosa's
// Bakery"). Saying it and not linking it leaves the owner to go and find the
// thing by hand, which is the opposite of the point.
//
// Only routes that certainly exist are returned. A link that lands on the
// wrong screen is worse than no link: the owner trusts it once, is dropped
// somewhere unrelated, and stops trusting the line that names the source.
// Folder, list, memory and inbox rows have no stable per-record route today,
// so they get no link rather than a guess.
// ---------------------------------------------------------------------------

import type { SiteSourceKind } from "./types";

/** Where the owner goes to see the record this address came from. */
export function originHref(kind: SiteSourceKind): string | null {
  switch (kind) {
    // Bills are shown on the calendar, which is where the address is edited.
    case "bill":
      return "/apps/jarvis#calendar";
    case "client-site":
      return "/apps/client-review";
    case "persona":
      return "/apps/personas-studio";
    case "money":
      return "/apps/money-agent-studio";
    case "trading":
      return "/apps/trading-studio?section=terminals";
    case "ai-ranking":
      return "/apps/ai-rankings";
    case "built-app":
      return "/apps/app-builder";
    case "supplier":
      return "/apps/financial-bible";
    case "queue-app":
      return "/apps/queue-247";
    default:
      return null;
  }
}

/** What the link promises, in the owner's words. */
export function originLabel(kind: SiteSourceKind): string | null {
  switch (kind) {
    case "bill":
      return "Open the bill";
    case "client-site":
      return "Open the project";
    case "persona":
      return "Open the persona";
    case "money":
      return "Open the agent";
    case "trading":
      return "Open Terminals";
    case "ai-ranking":
      return "Open AI Rankings";
    case "built-app":
      return "Open App Builder";
    case "supplier":
      return "Open the plan";
    case "queue-app":
      return "Open the queue";
    default:
      return null;
  }
}
