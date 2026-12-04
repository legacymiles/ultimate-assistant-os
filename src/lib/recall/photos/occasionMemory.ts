// ---------------------------------------------------------------------------
// Telling Jarvis what the photo library HAS.
//
// The pictures live in this browser — localStorage and IndexedDB, synced to
// the account as one blob — so nothing on the server can query them, and
// "Jarvis, do I have any Thanksgiving photos?" would be answered by a model
// that has never seen the library. Shipping the library to the server to fix
// that would be the wrong trade: thousands of rows and every face in them,
// copied, to answer a question about a word.
//
// So what travels is the INDEX, not the library: one memory card per occasion
// — how many, the span of dates, who turns up in them — which is exactly what
// a question like that is really asking, and is a few hundred bytes. The
// pictures stay where they are, and the answer ends with where to look.
//
// Same contract as the identity cards (lib/identity/registry → identityMemory):
// one card per key, hash-gated, and an occasion that has gone to zero photos
// is deleted rather than left behind to be found by a search forever.
// ---------------------------------------------------------------------------

import type { Item } from "@/lib/recall/types";
import { asTag, type Occasion } from "./occasions";

export interface OccasionCard {
  externalId: string;
  title: string;
  content: string;
  tags: string[];
}

export interface CardPerson {
  id?: string;
  name: string;
}

// Read back in UTC, which is how these stamps were written. In Ohio a photo
// stored as 2026-11-27T00:00:00Z formats as the 26th in local time, and
// Thanksgiving would be described to Jarvis as the day before Thanksgiving.
const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};

/**
 * One card per occasion that actually has photos. Pure, so what Jarvis is
 * told is decided by a test rather than by whatever the library happens to
 * hold on the day.
 */
export function occasionCards(items: Item[], vocab: Occasion[], people: CardPerson[]): OccasionCard[] {
  const byTag = new Map<string, Item[]>();
  for (const it of items) {
    if (it.kind !== "image") continue;
    for (const raw of it.tags ?? []) {
      const tag = asTag(raw);
      const known = vocab.find((o) => o.id === tag);
      if (!known) continue;
      const list = byTag.get(tag) ?? [];
      list.push(it);
      byTag.set(tag, list);
    }
  }

  const cards: OccasionCard[] = [];
  for (const [tag, list] of byTag) {
    const occasion = vocab.find((o) => o.id === tag);
    if (!occasion || !list.length) continue;

    const dates = list.map((i) => i.createdAt).filter(Boolean).sort();
    const who = people
      .filter((p) =>
        list.some(
          (i) =>
            (p.id && i.identityIds?.includes(p.id)) ||
            (i.tags ?? []).some((t) => asTag(t) === asTag(p.name)),
        ),
      )
      .map((p) => p.name);

    const span =
      dates.length > 1 && when(dates[0]) !== when(dates[dates.length - 1])
        ? `from ${when(dates[0])} to ${when(dates[dates.length - 1])}`
        : dates.length
          ? `on ${when(dates[0])}`
          : "";

    cards.push({
      externalId: `occasion:${tag}`,
      title: `${occasion.label} photos`,
      content: [
        `${list.length} photo${list.length === 1 ? "" : "s"} in the owner's library ${list.length === 1 ? "is" : "are"} tagged ${occasion.label}${span ? `, ${span}` : ""}.`,
        who.length ? `People in them: ${who.join(", ")}.` : "",
        `To see them, open Jarvis › Photos and ask "${occasion.label.toLowerCase()}"${who.length ? ` or "${occasion.label.toLowerCase()} with ${who[0]}"` : ""}.`,
      ]
        .filter(Boolean)
        .join(" "),
      tags: ["photos", "occasion", tag],
    });
  }

  return cards.sort((a, b) => a.externalId.localeCompare(b.externalId));
}
