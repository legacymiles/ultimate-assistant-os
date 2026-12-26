// ---------------------------------------------------------------------------
// Taking a detail off for good, when the Life record is the one holding it.
//
// The bug this exists for, measured live on 2026-12-25: the owner asked the
// chat to take his street address off his profile, answered the card, watched
// the row go — and it was back on the next page load. Nothing was broken in
// the removal. `syncLifeRecord` re-imports the Life record into My Profile
// every time Profiles mounts, and the address was still in the record, so it
// was faithfully put back. Twice removed, twice returned, and he was right
// that "it didn't delete it".
//
// So a removal has two halves. `applyChanges` cuts the binding in
// `node.recordKeys` and names the key it cut; this module turns that key into
// the edit the Life record needs, and remembers the old value so Undo can put
// both halves back together.
//
// Pure on purpose: the record is read and written by the browser store, and
// nothing here touches it. The two callers that write the board (the Profiles
// page and the Forms intake) do the reading and saving.
// ---------------------------------------------------------------------------

import { removeEntry, setField } from "@/lib/jarvis/record/store";
import type { GroupEntry, LifeRecord } from "@/lib/jarvis/record/types";
import type { RecordUndo } from "./types";

/**
 * What a `recordKeys` key points at.
 *
 * The keys are written by `imports.ts` in exactly two shapes: `field:<key>`
 * for a single value, and `group:<group>:<entry>` for one row of a repeating
 * group (a vehicle, an address, a job). Anything else is from a newer writer
 * than this reader and is left alone rather than guessed at.
 */
export type RecordTarget =
  | { kind: "field"; field: string }
  | { kind: "entry"; group: string; entry: string };

export function parseRecordKey(key: string): RecordTarget | null {
  const field = /^field:(.+)$/.exec(key);
  if (field) return { kind: "field", field: field[1] };
  const group = /^group:([^:]+):(.+)$/.exec(key);
  if (group) return { kind: "entry", group: group[1], entry: group[2] };
  return null;
}

/**
 * Clear every named key out of the record, and say what was there.
 *
 * Returns the record unchanged, and no undo, when nothing matched — so a
 * caller can treat "nothing to do" and "nothing happened" the same way.
 */
export function clearFromRecord(record: LifeRecord, keys: string[]): { record: LifeRecord; undo: RecordUndo | undefined } {
  let next = record;
  const fields: Record<string, string> = {};
  const entries: { group: string; entry: unknown }[] = [];
  for (const key of keys) {
    const target = parseRecordKey(key);
    if (!target) continue;
    if (target.kind === "field") {
      const had = next.fields?.[target.field]?.value;
      if (!had) continue;
      fields[target.field] = had;
      next = setField(next, target.field, "");
      continue;
    }
    const row = (next.groups?.[target.group] ?? []).find((e) => e.id === target.entry);
    if (!row) continue;
    entries.push({ group: target.group, entry: row });
    next = removeEntry(next, target.group, target.entry);
  }
  const touched = Object.keys(fields).length + entries.length;
  if (!touched) return { record, undo: undefined };
  const undo: RecordUndo = {};
  if (Object.keys(fields).length) undo.fields = fields;
  if (entries.length) undo.entries = entries;
  return { record: next, undo };
}

/**
 * Put back what `clearFromRecord` took out.
 *
 * A group entry goes back with its own id, not a new one, because the profile
 * row that is being restored alongside it is bound to that id — a fresh id
 * would leave the row orphaned and the record would add a second copy.
 */
export function restoreToRecord(record: LifeRecord, undo: RecordUndo | undefined): LifeRecord {
  if (!undo) return record;
  let next = record;
  for (const [key, value] of Object.entries(undo.fields ?? {})) next = setField(next, key, value);
  for (const { group, entry } of undo.entries ?? []) {
    const row = entry as GroupEntry;
    if (!row?.id) continue;
    const rows = next.groups?.[group] ?? [];
    if (rows.some((e) => e.id === row.id)) continue;
    next = { ...next, groups: { ...next.groups, [group]: [...rows, row] } };
  }
  return next;
}
