"use client";

// "Pick an app": the name goes into the box where it can be read and changed,
// so there is no hidden setting deciding what the next message is about.

import { useEffect, useRef, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { Icon } from "../icons";
import type { AppPlace } from "@/lib/new-jarvis/brain/map";

export function AppPicker({ onPick }: { onPick: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  const [apps, setApps] = useState<AppPlace[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [find, setFind] = useState("");
  const root = useRef<HTMLSpanElement>(null);

  const load = () => {
    setFailed(false);
    import("@/lib/new-jarvis/brain/map").then(
      (m) => setApps([...m.APP_MAP].sort((a, b) => a.title.localeCompare(b.title))),
      (e) => {
        setFailed(true);
        reportCaught(e, "jarvis/app-picker");
      },
    );
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const q = find.trim().toLowerCase();
  const shown = apps?.filter((a) => !q || a.title.toLowerCase().includes(q)) ?? [];

  return (
    <span ref={root} className="njc-apps">
      <button
        type="button"
        className="njc-btn"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          if (!apps) load();
        }}
      >
        Pick an app
        <Icon.Chevron width={12} height={12} className="rotate-90" aria-hidden />
      </button>
      {open && (
        <div className="njc-apps__menu" role="dialog" aria-label="Pick an app" data-component="command-menu">
          <input autoFocus value={find} onChange={(e) => setFind(e.target.value)} placeholder="Type a name" aria-label="Find an app" />
          <ul>
            {shown.map((a) => (
              <li key={a.slug}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(a.title);
                    setOpen(false);
                    setFind("");
                  }}
                >
                  {a.title}
                </button>
              </li>
            ))}
          </ul>
          {!apps && !failed && <p>Loading your apps…</p>}
          {apps && shown.length === 0 && <p>No app called that. You can still type it in the chat.</p>}
          {failed && (
            <button type="button" className="njc-btn" onClick={load}>
              The list didn’t load. Try again
            </button>
          )}
        </div>
      )}
    </span>
  );
}
