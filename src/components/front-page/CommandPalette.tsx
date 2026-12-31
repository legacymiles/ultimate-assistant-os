"use client";

// ---------------------------------------------------------------------------
// The `/` list — every app, searchable, grouped by kind.
//
// This is the page's control, and it is deliberately a command list rather
// than another wall of tiles: fifty things laid out as cards is the look the
// owner keeps rejecting, and it is also simply worse — you cannot type at a
// grid. Here `/` from anywhere on the page opens it, typing filters, ↑↓ walk
// the results across group boundaries, ↵ opens the highlighted one and Esc
// closes it and puts focus back where it was.
//
// Each row says whether that app opens with no account, because sending
// somebody into a sign-in wall they were not warned about is the dead end the
// house rules forbid.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";

import type { FrontPageApp } from "@/lib/front-page/apps";

interface Props {
  apps: FrontPageApp[];
  onClose: () => void;
  onPick: (app: FrontPageApp) => void;
}

export default function CommandPalette({ apps, onClose, onPick }: Props) {
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return apps;
    return apps.filter((a) =>
      `${a.title} ${a.category} ${a.tag} ${a.slug}`
        .toLowerCase()
        .includes(needle),
    );
  }, [apps, q]);

  // Grouped for reading, but the cursor walks the flat list, so ↓ crosses from
  // the last app of one kind into the first of the next without a dead press.
  const groups = useMemo(() => {
    const out: { name: string; apps: FrontPageApp[] }[] = [];
    for (const a of hits) {
      const last = out[out.length - 1];
      if (last && last.name === a.category) last.apps.push(a);
      else out.push({ name: a.category, apps: [a] });
    }
    return out;
  }, [hits]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setCursor(0);
  }, [q]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-i="${cursor}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (hits.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setCursor((c) => (c + step + hits.length) % hits.length);
      return;
    }
    if (e.key === "Enter" && hits[cursor]) {
      e.preventDefault();
      onPick(hits[cursor]);
    }
  };

  let i = -1;
  return (
    <div
      className="palette-wrap"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label={`All ${apps.length} apps`}
        data-component="command-palette"
        onKeyDown={onKeyDown}
      >
        <div className="pbox">
          <kbd>/</kbd>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search all ${apps.length} apps`}
            aria-label={`Search all ${apps.length} apps`}
          />
          <span className="mono">{hits.length}</span>
        </div>
        <div className="plist" ref={listRef}>
          {groups.length === 0 && (
            <p className="pempty">
              Nothing called that. Every app is listed — try a word from what
              you want made, like &ldquo;video&rdquo; or &ldquo;trading&rdquo;.
            </p>
          )}
          {groups.map((g, gi) => (
            <div className="pgroup" key={`${g.name}-${gi}`}>
              <h5 className="mono">{g.name}</h5>
              {g.apps.map((a) => {
                i += 1;
                const mine = i;
                return (
                  <button
                    type="button"
                    key={a.slug}
                    className="prow"
                    data-i={mine}
                    {...(mine === cursor ? { "data-on": "" } : {})}
                    onMouseEnter={() => setCursor(mine)}
                    onClick={() => onPick(a)}
                  >
                    <span>{a.title}</span>
                    <span className="pspacer" />
                    {a.openNow && <span className="openbadge">open now</span>}
                    <span className="mono" aria-hidden="true">
                      ↵
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="pfoot mono">↑↓ to move · ↵ to open · esc to close</div>
      </div>
    </div>
  );
}
