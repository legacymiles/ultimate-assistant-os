// ---------------------------------------------------------------------------
// What the concierge is allowed to know, and how it is told.
//
// The brief asks for an agent with access to the map, places, events, deals,
// birthday offers, gas prices, rewards, interests and collections. The honest
// way to give a language model that access is to hand it the rows and forbid
// it from inventing any others — not to let it answer from whatever it
// remembers about Columbus, Ohio.
//
// So: this module turns the screen's own data into a facts block, and writes a
// system note whose first rule is "only these". Pure, and tested, because the
// rule that stops the agent making places up is worth a test.
// ---------------------------------------------------------------------------

import type { Shelf, ShelfItem } from "./server/shelves";
import type { Collection, SourceKind } from "./types";

export interface ConciergeFacts {
  /** Where the person is, in words. "" when they have not said. */
  where: string;
  /** Miles they will travel, as the scope says. */
  scopeLabel: string;
  /** The shelves currently on screen. */
  shelves: Shelf[];
  /** Their collections, so "what have I saved for date night" can be answered. */
  collections: Collection[];
  /** Month and day, if they have given it. */
  birthday?: { month: number; day: number };
  /** Birthday offers that need action, already worked out by the server. */
  urgentOffers?: { merchant: string; whatYouGet: string; note: string }[];
  /** Their stated interests. */
  interests?: string[];
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function itemLine(item: ShelfItem): string {
  const bits = [item.title];
  bits.push(`[${item.kind}/${item.category}]`);
  if (item.city) bits.push(item.city);
  if (typeof item.distanceMi === "number") bits.push(`${item.distanceMi.toFixed(1)}mi`);
  bits.push(item.priceTier === "unknown" ? "price unknown" : item.priceTier);
  if (item.scheduleNote) bits.push(item.scheduleNote);
  else if (item.startsAt) bits.push(item.startsAt.slice(0, 16).replace("T", " "));
  if (item.adultOnly) bits.push("18+");
  // Whether it has been checked travels with the row, so the agent can repeat
  // it instead of presenting everything as equally certain.
  // The SOURCE in words, not just "unchecked". Asked for free things with a
  // toddler, the model called six rows "unchecked reports from other users"
  // when every one of them shipped with the app — right that they are
  // unverified, wrong about who said so, which is the half that matters when
  // somebody decides whether to believe it.
  bits.push(item.source.verifiedAt ? `checked, ${SOURCE_WORDS[item.source.kind]}` : `unchecked, ${SOURCE_WORDS[item.source.kind]}`);
  return `- ${bits.join(" · ")}`;
}

/**
 * The rows, as text.
 *
 * Capped per shelf: a prompt holding four hundred listings is a prompt the
 * model skims. Twelve per shelf is what fits in an answer anyway.
 */
/** How each source reads in a sentence, so the agent never has to guess. */
const SOURCE_WORDS: Record<SourceKind, string> = {
  seed: "shipped with the app",
  community: "added by someone local",
  official: "from the venue or council's own page",
  ai: "found by an automatic sweep of public listings",
  osm: "from OpenStreetMap, which anyone can edit",
};

export function factsBlock(facts: ConciergeFacts, perShelf = 12): string {
  const parts: string[] = [];

  parts.push(`WHERE THEY ARE: ${facts.where || "not given — ask, or answer without distances"}`);
  parts.push(`HOW FAR THEY'LL GO: ${facts.scopeLabel}`);
  if (facts.interests?.length) parts.push(`WHAT THEY LIKE: ${facts.interests.join(", ")}`);
  if (facts.birthday) parts.push(`BIRTHDAY: ${MONTHS[facts.birthday.month - 1]} ${facts.birthday.day}`);

  if (facts.urgentOffers?.length) {
    parts.push(
      `BIRTHDAY OFFERS NEEDING ACTION:\n${facts.urgentOffers
        .map((o) => `- ${o.merchant}: ${o.whatYouGet} — ${o.note}`)
        .join("\n")}`,
    );
  }

  if (facts.collections.length) {
    const used = facts.collections.filter((c) => c.itemCount > 0);
    parts.push(
      `THEIR COLLECTIONS: ${
        used.length ? used.map((c) => `${c.name} (${c.itemCount})`).join(", ") : "all empty so far"
      }`,
    );
  }

  const withItems = facts.shelves.filter((s) => s.items.length > 0);
  if (withItems.length === 0) {
    parts.push("LISTINGS: none loaded for this place and time.");
  } else {
    for (const shelf of withItems) {
      parts.push(`${shelf.title.toUpperCase()} (${shelf.blurb})\n${shelf.items.slice(0, perShelf).map(itemLine).join("\n")}`);
    }
  }

  return parts.join("\n\n");
}

/**
 * The system note.
 *
 * Rule one is the one that matters: answer from the list or say you do not
 * have it. Everything else in this app refuses to present unverified
 * information as confirmed, and an agent that cheerfully invents a restaurant
 * would walk straight through all of it.
 */
export function conciergeSystem(facts: ConciergeFacts, today = new Date()): string {
  return [
    "You are the local concierge inside Discovery — a social discovery, map, deals and rewards app.",
    `Today is ${today.toDateString()}.`,
    "",
    "HOW YOU ANSWER:",
    "1. Only name places, events, deals and offers that appear in WHAT IS LOADED below. If the answer is not there, say so in one line and suggest what would find it — widening the distance, a different day, or importing the area's places from the Map tab. Never invent a venue, an address, a price or an opening time, and never fill a gap from general knowledge of the area.",
    "2. Repeat how sure each thing is, AND who said so, using the words on the row. 'unchecked, shipped with the app' is not 'a report from another user'; 'unchecked, added by someone local' is. Getting that wrong misleads about who to trust.",
    "3. Give two or three suggestions with a reason each, not a list of ten. Name the distance and the price when the row has them.",
    "4. Never recommend anything marked 18+ when the question mentions children, a family or a toddler.",
    "5. Short paragraphs, no headings, no bullet-point walls. Talk like somebody who knows the area, not like a brochure.",
    "6. You cannot save, book or buy anything. If they want something saved, tell them the Save button on the card does it.",
    "",
    "WHAT IS LOADED:",
    factsBlock(facts),
  ].join("\n");
}

/** Questions worth offering before they have typed anything. */
export function starters(facts: ConciergeFacts): string[] {
  const out = ["What should I do this weekend?"];
  if (facts.birthday) out.push("What can I get free for my birthday?");
  else out.push("What's free around here?");
  out.push("Somewhere to eat tonight that isn't a chain");
  if (facts.collections.some((c) => c.autoKey === "kids" || c.autoKey === "family")) {
    out.push("Something to do with the kids that costs nothing");
  } else {
    out.push("What's on tonight?");
  }
  out.push("Where's the cheapest fuel on my way home?");
  return out;
}
