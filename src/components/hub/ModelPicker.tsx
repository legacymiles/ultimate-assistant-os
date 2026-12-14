"use client";

// ---------------------------------------------------------------------------
// Searchable LLM dropdown for the hub's AI panel. The list is OpenRouter's
// catalogue (/api/ai/models), newest first, with price and whether the model
// can see images — apps that send photos skip a model that can't.
//
// The owner's OWN Claude plan is pinned above that catalogue, from the same one
// list the Jarvis chat's picker uses (new-jarvis/chatModels.ts), because a menu
// of every model in the world that leaves out the one they already pay for is
// the menu that sent every call to OpenRouter. Picking it here costs nothing:
// Jarvis's chats run it on this PC through the local agent, and the background
// work on the server — which cannot reach a bridge on 127.0.0.1 — drops to free
// models rather than quietly billing the card (src/lib/ai/provider.ts).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GLM_FREE, isSubscription, SUBSCRIPTION_MODELS } from "@/lib/new-jarvis/chatModels";
import { Popover } from "../Popover";

export interface ModelOption {
  id: string;
  name: string;
  input: string[];
  promptPrice: number;
  completionPrice: number;
  context: number;
  json: boolean;
}

let shared: Promise<ModelOption[]> | null = null;
function loadModels(): Promise<ModelOption[]> {
  shared ??= fetch("/api/ai/models")
    .then((r) => (r.ok ? r.json() : { models: [] }))
    .then((b: { models?: ModelOption[] }) => b.models ?? [])
    .catch(() => {
      shared = null;
      return [];
    });
  return shared;
}

const price = (n: number) => (n === 0 ? "free" : n < 1 ? `$${n.toFixed(2)}` : `$${n.toFixed(n < 10 ? 1 : 0)}`);

/**
 * The owner's own plan, in the shape this dropdown already renders.
 *
 * Built from SUBSCRIPTION_MODELS so there is ONE list of what their plan can
 * run: add a Claude there and it appears in the Jarvis chat and here, with no
 * second edit to forget.
 */
const PLAN_OPTIONS: ModelOption[] = SUBSCRIPTION_MODELS.map((m) => ({
  id: m.id,
  name: m.label,
  input: m.reads.filter((r) => r !== "text"),
  promptPrice: 0,
  completionPrice: 0,
  // Claude's window today. Only ever used to sort and inform, never to route.
  context: 200_000,
  json: true,
}));

/** Free picks the owner wants on top, whatever the live list's order. */
const FREE_PINS: ModelOption[] = [
  { id: GLM_FREE, name: "Z.ai: GLM 5.3 (free)", input: [], promptPrice: 0, completionPrice: 0, context: 1_048_576, json: true },
];

export function ModelPicker({
  label,
  value,
  onChange,
  emptyLabel,
}: {
  label: string;
  value: string | null;
  onChange: (id: string | null) => void;
  /** Shown for null; omit to make null unpickable. */
  emptyLabel?: string;
}) {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    void loadModels().then(setModels);
  }, []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const match = (m: ModelOption, extra = "") => words.every((w) => `${m.id} ${m.name} ${extra}`.toLowerCase().includes(w));
    // Searchable by what the owner would actually type, not only by model id.
    const plan = PLAN_OPTIONS.filter((m) => match(m, "my plan subscription claude code free"));
    const pins = FREE_PINS.filter((m) => match(m, "free"));
    const rest = models.filter((m) => !FREE_PINS.some((p) => p.id === m.id) && match(m));
    return [...plan, ...pins, ...rest.slice(0, 150)];
  }, [models, q]);
  const current = [...PLAN_OPTIONS, ...FREE_PINS, ...models].find((m) => m.id === value);

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
      <span className="shrink-0 text-[11px] text-ink-muted">{label}</span>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="min-w-0 max-w-[250px] flex-1 truncate rounded-md border border-line px-2 py-1 text-left text-[11px] text-ink hover:border-brand"
        title={value ?? emptyLabel}
      >
        {value ? (current?.name.replace(/^[^:]+:\s*/, "") ?? value) : emptyLabel} <span className="text-ink-faint">▾</span>
      </button>
      </div>
      <Popover
        open={open}
        anchor={trigger}
        onClose={close}
        align="end"
        width={340}
        role="listbox"
        label={label}
        className="p-1.5"
      >
        <div>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={models.length ? `Search ${models.length} models… (gpt, gemini, deepseek)` : "Loading models…"}
            className="mb-1 w-full rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-ink outline-none focus:border-brand"
          />
          <ul className="max-h-72 overflow-y-auto text-[11px]" role="listbox">
            {emptyLabel && (
              <li>
                <button type="button" onClick={() => (onChange(null), setOpen(false))} className={`w-full rounded px-2 py-1 text-left hover:bg-panel ${value === null ? "text-brand" : ""}`}>
                  {emptyLabel}
                </button>
              </li>
            )}
            {shown.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={m.id === value}
                  onClick={() => (onChange(m.id), setOpen(false), setQ(""))}
                  className={`grid w-full grid-cols-[1fr_auto] gap-x-2 rounded px-2 py-1 text-left hover:bg-panel ${m.id === value ? "text-brand" : "text-ink"}`}
                >
                  <span className="truncate">{m.name}</span>
                  <span className="text-ink-faint">
                    {isSubscription(m.id) ? "on your plan" : `${price(m.promptPrice)}/${price(m.completionPrice)}`}
                  </span>
                  <span className="truncate font-mono text-[10px] text-ink-faint">{m.id}</span>
                  <span className="text-[10px] text-ink-faint">
                    {m.input.includes("image") ? "sees images" : "text only"}
                    {m.json ? "" : " · no JSON"}
                    {isSubscription(m.id) ? " · runs on this PC" : ""}
                  </span>
                </button>
              </li>
            ))}
            {models.length > 0 && !shown.length && <li className="px-2 py-1 text-ink-faint">No match.</li>}
          </ul>
          <p className="px-2 pt-1 text-[10px] text-ink-faint">Price is $ per million tokens, in/out.</p>
          {isSubscription(value ?? "") && (
            <p className="px-2 pt-1 text-[10px] text-ink-faint">
              Jarvis&rsquo;s chats run this on your own Claude plan through the PC helper. Background work on the server can&rsquo;t reach
              your PC, so it uses free models instead — never your OpenRouter credit.
            </p>
          )}
        </div>
      </Popover>
    </div>
  );
}
