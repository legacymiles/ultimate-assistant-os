// ---------------------------------------------------------------------------
// The order the homepage's widgets sit in.
//
// Until now the grid's order was the order they happened to be written in
// Deck.tsx, which meant the thing you look at first was wherever the last
// person to edit that file put it. The owner asked to drag them (2026-12-16).
//
// The rules are here, pure, because the interesting parts are not the drag:
// they are what happens when a widget is added to the app after someone has
// already arranged theirs, and what happens to a saved order that names a
// widget that no longer exists. Both have to be right without the owner ever
// noticing, so both are tested.
// ---------------------------------------------------------------------------

/**
 * The arranged order, repaired against the widgets that actually exist.
 *
 *   - anything saved that is no longer a widget is dropped
 *   - a widget that exists but was never arranged (it shipped after this
 *     person arranged theirs) is appended, in the order the app lists it, so
 *     a new widget appears at the end rather than silently never appearing
 *   - duplicates collapse to the first mention
 *
 * `all` is the full list, in the app's own order, and is the answer when
 * nothing has been arranged.
 */
export function orderedWidgets<T extends string>(all: readonly T[], saved: readonly T[] | undefined): T[] {
  const exists = new Set(all);
  const seen = new Set<T>();
  const out: T[] = [];
  for (const id of saved ?? []) {
    if (!exists.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  for (const id of all) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Move one widget in front of another — the whole drag, as one pure step.
 *
 * `to` is the id the dragged widget is dropped ON, and it lands where that
 * one was: dragging right puts it after the target, dragging left puts it
 * before. That is what a dropped card looks like it should do, and it is the
 * part that is wrong in most hand-rolled grids.
 */
export function moveWidget<T extends string>(order: readonly T[], from: T, to: T): T[] {
  if (from === to) return [...order];
  const i = order.indexOf(from);
  const j = order.indexOf(to);
  if (i < 0 || j < 0) return [...order];
  const next = [...order];
  next.splice(i, 1);
  next.splice(j, 0, from);
  return next;
}

/**
 * Keyboard reordering: one step left or right, for the handle's arrow keys.
 * A widget already at the end stays there rather than wrapping — wrapping
 * sends a card you nudged once to the far side of the screen.
 */
export function nudgeWidget<T extends string>(order: readonly T[], id: T, delta: -1 | 1): T[] {
  const i = order.indexOf(id);
  if (i < 0) return [...order];
  const j = i + delta;
  if (j < 0 || j >= order.length) return [...order];
  const next = [...order];
  next.splice(i, 1);
  next.splice(j, 0, id);
  return next;
}
