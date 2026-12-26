"use client";

// ---------------------------------------------------------------------------
// Router › the in/out chips.
//
// The owner's ask (2026-12-26): "on my router i need to see which llms input
// and output of images, audio, files, videos etc. u can show icons with the
// name image, video etc."
//
// So: an icon AND the word, never an icon alone — the Obvious Features Law, and
// the only way "file" and "video" are told apart at a glance. Two rows, Takes
// and Makes, because a model that reads a picture and a model that draws one
// are different things and the page used to answer only the first.
//
// The words and the icon names come from src/lib/ai/assigned.ts, which is also
// what the provider routes on, so a modality cannot be shown here under a name
// the router does not use.
// ---------------------------------------------------------------------------

import { MODALITY, orderModalities, type Modality } from "@/lib/ai/assigned";
import { Icon } from "../../icons";

function Chip({ m }: { m: Modality }) {
  const spec = MODALITY[m];
  const I = Icon[spec.icon as keyof typeof Icon] ?? Icon.Note;
  return (
    <span className="rt-mod" data-mod={m}>
      <I width={14} height={14} />
      {spec.short}
    </span>
  );
}

/**
 * One line of chips with a label in front of it.
 *
 * An empty list is written out as words rather than left blank: "text only" is
 * a fact, and a row with nothing in it reads as a page that failed to load.
 */
export function ModRow({ label, list, empty = "text only" }: { label: string; list: readonly string[]; empty?: string }) {
  const mods = orderModalities(list);
  return (
    <span className="rt-modrow">
      <b>{label}</b>
      {mods.length ? mods.map((m) => <Chip key={m} m={m} />) : <em>{empty}</em>}
    </span>
  );
}

/** Takes and makes together, as they appear on every model row. */
export function Modalities({ takes, makes }: { takes: readonly string[]; makes: readonly string[] }) {
  return (
    <div className="rt-mods">
      <ModRow label="Takes" list={takes} />
      <ModRow label="Makes" list={makes} empty="nothing yet" />
    </div>
  );
}
