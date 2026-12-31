"use client";

// ---------------------------------------------------------------------------
// Toolbox › Router — everything Jarvis thinks and makes things with.
//
// It used to be one page about money: which cloud model got a call and what it
// cost. That answered a question nobody was asking first. The owner's question
// is "what have I actually got" — the models downloaded on their own machine,
// the brains they can pick in the chat, the tools this PC can reach — and the
// spend is the fourth of those, not the first.
//
// So: four faces behind one Feature Rail, each named with a word and a line.
//
//   On this PC    the real disk — image, video, music and chat models
//   Brains        the same list the chat's model menu offers, plus the ladder
//   Tools in use  CLIs, MCP servers, generators, what the PC lets Jarvis do
//   Spend         the ledger
//
// THE RULE THAT HOLDS ALL FOUR: nothing on this page is a list somebody typed.
// Every row comes from the disk, the bridge, the ledger or the one shared model
// catalog, so a model deleted from the laptop leaves the page by itself — which
// is the sentence the owner used when they asked for this.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { ToolsTab } from "../ToolsTab";
import { Storage } from "./Storage";
import { Icon } from "../../icons";
import { Brains } from "./Brains";
import { Models } from "./Models";
import { PickOrder } from "./PickOrder";
import { SetModels } from "./SetModels";
import { Spend, useRouterSpend, type RouterSettings } from "./Spend";
import { ToolsNow } from "./ToolsNow";
import "./router.css";
import type { BridgeCapabilities } from "@/lib/new-jarvis/bridge";
import { scannedTools } from "@/lib/jarvis/toolUsage";
import { groupedChatModels, localModelsToShow } from "@/lib/new-jarvis/chatModels";
import { ago, families, size, totals } from "@/lib/new-jarvis/inventory";
import { storageView } from "@/lib/new-jarvis/storage";
import { localStatus, type LocalStatus } from "@/lib/new-jarvis/localLlm";
import { useInventory } from "@/lib/new-jarvis/useInventory";

type Face = "models" | "storage" | "brains" | "usage" | "tools" | "spend";

export function RouterTab({
  capabilities = {},
  bridgeUp = false,
}: {
  capabilities?: Partial<BridgeCapabilities>;
  bridgeUp?: boolean;
}) {
  const [face, setFace] = useState<Face>("models");
  // Collapsed to one line by default so the rail stays above the fold on a
  // phone; one press opens every card. The strip itself is never hidden — the
  // point of it is that these picks were invisible.
  const [setOpen, setSetOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const { report, settings, setSettings, error, setError, load } = useRouterSpend();
  // The scan runs whatever face is open: the counts on the rail are the reason
  // to press a face, so they cannot wait until after it is pressed.
  const inv = useInventory(true);
  const [local, setLocal] = useState<LocalStatus | null>(null);

  useEffect(() => {
    let alive = true;
    void localStatus().then((s) => {
      if (alive) setLocal(s);
    });
    return () => {
      alive = false;
    };
  }, [bridgeUp]);

  const setRouter = useCallback(
    async (on: boolean) => {
      setSaving(true);
      // Optimistic, then corrected by what the server actually stored: this
      // switch changes where every call in the hub goes, so the page must end up
      // showing the saved value rather than the clicked one.
      setSettings((s: RouterSettings | null) => (s ? { ...s, router: on } : s));
      try {
        const res = await fetch("/api/ai/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ router: on }),
        });
        const body = (await res.json()) as { settings?: RouterSettings; error?: string };
        if (!res.ok) throw new Error(body.error ?? `Could not save (${res.status}).`);
        if (body.settings) setSettings(body.settings);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save the router switch.");
        load();
      } finally {
        setSaving(false);
      }
    },
    [load, setError, setSettings],
  );

  const all = families(inv.scan);
  const sum = totals(all);
  // The whole disk, for the rail's count. The same arithmetic the chart does,
  // from the same scan, so the two can never disagree.
  const store = storageView(all, inv.media);
  // Counted off the one shared catalog rather than added up by hand, so the
  // number on the rail is the number of rows behind it.
  const brains = groupedChatModels(false).reduce(
    (n, g) => n + (g.route === "local" ? localModelsToShow(local?.models ?? []).length : g.items.length),
    0,
  );

  // How many model/service rows the scan found. Read once: the file is
  // generated at build time and cannot change while the page is open.
  const usage = scannedTools().tools.length;

  const FACES: { id: Face; label: string; line: string; icon: keyof typeof Icon; count?: string }[] = [
    {
      id: "models",
      label: "On this PC",
      line: "Every picture, video, music and chat model you have downloaded.",
      icon: "Database",
      count: sum.models ? `${sum.models} · ${size(sum.bytes)}` : undefined,
    },
    {
      // The owner's question, in their words: "I want to see where my storage
      // is going." It sits second because it is the answer to a question about
      // the whole machine, and the list above it is the answer about one model.
      id: "storage",
      label: "Where it all goes",
      line: "Every model, render and song as one circle you can press into.",
      icon: "Aperture",
      count: store.total ? size(store.total) : undefined,
    },
    {
      id: "brains",
      label: "Brains",
      line: "Every LLM the chat can think with, and which one takes a call.",
      icon: "Bot",
      count: `${brains}`,
    },
    {
      // Moved here from Connections › Models on 2026-12-23. The owner asked
      // what all those routers were doing in a tab about connections, which
      // was the right question: this answers "which model does this job", and
      // every other face here answers a question of the same kind.
      id: "usage",
      label: "Which model does what",
      line: "Every model and service the apps call, read out of the code itself.",
      icon: "Network",
      count: usage ? `${usage}` : undefined,
    },
    {
      id: "tools",
      label: "Tools in use",
      line: "gflow and the other helpers running now, plus command-line tools and MCP servers.",
      icon: "Toolbox",
    },
    {
      id: "spend",
      label: "Spend",
      line: "What the paid models cost today, and anything refusing.",
      icon: "Cash",
    },
  ];

  return (
    <div className="rt" data-rail="router">
      <header className="rt-head">
        {/* Title on the left, the state of the reading and the one action on
            the right. The deck wraps at about 60 characters, which left the
            right half of a 1440px hero empty with nothing designed into it. */}
        <div className="rt-headrow">
          <div className="rt-headtext">
            <h1 className="rt-title">Router</h1>
            <p className="rt-sub">
              What Jarvis has to work with, read from the machine itself. Delete a model and it leaves this page by
              itself — nothing here is a list anybody typed in.
            </p>
          </div>

          <div className="rt-headside">
            {/* The as-of stamp. On a phone this is the whole truth of the
                page: the laptop is somewhere else, so every number here is a
                remembered one, and saying WHEN and WHOSE is the difference
                between a stale page and an honest one. It is a band on a
                phone, not a line above the fold that scrolls away, and the
                words say live-or-remembered on their own — the dot only
                agrees with them. */}
            <p className="rt-fresh" data-live={inv.live || undefined} role="status">
              <span className="rt-dot" data-live={inv.live || undefined} aria-hidden="true" />
              {inv.at ? (
                inv.live ? (
                  <>
                    Reading {inv.from || "this PC"} now
                  </>
                ) : (
                  <>
                    As of {ago(inv.at)}
                    {inv.from && <> on {inv.from}</>} · not reading it now
                  </>
                )
              ) : (
                <>Nothing read from this machine yet</>
              )}
            </p>
            {/* The page's one primary action, where the eye lands first. */}
            <button
              type="button"
              className="rt-btn"
              data-primary
              onClick={() => {
                inv.refresh();
                load();
              }}
            >
              <Icon.Refresh width={17} height={17} />
              Read this machine again
            </button>
            <span className="rt-meta">
              {inv.live
                ? "Re-reads the disk every 20 seconds while this page is open."
                : "Open Jarvis on your PC for a live read."}
            </span>
          </div>
        </div>

        {/* The order each job picks in, first of all: the owner's question is
            "are you about to pick the wrong model first", and this answers it
            for voice, pictures, video, reading, app calls, chat and music. */}
        <PickOrder installed={all} scanned={Boolean(inv.scan)} />

        {/* What is SET, before what is available. These are the picks every app
            inherits without choosing — the ones the owner could not see. */}
        <SetModels
          picked={settings?.model ?? ""}
          routing={Boolean(settings?.router)}
          fallbacks={settings?.fallbackModels}
          open={setOpen}
          onToggle={() => setSetOpen((v) => !v)}
        />

        {/* The Feature Rail: what this page can do, as words rather than icons. */}
        <nav className="rt-rail" aria-label="Router sections">
          {FACES.map((f) => {
            const I = Icon[f.icon];
            return (
              <button
                key={f.id}
                type="button"
                className="rt-railitem"
                data-on={face === f.id || undefined}
                aria-current={face === f.id ? "page" : undefined}
                onClick={() => setFace(f.id)}
              >
                <I width={20} height={20} />
                <span>
                  <b>
                    {f.label}
                    {f.count && <em>{f.count}</em>}
                  </b>
                  <small>{f.line}</small>
                </span>
              </button>
            );
          })}
        </nav>
      </header>

      <div className="rt-body">
        {face === "models" && (
          <Models
            scan={inv.scan}
            live={inv.live}
            from={inv.from}
            loading={inv.loading}
            why={inv.why}
            moved={inv.moved}
            onRefresh={inv.refresh}
            loadedIds={(local?.models ?? []).filter((m) => m.loaded).map((m) => m.id)}
          />
        )}
        {face === "storage" && <Storage scan={inv.scan} media={inv.media} live={inv.live} />}

        {face === "brains" && (
          <Brains
            installed={local?.models ?? []}
            bionicWhy={local && !local.reachable ? (local.why ?? "") : ""}
            picked={settings?.model ?? ""}
            routing={Boolean(settings?.router)}
          />
        )}
        {/* Its own dense table, kept exactly as it was in Connections: the
            owner asked for it moved, not redesigned, and its editing — what a
            tool is FOR, settled or on trial — still works here. */}
        {face === "usage" && (
          <section className="rt-panel" style={{ padding: 0, overflow: "hidden" }}>
            <ToolsTab />
          </section>
        )}
        {face === "tools" && <ToolsNow scan={inv.scan} capabilities={capabilities} bridgeUp={bridgeUp} />}
        {face === "spend" && (
          <Spend report={report} settings={settings} error={error} onSetRouter={(on) => void setRouter(on)} saving={saving} />
        )}

      </div>
    </div>
  );
}
