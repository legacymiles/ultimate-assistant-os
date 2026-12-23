"use client";

// ---------------------------------------------------------------------------
// Toolbox — the home page it never had.
//
// The Toolbox was nine rail entries and no front door: to learn what Jarvis had,
// the owner had to open nine tabs and remember. So this is the door — one page
// that says, in numbers read off the real machine, what is here right now, and
// gets to any of it in one press.
//
// It obeys the Obvious Features Law literally. Every tile is an icon AND a word
// AND a line saying what the thing does AND, where there is one, a live count.
// Nothing is behind a hover, nothing is an unlabelled glyph, and every section
// of the Toolbox is one click from here — which is what "two clicks maximum"
// means when the thing you are two clicks from is any tool you own.
//
// The counts come from the same places the Router reads: the disk, the bridge,
// the key catalog, the app catalog. None of them is a number anybody typed.
// ---------------------------------------------------------------------------

import { useMemo } from "react";

import { Icon } from "../icons";
import "../jarvis/router/router.css";
import { readAll, summarise, describeArmory } from "@/lib/armory/catalog";
import type { BridgeCapabilities } from "@/lib/new-jarvis/bridge";
import { groupedChatModels } from "@/lib/new-jarvis/chatModels";
import { ago, families, size, totals } from "@/lib/new-jarvis/inventory";
import { useInventory } from "@/lib/new-jarvis/useInventory";
import { hubProjects } from "@/lib/studio/plugins";

/** One tile. `id` is the tab it opens; `stat` is read, never written by hand. */
interface Tile {
  id: string;
  label: string;
  line: string;
  icon: keyof typeof Icon;
  stat?: string;
}

export function ToolboxHome({
  envKeys,
  capabilities,
  bridgeUp,
  go,
}: {
  /** Which key NAMES are set, from /api/jarvis/armory. null until it answers. */
  envKeys: Record<string, boolean> | null;
  capabilities: Partial<BridgeCapabilities>;
  bridgeUp: boolean;
  go: (id: string) => void;
}) {
  const inv = useInventory(true);
  const all = useMemo(() => families(inv.scan), [inv.scan]);
  const sum = useMemo(() => totals(all), [all]);

  const armory = useMemo(
    () =>
      envKeys
        ? summarise(readAll({ keys: envKeys, bridge: capabilities as Record<string, boolean>, bridgeUp }))
        : null,
    [envKeys, capabilities, bridgeUp],
  );

  // Free vs paid at a glance, counted off the chat's own list. "Free" is free
  // TO THE OWNER: their own card, or a plan they already pay for.
  const brains = useMemo(() => {
    const groups = groupedChatModels(false);
    const isFree = (route: string) => route === "local" || route === "subscription";
    return {
      all: groups.reduce((n, g) => n + g.items.length, 0),
      free: groups.filter((g) => isFree(g.route)).reduce((n, g) => n + g.items.length, 0),
    };
  }, []);
  const apps = useMemo(() => hubProjects().length, []);

  const tiles: Tile[] = [
    {
      id: "router",
      label: "Router",
      line: "Every model downloaded on your PC, every brain the chat can use, and what each call costs.",
      icon: "Target",
      stat: sum.models ? `${sum.models} models · ${size(sum.bytes)}` : "scan your PC",
    },
    {
      id: "skills",
      label: "Skills",
      line: "The instructions Jarvis follows, on every device at once.",
      icon: "Sparkles",
    },
    {
      id: "tools",
      label: "Connections",
      line: "What Jarvis can reach — keys, this PC, and the accounts you have linked.",
      icon: "Link",
      stat: armory ? `${armory.live} of ${armory.total} working` : undefined,
    },
    {
      id: "passwords",
      label: "Passwords",
      line: "Your sign-ins, sealed with two salts so no server alone can open them.",
      icon: "Key",
    },
    {
      id: "forms",
      label: "Forms",
      line: "Applications the browser extension filled in, and the facts it caught doing it.",
      icon: "File",
    },
    {
      id: "calls",
      label: "Calls",
      line: "Jarvis ringing your phone when something needs you.",
      icon: "Bell",
    },
    {
      id: "timeline",
      label: "Timeline",
      line: "Every app here and every change ever shipped to it.",
      icon: "Flag",
      stat: `${apps} apps`,
    },
    {
      id: "plugins",
      label: "Apps",
      line: "The whole catalog, as cards you can open.",
      icon: "Launch",
    },
    {
      id: "settings",
      label: "Settings",
      line: "Voice, camera, notifications and what Jarvis may do without asking.",
      icon: "Settings",
    },
  ];

  return (
    <div className="rt" data-rail="toolbox">
      <header className="rt-head">
        <h1 className="rt-title">Toolbox</h1>
        <p className="rt-sub">
          Everything Jarvis has to work with. The numbers below are read off this machine while you are looking at them —
          install something and it appears, delete something and it goes.
        </p>

        <dl className="rt-facts mt-6" data-standout="Four live counts of what this machine actually has">
          <div className="rt-fact">
            <dt>Models on this PC</dt>
            <dd>
              {sum.models || "—"} <small>{sum.bytes ? `${size(sum.bytes)} · all free` : "nothing scanned"}</small>
            </dd>
          </div>
          <div className="rt-fact">
            <dt>Brains you can pick</dt>
            <dd>
              {brains.all} <small>{brains.free} of them free</small>
            </dd>
          </div>
          <div className="rt-fact">
            <dt>Connections working</dt>
            <dd>
              {armory ? armory.live : "—"} <small>{armory ? `of ${armory.total}` : "reading"}</small>
            </dd>
          </div>
          <div className="rt-fact">
            <dt>This PC</dt>
            <dd>
              {bridgeUp ? (
                <span className="rt-pill" data-tone="live">
                  connected
                </span>
              ) : (
                <span className="rt-pill" data-tone="off">
                  not connected
                </span>
              )}
            </dd>
          </div>
        </dl>

        {/* Only when it says more than the tile above already does: repeating
            "21 of 34 working" under a tile reading 21 of 34 is noise. */}
        {armory && (armory.partial > 0 || armory.needsPc > 0) && <p className="rt-note">{describeArmory(armory)}</p>}

        {inv.scan && !inv.live && (
          <p className="rt-note">
            The model count is {inv.from || inv.scan.machine} as it was {ago(inv.scan.scannedAt)}. Open Jarvis on that PC
            for a live read.
          </p>
        )}

        {/* The Feature Rail: every section of the Toolbox, named, with what it
            does and what is in it. This IS the page. */}
        <nav className="rt-rail" aria-label="Toolbox sections">
          {tiles.map((t) => {
            const I = Icon[t.icon];
            return (
              <button key={t.id} type="button" className="rt-railitem" onClick={() => go(t.id)}>
                <I width={20} height={20} />
                <span>
                  <b>{t.label}</b>
                  <small>{t.line}</small>
                  {t.stat && (
                    <small style={{ marginTop: "0.3rem" }}>{t.stat}</small>
                  )}
                </span>
              </button>
            );
          })}
        </nav>
      </header>

      <div className="rt-body">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="rt-btn" data-primary onClick={() => go("router")}>
            <Icon.Database width={17} height={17} />
            See what you have downloaded
          </button>
          <span className="rt-meta">
            {inv.live
              ? `Read from ${inv.from} just now.`
              : inv.why || "Connect this PC and the counts fill in by themselves."}
          </span>
        </div>
      </div>
    </div>
  );
}
