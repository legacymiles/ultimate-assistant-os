"use client";

// ---------------------------------------------------------------------------
// The Chat's model picker: one tap to think with DeepSeek (or anything else on
// OpenRouter) instead of the default, through the owner's own OpenRouter key.
//
// Presets first, each with the one reason to pick it. Under them, a search
// over OpenRouter's whole live list (/api/ai/models), and a box to paste any
// model id. The pick is synced, so the phone and the laptop think alike.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons";
import { Popover } from "../Popover";
import {
  AUTO_MODEL,
  CHAT_MODELS,
  groupedChatModels,
  isModelId,
  localModelsToShow,
  modelLabel,
  type ChatModel,
} from "@/lib/new-jarvis/chatModels";
import { localStatus, type LocalStatus } from "@/lib/new-jarvis/localLlm";

interface Listed {
  id: string;
  name: string;
  input: string[];
  promptPrice: number;
}

const READ_ICON: Record<string, string> = { image: "🖼", audio: "🎧", video: "🎬" };

export function ModelPicker({
  value,
  onChange,
  up = false,
  cloudOnly = false,
  className,
  triggerLabel,
}: {
  value: string;
  onChange: (id: string) => void;
  /** Open the list upward — for a composer docked at the bottom of the page. */
  up?: boolean;
  /** Hide the "my subscription" brains, which only the PC can run (the 24/7 Queue plans on the server). */
  cloudOnly?: boolean;
  /** Replaces the trigger's own look, for a surface with its own style. */
  className?: string;
  /** Words on the trigger instead of the picked model's name. */
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [all, setAll] = useState<Listed[] | null>(null);
  // Whether the models on the owner's own graphics card can be reached from
  // THIS tab. Probed when the menu opens rather than on mount: it is a request
  // to 127.0.0.1 that fails on every device except the owner's PC, and doing it
  // on mount would fail on every page load on their phone for nothing.
  const [local, setLocal] = useState<LocalStatus | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open || all) return;
    fetch("/api/ai/models")
      .then((r) => (r.ok ? r.json() : { models: [] }))
      .then((d: { models?: Listed[] }) => setAll(d.models ?? []))
      .catch(() => setAll([]));
  }, [open, all]);

  useEffect(() => {
    // `cloudOnly` already hides the group, so there is nothing to report on.
    if (!open || cloudOnly || local) return;
    let live = true;
    localStatus().then((s) => {
      if (live) setLocal(s);
    });
    return () => {
      live = false;
    };
  }, [open, cloudOnly, local]);

  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t || !all) return [];
    return all.filter((m) => m.id.toLowerCase().includes(t) || m.name.toLowerCase().includes(t)).slice(0, 12);
  }, [q, all]);

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    setQ("");
  };

  const typedId = q.trim();

  /** One row, shared by both groups: a cloud brain or a local agent. */
  const option = (m: ChatModel) => (
    <li key={m.id || "auto"}>
      <button
        type="button"
        onClick={() => pick(m.id)}
        className={`flex w-full items-center gap-2 rounded min-h-11 px-2 py-1.5 text-left transition hover:bg-elevated ${value === m.id ? "bg-elevated" : ""}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] text-ink">{m.label}</span>
          <span className="block text-[15px] text-ink-muted">{m.why}</span>
        </span>
        <span className="shrink-0 text-[15px]" aria-label={`Reads ${m.reads.join(", ")}`}>
          {m.reads.filter((r) => r !== "text").map((r) => READ_ICON[r]).join(" ")}
        </span>
        {value === m.id && <Icon.Check width={12} height={12} className="shrink-0 text-brand" aria-hidden />}
      </button>
    </li>
  );

  return (
    <div className="order-1 shrink-0">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        title="Which model Jarvis thinks with"
        data-picked={value ? "true" : undefined}
        className={
          className ??
          `inline-flex max-w-[170px] items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition ${
            value ? "bg-brand-2/15 text-ink" : "text-ink-muted hover:bg-elevated hover:text-ink"
          }`
        }
      >
        <Icon.Sparkles width={11} height={11} aria-hidden />
        <span className="truncate">{triggerLabel ?? modelLabel(value)}</span>
        <Icon.Chevron width={10} height={10} className="rotate-90 opacity-60" aria-hidden />
      </button>

      <Popover
        open={open}
        anchor={trigger}
        onClose={close}
        placement={up ? "up" : "auto"}
        width={360}
        role="listbox"
        label="Which model Jarvis thinks with"
        className="p-1.5"
      >
        <div>
          {/* Grouped by WHO PAYS: the owner's own Claude plan, the same Claude
              on the API, then everything else. The plan and API groups carry the
              same models in the same order, so the row above and the row below
              are one model on two bills. */}
          <div className="max-h-[22rem] overflow-y-auto">
            {/* The router first: it is what the chat runs on unless they choose. */}
            <ul className="mb-1 border-b border-line-soft pb-1">{option(AUTO_MODEL)}</ul>
            {groupedChatModels(cloudOnly).map((g) => (
              <div key={g.route} className="mb-1 border-b border-line-soft pb-1 last:mb-0 last:border-0 last:pb-0">
                <div className="flex items-baseline gap-1.5 px-2 pb-0.5 pt-0.5">
                  <p className="text-[15px] font-medium text-ink-faint">{g.title}</p>
                  {/* Whether the owner's GPU is actually answering, said before
                      they pick rather than after they wait. `null` means the
                      probe has not come back; it shows nothing rather than
                      guessing, because a wrong "ready" is worse than silence. */}
                  {g.route === "local" && local && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-px text-[15px] ${
                        local.reachable ? "bg-brand-2/15 text-brand-2" : "bg-elevated text-ink-faint"
                      }`}
                    >
                      {local.reachable
                        ? local.models.some((m) => m.loaded)
                          ? `ready · ${local.models.find((m) => m.loaded)!.id.split("-").slice(0, 2).join(" ")}`
                          : "Bionic open · nothing loaded yet"
                        : "PC not answering"}
                    </span>
                  )}
                </div>
                {g.note && <p className="px-2 pb-1 text-[15px] leading-snug text-ink-faint">{g.note}</p>}
                {/* The local group is the one list that is not fixed: the owner
                    installs and removes GGUFs in Bionic whenever they like, so
                    what it holds right now is added to the curated two. Before
                    the probe answers this is just `g.items`, which is why the
                    menu is never empty while it waits. */}
                <ul>{(g.route === "local" ? localModelsToShow(local?.models ?? []) : g.items).filter((m) => m.id !== AUTO_MODEL.id).map(option)}</ul>
              </div>
            ))}
          </div>
          <div className="mt-1 border-t border-line-soft px-1 pt-1.5">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isModelId(typedId)) pick(typedId);
              }}
              placeholder="Search every OpenRouter model, or paste an id…"
              aria-label="Search models"
              className="w-full rounded border border-line bg-canvas min-h-11 px-3 py-1 text-[15px] text-ink outline-none placeholder:text-ink-faint focus:border-brand-2"
            />
            {q && (
              <ul className="mt-1 max-h-56 overflow-y-auto">
                {all === null && <li className="px-2 py-1 text-[15px] text-ink-faint">Loading the list…</li>}
                {found.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => pick(m.id)} className="flex w-full items-center gap-2 rounded min-h-11 px-2 py-1 text-left hover:bg-elevated">
                      <span className="min-w-0 flex-1 truncate text-[15px] text-ink">{m.name}</span>
                      <span className="shrink-0 text-[15px]">{m.input.filter((r) => r !== "text").map((r) => READ_ICON[r] ?? "").join("")}</span>
                      <span className="shrink-0 font-mono text-[15px] text-ink-faint">{m.promptPrice ? `$${m.promptPrice.toFixed(2)}/M` : "free"}</span>
                    </button>
                  </li>
                ))}
                {all && !found.length && isModelId(typedId) && (
                  <li>
                    <button type="button" onClick={() => pick(typedId)} className="w-full rounded min-h-11 px-2 py-1 text-left text-[15px] text-brand hover:bg-elevated">
                      Use “{typedId}”
                    </button>
                  </li>
                )}
                {all && !found.length && !isModelId(typedId) && <li className="px-2 py-1 text-[15px] text-ink-faint">No match.</li>}
              </ul>
            )}
            {value && !CHAT_MODELS.some((m) => m.id === value) && (
              <p className="px-1 pt-1 text-[15px] text-ink-muted">
                Using <span className="font-mono text-ink">{value}</span> ·{" "}
                <button type="button" className="text-brand hover:underline" onClick={() => pick(AUTO_MODEL.id)}>
                  back to Auto
                </button>
              </p>
            )}
          </div>
        </div>
      </Popover>
    </div>
  );
}
