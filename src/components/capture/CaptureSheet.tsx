"use client";

// ---------------------------------------------------------------------------
// The popup. One sheet, one Save.
//
// The bar this is built against is 1Password's "Save / Update login?" prompt:
// it notices on its own, says plainly whether this is new or a change, shows
// what it will write, lets you pick where it goes, and is gone in one click.
// The failure mode it avoids is the one every "smart capture" feature dies of
// — a prompt per fact, until the owner learns that the fastest way through is
// to dismiss it unread.
//
// So: ONE sheet per conversation, grouped by where things are going, the rows
// that need a decision at the top, everything editable in place, and a single
// primary button that writes every ticked row at once.
//
// The badge rail under the headline is not decoration. It is the legend AND
// the filter: the owner sees at a glance that there are three new things and
// one disagreement, and can click straight to the disagreement.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Icon } from "../icons";
import { surfaceLabel, targetLabel, type CaptureBatch, type CaptureVerdict, type CapturedFact } from "@/lib/capture/types";
import "./capture.css";

/** The three words the owner reads. One tone means "decide", the rest inform. */
const BADGE: Record<string, { word: string; tone: string }> = {
  conflict: { word: "Changed", tone: "clash" },
  new: { word: "New", tone: "fresh" },
  adds: { word: "Adds", tone: "adds" },
};

const SURFACE_ICON = {
  profile: Icon.Folder,
  person: Icon.Users,
  folder: Icon.Folder,
} as const;

export interface DestinationOption {
  /** What the owner sees, e.g. "Money › Subscriptions". */
  label: string;
  /** Applied to the fact when picked. */
  apply: (fact: CapturedFact) => CapturedFact;
}

interface Props {
  batch: CaptureBatch | null;
  /** Every place a fact could be sent instead, for the per-row picker. */
  destinations: DestinationOption[];
  busy?: boolean;
  onSave: (facts: CapturedFact[]) => void;
  onDismiss: () => void;
}

export function CaptureSheet({ batch, destinations, busy, onSave, onDismiss }: Props) {
  // Edits live here, keyed by fact id, so the batch stays the record of what
  // was proposed and the owner's corrections are visibly theirs.
  const [edits, setEdits] = useState<Record<string, CapturedFact>>({});
  const [filter, setFilter] = useState<CaptureVerdict | null>(null);
  const [picking, setPicking] = useState<string | null>(null);

  const facts = useMemo(() => (batch?.facts ?? []).map((f) => edits[f.id] ?? f), [batch, edits]);

  const counts = useMemo(() => {
    const out: Record<string, number> = { conflict: 0, new: 0, adds: 0 };
    for (const f of facts) out[f.verdict] = (out[f.verdict] ?? 0) + 1;
    return out;
  }, [facts]);

  const shown = filter ? facts.filter((f) => f.verdict === filter) : facts;

  /** Grouped by destination, keeping the conflict-first order inside each. */
  const groups = useMemo(() => {
    const map = new Map<string, CapturedFact[]>();
    for (const f of shown) {
      const key = `${f.target.surface}::${targetLabel(f.target)}`;
      map.set(key, [...(map.get(key) ?? []), f]);
    }
    return [...map.entries()];
  }, [shown]);

  const chosen = facts.filter((f) => f.chosen);
  const patch = (fact: CapturedFact, next: Partial<CapturedFact>) =>
    setEdits((prev) => ({ ...prev, [fact.id]: { ...fact, ...next } }));

  if (!batch) return null;

  return (
    <Drawer open onOpenChange={(open) => { if (!open) onDismiss(); }}>
      <DrawerContent className="cap-sheet" data-component="@shadcn/drawer">
        <div className="cap-grip" aria-hidden />

        <header className="cap-head">
          <DrawerTitle asChild>
            <h2 className="cap-title" data-standout="what Jarvis noticed, said once and large">
              Jarvis noticed <span className="cap-count">{facts.length}</span> thing{facts.length === 1 ? "" : "s"}
            </h2>
          </DrawerTitle>
          <p className="cap-from">
            From <strong>{batch.source.label}</strong>
            {batch.source.kind === "claude-code" && " — a Claude Code session"}
          </p>

          <div className="cap-rail" role="group" aria-label="Filter by what kind of change">
            <button type="button" className="cap-chip" data-on={filter === null || undefined} onClick={() => setFilter(null)}>
              Everything <b>{facts.length}</b>
            </button>
            {(["conflict", "new", "adds"] as const).map((v) =>
              counts[v] ? (
                <button
                  key={v}
                  type="button"
                  className="cap-chip"
                  data-tone={BADGE[v].tone}
                  data-on={filter === v || undefined}
                  onClick={() => setFilter(filter === v ? null : v)}
                >
                  {BADGE[v].word} <b>{counts[v]}</b>
                </button>
              ) : null,
            )}
          </div>
        </header>

        <div className="cap-body">
          {groups.map(([key, rows]) => {
            const target = rows[0].target;
            const Glyph = SURFACE_ICON[target.surface];
            return (
              <section key={key} className="cap-group">
                <h3 className="cap-group-head">
                  <Glyph width={14} height={14} aria-hidden />
                  <span className="cap-where">{targetLabel(target)}</span>
                  <span className="cap-surface">{surfaceLabel(target)}</span>
                </h3>

                <ul className="cap-rows">
                  {rows.map((f) => (
                    <li key={f.id} className="cap-row" data-tone={BADGE[f.verdict]?.tone}>
                      <label className="cap-tick">
                        <input type="checkbox" checked={f.chosen} onChange={(e) => patch(f, { chosen: e.target.checked })} />
                        <span className="cap-box" aria-hidden>
                          <Icon.Check width={13} height={13} />
                        </span>
                        <span className="cap-sr">Save {f.label}</span>
                      </label>

                      <div className="cap-main">
                        <div className="cap-line">
                          <span className="cap-badge" data-tone={BADGE[f.verdict]?.tone}>
                            {f.op === "end" ? "Ended" : BADGE[f.verdict]?.word}
                          </span>
                          <span className="cap-label">{f.label}</span>
                        </div>

                        <input
                          className="cap-value"
                          value={f.value}
                          onChange={(e) => patch(f, { value: e.target.value })}
                          aria-label={`${f.label} value`}
                          spellCheck={false}
                        />

                        {/* A conflict shows what it replaces. Without this the
                            owner approves an overwrite they cannot see. */}
                        {f.verdict === "conflict" && f.current && (
                          <p className="cap-was">replaces <s>{f.current}</s></p>
                        )}

                        {f.quote && <p className="cap-quote">&ldquo;{f.quote}&rdquo;</p>}

                        <div className="cap-dest">
                          <button
                            type="button"
                            className="cap-dest-btn"
                            onClick={() => setPicking(picking === f.id ? null : f.id)}
                            aria-expanded={picking === f.id}
                          >
                            <Icon.Folder width={12} height={12} aria-hidden />
                            Send to {targetLabel(f.target)}
                          </button>

                          {picking === f.id && (
                            <ul className="cap-picker">
                              {destinations.map((d) => (
                                <li key={d.label}>
                                  <button type="button" onClick={() => { patch(f, d.apply(f)); setPicking(null); }}>
                                    {d.label}
                                  </button>
                                </li>
                              ))}
                              {!destinations.length && <li className="cap-picker-empty">Nowhere else yet</li>}
                            </ul>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}

          {!shown.length && <p className="cap-empty">Nothing of that kind in this one.</p>}

          {batch.knownCount > 0 && (
            <p className="cap-known">
              <Icon.Check2 width={12} height={12} aria-hidden />
              Already knew {batch.knownCount} other thing{batch.knownCount === 1 ? "" : "s"} it found — not asking again.
            </p>
          )}
        </div>

        <footer className="cap-foot">
          <button type="button" className="cap-skip" onClick={onDismiss} disabled={busy}>
            Not now
          </button>
          <button type="button" className="cap-save" onClick={() => onSave(chosen)} disabled={busy || !chosen.length}>
            {busy ? "Saving…" : chosen.length ? `Save ${chosen.length} thing${chosen.length === 1 ? "" : "s"}` : "Nothing ticked"}
          </button>
        </footer>
      </DrawerContent>
    </Drawer>
  );
}
