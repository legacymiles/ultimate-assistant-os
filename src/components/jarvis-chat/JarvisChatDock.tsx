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
import { njChat } from "@/lib/fonts";
import "./jarvis-chat.css";

export function JarvisChatDock({ label, ...pane }: Omit<JarvisChatPaneProps, "onHide"> & { label?: string }) {
  const [open, setOpen] = useState(false);
  const purpose = purposeById(pane.purpose);
  return (
    <div className="jcp-dock" data-open={open || undefined}>
      {open ? (
        <JarvisChatPane {...pane} onHide={() => setOpen(false)} className={`jcp-dock-pane ${pane.className ?? ""}`} />
      ) : (
        <button type="button" className={`jv-open ${njChat.variable}`} onClick={() => setOpen(true)} aria-expanded={false}>
          {label ?? `Ask Jarvis: ${purpose.title.toLowerCase()}`}
        </button>
      )}
    </div>
  );
}
