"use client";

// ---------------------------------------------------------------------------
// The three selection systems, as the command deck and the chat draw them.
//
// Only approved entries are offered, everywhere, with no switch to show the
// rest: that is the registry's whole promise. The workflow cards under the deck
// still hold everything, each with its status, for the owner to try.
// ---------------------------------------------------------------------------

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { slashQueryAt } from "@/lib/studio/effects";
import { searchItems, type HubItem, type System } from "@/lib/video-hub/catalog";
import { useHub } from "@/lib/video-hub/client";
import { approvedItems } from "@/lib/video-hub/registry";
import type { ItemId } from "@/lib/video-hub/types";
import { Icon } from "../icons";
import { ItemArt } from "./ui";
import "./pickers.css";

export function useApproved(system: System): HubItem[] {
  const registry = useHub((s) => s.registry);
  return useMemo(() => approvedItems(registry, system), [registry, system]);
}

const SPRING = { type: "spring", stiffness: 520, damping: 38, mass: 0.7 } as const;

function groups(items: HubItem[]): { name: string; items: HubItem[] }[] {
  const by = new Map<string, HubItem[]>();
  for (const i of items) by.set(i.group, [...(by.get(i.group) ?? []), i]);
  return [...by].map(([name, list]) => ({ name, items: list }));
}

/** Nothing approved: say so, and go to where that is fixed. */
function NothingApproved({ what, onRegistry }: { what: string; onRegistry: () => void }) {
  return (
    <div className="pk-none">
      <p>No {what} approved yet.</p>
      <span>Test one in the registry, watch the clip, then approve it. It shows up here at once.</span>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onRegistry}>
        <Icon.Shield width={13} height={13} /> Open the registry
      </button>
    </div>
  );
}

/** The picture-backed dropdown: Workflow (what) and Style (look). */
export function ItemDropdown({
  system,
  label,
  noneLabel,
  value,
  onChange,
  onRegistry,
}: {
  system: "workflow" | "style";
  label: string;
  noneLabel: string;
  value: HubItem | null;
  onChange: (item: HubItem | null) => void;
  onRegistry: () => void;
}) {
  const items = useApproved(system);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const shown = useMemo(() => searchItems(items, q, 200), [items, q]);
  const rows = useMemo<(HubItem | null)[]>(() => (q ? shown : [null, ...shown]), [q, shown]);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setAt(0);
    requestAnimationFrame(() => input.current?.focus());
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    root.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const choose = (i: HubItem | null) => {
    onChange(i);
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div
      ref={root}
      className={`pk-drop ${open ? "is-open" : ""}`}
      onKeyDown={(e) => {
        // Escape closes this menu, not the studio behind it, wherever the focus is inside.
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button ref={trigger} type="button" className="pk-trigger" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${value?.name ?? noneLabel}`} onClick={() => setOpen((o) => !o)}>
        <AnimatePresence initial={false}>
          <motion.span key={value?.id ?? "none"} className="pk-bg" initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
            {value && <ItemArt item={value} />}
          </motion.span>
        </AnimatePresence>
        <span className="pk-text">
          <small>{label}</small>
          <b>{value?.name ?? noneLabel}</b>
        </span>
        <motion.span className="pk-chev" animate={{ rotate: open ? 180 : 0 }} transition={SPRING} aria-hidden>
          <Icon.Chevron width={15} height={15} style={{ transform: "rotate(90deg)" }} />
        </motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="pk-menu" initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.985 }} transition={SPRING}>
            {items.length === 0 ? (
              <NothingApproved what={system === "workflow" ? "workflows" : "styles"} onRegistry={onRegistry} />
            ) : (
              <>
                <label className="pk-find">
                  <Icon.Search width={13} height={13} />
                  <input
                    ref={input}
                    value={q}
                    role="combobox"
                    aria-expanded
                    aria-controls={listId}
                    aria-activedescendant={`${listId}-${at}`}
                    aria-label={`Search ${label.toLowerCase()}`}
                    placeholder={`Search ${items.length} approved`}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setAt(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault();
                        setAt((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % Math.max(1, rows.length));
                      } else if (e.key === "Enter") {
                        e.preventDefault();
                        if (rows.length) choose(rows[at] ?? null);
                      } else if (e.key === "Escape") {
                        e.stopPropagation();
                        setOpen(false);
                        trigger.current?.focus();
                      }
                    }}
                  />
                </label>
                <ul id={listId} role="listbox" aria-label={label} className="pk-list">
                  {!q && <Row item={null} none={noneLabel} id={`${listId}-0`} index={0} active={at === 0} on={!value} onHover={setAt} onPick={choose} />}
                  {groups(shown).map((g) => (
                    <li key={g.name} role="presentation">
                      <p className="pk-group">{g.name}</p>
                      <ul role="presentation">
                        {g.items.map((i) => {
                          const index = rows.indexOf(i);
                          return <Row key={i.id} item={i} id={`${listId}-${index}`} index={index} active={index === at} on={value?.id === i.id} onHover={setAt} onPick={choose} />;
                        })}
                      </ul>
                    </li>
                  ))}
                  {q && !shown.length && <li className="pk-nomatch">Nothing approved matches “{q}”.</li>}
                </ul>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Row({ item, none, id, index, active, on, onHover, onPick }: { item: HubItem | null; none?: string; id: string; index: number; active: boolean; on: boolean; onHover: (i: number) => void; onPick: (i: HubItem | null) => void }) {
  return (
    <li id={id} data-i={index} role="option" aria-selected={on} className={`pk-row ${active ? "is-active" : ""} ${on ? "is-on" : ""}`} onMouseMove={() => onHover(index)} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(item)}>
      {item ? <ItemArt item={item} className="pk-thumb" /> : <span className="pk-thumb pk-auto" aria-hidden />}
      <span className="pk-rowtext">
        <b>{item?.name ?? none}</b>
        <small>{item?.note ?? "Decide from the idea"}</small>
      </span>
      {on && <Icon.Check width={14} height={14} />}
    </li>
  );
}

// --- the / picker ------------------------------------------------------------------

export interface SlashState {
  /** Where the typed "/" sits, or null when the panel was opened by its button. */
  at: { start: number; caret: number } | null;
  query: string;
}

/** Read "/bul" at the caret out of a text box; null when the caret isn't in one. */
export function slashAt(el: HTMLTextAreaElement): SlashState | null {
  const caret = el.selectionStart ?? el.value.length;
  const hit = slashQueryAt(el.value, caret);
  return hit ? { at: { start: hit.start, caret }, query: hit.query } : null;
}

/** Take the half-typed "/bul" back out of the text. */
export function withoutSlash(text: string, at: { start: number; caret: number }): string {
  return `${text.slice(0, at.start)}${text.slice(at.caret).replace(/^\s/, "")}`;
}

/**
 * Searchable, multi-select. Stays open while skills are added: the keyboard
 * keeps typing into whatever opened it (the prompt, or its own search box).
 */
export function SkillsPanel({
  state,
  selected,
  onToggle,
  onQuery,
  onClose,
  onRegistry,
  index,
  onIndex,
  placement = "side",
}: {
  state: SlashState;
  selected: ItemId[];
  onToggle: (item: HubItem) => void;
  onQuery: (q: string) => void;
  onClose: () => void;
  onRegistry: () => void;
  index: number;
  onIndex: (i: number) => void;
  placement?: "side" | "above";
}) {
  const items = useApproved("skill");
  const shown = useMemo(() => searchItems(items, state.query, 80), [items, state.query]);
  const box = useRef<HTMLDivElement>(null);
  const own = state.at === null;
  useEffect(() => {
    box.current?.querySelector(`[data-i="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);
  return (
    <motion.div ref={box} className={`pk-skills is-${placement}`} initial={{ opacity: 0, x: placement === "side" ? 18 : 0, y: placement === "above" ? 8 : 0 }} animate={{ opacity: 1, x: 0, y: 0 }} exit={{ opacity: 0, x: placement === "side" ? 12 : 0 }} transition={SPRING}>
      <header>
        <Icon.Search width={13} height={13} />
        {own ? (
          <input
            autoFocus
            value={state.query}
            aria-label="Search video skills"
            placeholder="Search video skills"
            onChange={(e) => {
              onQuery(e.target.value);
              onIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                onIndex((index + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (shown[index]) onToggle(shown[index]);
              } else if (e.key === "Escape") {
                e.stopPropagation();
                onClose();
              }
            }}
          />
        ) : (
          <span className="pk-q">/{state.query}</span>
        )}
        <span className="pk-count" aria-live="polite">
          {selected.length ? `${selected.length} added` : "Enter adds"}
        </span>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClose}>
          Done
        </button>
      </header>
      {items.length === 0 ? (
        <NothingApproved what="video skills" onRegistry={onRegistry} />
      ) : (
        <ul role="listbox" aria-multiselectable aria-label="Video skills">
          {shown.map((i, n) => {
            const on = selected.includes(i.id);
            return (
              <li key={i.id} data-i={n} role="option" aria-selected={on} className={`pk-skill ${n === index ? "is-active" : ""}`} onMouseMove={() => onIndex(n)} onMouseDown={(e) => e.preventDefault()} onClick={() => onToggle(i)}>
                <span className={`pk-box ${on ? "is-on" : ""}`}>{on && <Icon.Check width={11} height={11} />}</span>
                <ItemArt item={i} className="pk-thumb" />
                <span className="pk-rowtext">
                  <b>{i.name}</b>
                  <small>{i.note}</small>
                </span>
                <small className="pk-kind">{i.group}</small>
              </li>
            );
          })}
          {!shown.length && <li className="pk-nomatch">Nothing approved matches “{state.query}”.</li>}
        </ul>
      )}
    </motion.div>
  );
}

/** The skills the panel would show, for a text box that drives it by keyboard. */
export function useSkillRows(query: string): HubItem[] {
  const items = useApproved("skill");
  return useMemo(() => searchItems(items, query, 80), [items, query]);
}
