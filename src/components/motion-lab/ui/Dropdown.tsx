"use client";

// ---------------------------------------------------------------------------
// Dropdown — the glass menu every control in the top bar opens.
//
// The owner, 2026-12-23: "minimal buttons, it should have dropdown components".
// So the eleven-card rail became four words in a bar, and each word opens one
// of these. Built here rather than pulled from a registry because it has to do
// three things no registry menu does together:
//
//   * On a laptop it is a panel under its button that springs open (motion).
//   * On a phone the SAME menu is a bottom sheet you can drag down to close —
//     a menu hanging off a 390 px bar is a menu you cannot reach.
//   * Every row is a 44 px+ target with an icon, a word and a one-line hint,
//     because the Obvious Features Law still holds inside a menu.
//
// Keyboard: ↓ on the button opens it at the first row; ↑ ↓ Home End move; Esc
// closes and gives focus back to the button; a click outside closes it. Space
// and the arrows are kept from the stage underneath, which would otherwise
// start the song every time a row was chosen with the keyboard.
// ---------------------------------------------------------------------------

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import { ChevronDown, X } from "lucide-react";

import { useNarrow } from "./useNarrow";

interface Ctx {
  close: (focusTrigger?: boolean) => void;
}
const DropdownCtx = createContext<Ctx>({ close: () => {} });
export const useDropdown = () => useContext(DropdownCtx);

const ITEMS = '[role="menuitem"]:not(:disabled),[role="menuitemradio"]:not(:disabled)';
const FOCUSABLE = 'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])';

export interface DropdownProps {
  /** The word on the button. */
  label: ReactNode;
  /** What a screen reader hears for the button, when the label alone is not enough. */
  ariaLabel?: string;
  icon?: ReactNode;
  /** The panel's name: the sheet heading on a phone and the panel's accessible name. */
  title: string;
  /** `menu` for a list of actions; `dialog` when the panel holds a text box. */
  kind?: "menu" | "dialog";
  /** Controlled open state, so another control (a row in More) can open this one. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "end";
  /** Panel width on a laptop, px. */
  width?: number;
  triggerClassName?: string;
  /** Hide the button (a phone moves it elsewhere) but keep the panel reachable. */
  triggerHidden?: boolean;
  /** Extra things on the trigger for the design check / tests. */
  triggerProps?: Record<string, string | undefined>;
  /** Rendered over the button, e.g. a Border Beam. */
  triggerDecor?: ReactNode;
  children: ReactNode;
}

export function Dropdown({
  label,
  ariaLabel,
  icon,
  title,
  kind = "menu",
  open: openProp,
  onOpenChange,
  align = "start",
  width = 360,
  triggerClassName,
  triggerHidden,
  triggerProps,
  triggerDecor,
  children,
}: DropdownProps) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = useCallback(
    (v: boolean) => {
      if (openProp === undefined) setOpenState(v);
      onOpenChange?.(v);
    },
    [openProp, onOpenChange],
  );

  const narrow = useNarrow();
  const still = useReducedMotion();
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** Where focus goes when the panel opens: the first row, or the last one on ↑. */
  const startAt = useRef<"first" | "last">("first");
  // The sheet is dragged by its handle only, so a long list still scrolls.
  const drag = useDragControls();

  const close = useCallback(
    (focusTrigger = true) => {
      setOpen(false);
      if (focusTrigger && !triggerHidden) requestAnimationFrame(() => trigger.current?.focus());
    },
    [setOpen, triggerHidden],
  );

  // Focus the first row once the panel is on screen.
  useEffect(() => {
    if (!open) return;
    const t = requestAnimationFrame(() => {
      const box = panel.current;
      if (!box) return;
      const rows = box.querySelectorAll<HTMLElement>(ITEMS);
      const target = rows.length ? (startAt.current === "last" ? rows[rows.length - 1] : rows[0]) : box.querySelector<HTMLElement>(FOCUSABLE);
      (target ?? box).focus({ preventScroll: true });
      startAt.current = "first";
    });
    return () => cancelAnimationFrame(t);
  }, [open]);

  // A click anywhere else closes it. Pointerdown, not click: a drag that
  // starts on the film should close the menu before the film turns.
  useEffect(() => {
    if (!open || narrow) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, narrow, close]);

  // On a phone the sheet owns the screen: Esc closes it, the page stays put.
  useEffect(() => {
    if (!open || !narrow) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, narrow, close]);

  const onPanelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement).tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    // The stage listens on window for Space and the arrows. Inside a menu
    // those keys belong to the menu.
    if (e.key === " " || e.key.startsWith("Arrow")) e.stopPropagation();
    if (typing) return;
    const rows = Array.from(panel.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    if (!rows.length) return;
    const i = rows.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = i < 0 ? 0 : (i + 1) % rows.length;
    else if (e.key === "ArrowUp") next = i < 0 ? rows.length - 1 : (i - 1 + rows.length) % rows.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = rows.length - 1;
    else if (e.key === "Tab" && kind === "menu" && !narrow) {
      // Tab leaves a menu, and the menu goes with it.
      close(false);
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      rows[next].focus();
    }
  };

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key.startsWith("Arrow")) e.stopPropagation();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      startAt.current = e.key === "ArrowUp" ? "last" : "first";
      setOpen(true);
    }
  };

  const panelId = `ml-dd-${id.replace(/:/g, "")}`;
  const spring = still ? { duration: 0 } : { type: "spring" as const, stiffness: 520, damping: 34, mass: 0.8 };
  // Movement only, never opacity: a frozen animation (a background tab, a
  // throttled phone) must not leave a half-transparent menu behind.
  const pop = narrow
    ? { initial: { y: "100%" }, animate: { y: 0 }, exit: { y: "100%" } }
    : { initial: { y: -10, scale: 0.96 }, animate: { y: 0, scale: 1 }, exit: { y: -6, scale: 0.97 } };

  return (
    <DropdownCtx.Provider value={{ close }}>
      <div className="ml-dd" ref={wrap} data-open={open || undefined} data-component="dropdown">
        <button
          ref={trigger}
          type="button"
          className={`ml-dd__trigger${triggerClassName ? ` ${triggerClassName}` : ""}`}
          aria-haspopup={kind === "menu" ? "menu" : "dialog"}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={ariaLabel}
          hidden={triggerHidden}
          onClick={() => setOpen(!open)}
          onKeyDown={onTriggerKey}
          {...triggerProps}
        >
          {triggerDecor}
          {icon ? <span className="ml-dd__ticon" aria-hidden>{icon}</span> : null}
          <span className="ml-dd__tlabel">{label}</span>
          <ChevronDown className="ml-dd__chev" aria-hidden size={16} strokeWidth={2.2} />
        </button>

        <AnimatePresence>
          {open ? (
            <>
              {narrow ? (
                <motion.div
                  key="scrim"
                  className="ml-dd__scrim"
                  aria-hidden
                  onClick={() => close()}
                  initial={{ opacity: still ? 1 : 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: still ? 0 : 0.18 }}
                />
              ) : null}
              <motion.div
                key="panel"
                ref={panel}
                id={panelId}
                className={`ml-dd__panel ml-dd__panel--${align}${narrow ? " ml-dd__panel--sheet" : ""}`}
                role={kind}
                aria-label={title}
                aria-modal={narrow ? true : undefined}
                tabIndex={-1}
                style={narrow ? undefined : ({ "--ml-dd-w": `${width}px` } as CSSProperties)}
                onKeyDown={onPanelKey}
                {...pop}
                transition={spring}
                drag={narrow && !still ? "y" : false}
                dragControls={drag}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 90 || info.velocity.y > 600) close();
                }}
              >
                {narrow ? (
                  <div className="ml-dd__sheethead" onPointerDown={(e) => !still && drag.start(e)}>
                    <span className="ml-dd__grip" aria-hidden />
                    <strong>{title}</strong>
                    <button type="button" className="ml-dd__close" onClick={() => close()} aria-label={`Close ${title}`}>
                      <X size={18} aria-hidden /> Close
                    </button>
                  </div>
                ) : null}
                <div className="ml-dd__scroll">{children}</div>
              </motion.div>
            </>
          ) : null}
        </AnimatePresence>
      </div>
    </DropdownCtx.Provider>
  );
}

// --- rows ------------------------------------------------------------------

export function MenuItem({
  icon,
  label,
  hint,
  onSelect,
  disabled,
  keepOpen,
  danger,
  checked,
  compact,
  ariaLabel,
  trailing,
}: {
  icon?: ReactNode;
  label: ReactNode;
  hint?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Stay open after choosing (Remove, a quality pick). */
  keepOpen?: boolean;
  danger?: boolean;
  /** A radio row: one of a set, this one chosen. */
  checked?: boolean;
  compact?: boolean;
  ariaLabel?: string;
  trailing?: ReactNode;
}) {
  const { close } = useDropdown();
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      aria-label={ariaLabel}
      className={`ml-dd__item${danger ? " ml-dd__item--danger" : ""}${compact ? " ml-dd__item--compact" : ""}`}
      disabled={disabled}
      onClick={() => {
        onSelect();
        if (!keepOpen) close(false);
      }}
    >
      {icon ? <span className="ml-dd__icon" aria-hidden>{icon}</span> : null}
      <span className="ml-dd__text">
        <span className="ml-dd__label">{label}</span>
        {hint ? <span className="ml-dd__hint">{hint}</span> : null}
      </span>
      {trailing ? <span className="ml-dd__trail">{trailing}</span> : null}
      {checked ? <span className="ml-dd__tick" aria-hidden>●</span> : null}
    </button>
  );
}

export function MenuSection({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="ml-dd__section" role="group" aria-label={title}>
      <div className="ml-dd__sectionhead">
        <span>{title}</span>
        {aside !== undefined ? <span>{aside}</span> : null}
      </div>
      {children}
    </div>
  );
}
