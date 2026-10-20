"use client";

// Shown whenever the worker isn't calling in. One command on the VPS sets it
// up for good: it finds the token the memory connector already has, checks
// Claude Code, and makes the worker start and restart by itself.

import { useState } from "react";
import { Icon } from "../../icons";
import type { UseAgents } from "@/lib/new-jarvis/useAgents";
import { ago } from "./Orbit";

const SETUP = "git pull; npm run agents:setup";

export function WorkerSetup({ api }: { api: UseAgents }) {
  const seen = api.doc.worker;
  const [open, setOpen] = useState(!seen);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (v: string) => {
    void navigator.clipboard?.writeText(v).then(() => {
      setCopied(v);
      window.setTimeout(() => setCopied(null), 1800);
    });
  };

  return (
    <section className="shrink-0 border-b border-line bg-[color-mix(in_oklab,var(--ag-need)_5%,var(--color-panel))]" data-tone="need">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2 text-left" aria-expanded={open}>
        <Icon.Server width={13} height={13} className="text-[var(--ag-need)]" aria-hidden />
        <span className="text-[12px] font-semibold text-ink">{seen ? "Your worker went quiet" : "Connect your VPS — one command"}</span>
        <span className="truncate text-[11px] text-ink-muted">
          {seen
            ? `${seen.name} last called in ${ago(seen.at, api.now)}. Agents wait (nothing is lost) until it's back.`
            : "Agents run on your VPS with your Claude Code subscription — nothing paid twice."}
        </span>
        <Icon.Chevron width={12} height={12} className={`ml-auto shrink-0 text-ink-faint transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="grid gap-3 border-t border-line-soft px-3 py-3 md:grid-cols-[1.2fr_1fr]">
          <ol className="space-y-2 text-[11.5px] leading-relaxed text-ink-muted">
            <li>
              <span className="font-semibold text-ink">1.</span> On the VPS, open PowerShell in your hub folder (the same one skill-sync runs in).
            </li>
            <li>
              <span className="font-semibold text-ink">2.</span> Paste this and press Enter:
              <span className="mt-1 flex items-center gap-1.5">
                <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-canvas px-2 py-1.5 font-mono text-[11.5px] text-ink">{SETUP}</code>
                <button type="button" className="ag-btn" onClick={() => copy(SETUP)}>
                  {copied === SETUP ? <Icon.Check width={12} height={12} /> : <Icon.Copy width={12} height={12} />}
                  {copied === SETUP ? "Copied" : "Copy"}
                </button>
              </span>
            </li>
            <li>
              <span className="font-semibold text-ink">3.</span> This bar turns into a green pulse within a few seconds. That&apos;s it — it restarts itself every 5 minutes if it ever
              stops, and after a reboot once you sign in.
            </li>
          </ol>
          <div className="space-y-1.5 rounded-lg border border-line-soft bg-panel-2/40 p-2.5 text-[10.5px] leading-relaxed text-ink-faint">
            <p>
              <span className="text-ink-muted">It finds your token by itself</span> in the jarvis-memory connector that machine already has. No connector?
              Run <span className="font-mono text-ink-muted">npm run agents:setup -- --token &lt;JARVIS_MCP_TOKEN&gt;</span>.
            </p>
            <p>
              <span className="text-ink-muted">Claude Code must be signed in</span> on the VPS (run <span className="font-mono">claude</span> once). Keep the
              Windows user signed in — closing Remote Desktop is fine, signing out is not.
            </p>
            <p>
              Check it any time with <span className="font-mono text-ink-muted">npm run agents:status</span>; the log is in{" "}
              <span className="font-mono">~/.jarvis-agents/worker.log</span>.
            </p>
            {seen && !seen.claude && <p className="text-[var(--ag-bad)]">Last time it called in, Claude Code wasn&apos;t found on {seen.name}.</p>}
          </div>
        </div>
      )}
    </section>
  );
}
