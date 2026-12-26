"use client";

// ---------------------------------------------------------------------------
// The one chat, reachable from a studio section that has no chat of its own.
//
// Why a dock and not just the pane: the studios that matter here already have
// a specialised chat on some of their sections (Video Studio's deck, Website
// Studio's site workspace), and a second chat box beside an existing one is
// the duplication the owner's own checklist forbids. So the dock is mounted
// only where there is nothing, and it starts as one line — a studio page is
// not improved by a text box the owner did not ask for.
//
// Closed it costs a button. Open it is the full harness: every tool, this
// page's lane, and an off-lane act that stops to ask.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { JarvisChatPane, type JarvisChatPaneProps } from "./JarvisChatPane";
import { purposeById } from "@/lib/jarvis-chat/purposes";
import "./jarvis-chat.css";

export function JarvisChatDock({ label, ...pane }: JarvisChatPaneProps & { label?: string }) {
  const [open, setOpen] = useState(false);
  const purpose = purposeById(pane.purpose);
  return (
    <div className="jcp-dock" data-open={open || undefined}>
      <button
        type="button"
        className="jcp-dock-tab"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{ ["--jcp-accent" as string]: pane.accent ?? "#47e8ff" }}
      >
        {open ? "Hide" : (label ?? `Ask Jarvis — ${purpose.title.toLowerCase()}`)}
      </button>
      {/* shell={false}: the dock already draws the box in its own CSS
          (.jcp-dock-pane), so the pane must not draw a second one. */}
      {open && <JarvisChatPane {...pane} shell={false} className={`jcp-dock-pane ${pane.className ?? ""}`} />}
    </div>
  );
}
