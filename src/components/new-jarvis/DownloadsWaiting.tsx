"use client";

// ---------------------------------------------------------------------------
// Downloads waiting for this PC.
//
// A link the phone could not fetch is parked rather than lost (see
// src/lib/social-import/downloadQueue.ts). This is where the owner watches that
// happen: what is waiting, whether the PC is on, and the finished video to
// collect. Every state has a button — a failed download can be tried again and
// an unwanted one dropped, so the list is never a dead end.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { Icon } from "../icons";
import { NumberTicker } from "../ui/number-ticker";
import { statusLine, type QueuedDownload } from "@/lib/social-import/downloadQueue";
import { PLATFORM_LABEL, type Platform } from "@/lib/social-import/platform";

type Job = QueuedDownload & { video?: string | null };

interface Answer {
  jobs: Job[];
  pcOnline: boolean;
}

const POLL_MS = 20_000;

export function DownloadsWaiting() {
  const [state, setState] = useState<Answer | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/social-import/queue", { cache: "no-store" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || "Couldn't read your downloads.");
      setState((await res.json()) as Answer);
      setProblem("");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't read your downloads.");
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  const act = useCallback(
    async (op: "retry" | "forget", id: string) => {
      setBusy(id);
      try {
        await fetch("/api/social-import/queue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op, id }),
        });
        await load();
      } finally {
        setBusy("");
      }
    },
    [load],
  );

  const jobs = state?.jobs ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* The one thing worth seeing from across the room: how many videos are
          still coming, and whether the machine that fetches them is awake. */}
      <div
        data-standout="the count of videos still coming, and whether the PC that fetches them is awake"
        className="flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-1.5 border-b border-line bg-panel px-3 py-3"
      >
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-ink">Downloads</h2>
        <span className="font-mono text-[28px] font-semibold leading-none text-ink" data-num>
          <NumberTicker
            value={jobs.filter((j) => j.state === "queued" || j.state === "running").length}
            data-component="magicui/number-ticker"
            className="tabular-nums text-inherit"
          />
        </span>
        <span className="text-[11px] text-ink-muted">waiting for your PC</span>
        <span className="ml-auto inline-flex items-center gap-1.5 self-center text-[10.5px]">
          <span
            aria-hidden
            className={`h-1.5 w-1.5 rounded-full ${state?.pcOnline ? "animate-pulse bg-brand-2" : "bg-ink-faint"}`}
          />
          <span className={state?.pcOnline ? "text-ink" : "text-ink-muted"}>
            {state?.pcOnline ? "Your PC is on and working through these" : "Your PC is off — they wait"}
          </span>
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {problem ? <p className="px-3 py-3 text-[12px] text-ink-muted">{problem}</p> : null}

        {!problem && jobs.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-ink-muted">
            Nothing waiting. A video your phone can&rsquo;t download lands here and finishes on its own the next time
            your PC is on.
          </p>
        ) : null}

        <ul className="divide-y divide-line">
          {jobs.map((job) => (
            <li key={job.id} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-3 py-2.5">
              <Icon.Film width={13} height={13} className="mt-0.5 shrink-0 text-brand-2" aria-hidden />
              <div className="min-w-[200px] flex-1">
                <p className="truncate text-[12.5px] text-ink">{job.title || job.url}</p>
                <p className="text-[11px] text-ink-muted">
                  <span className="text-ink-faint">{PLATFORM_LABEL[job.platform as Platform] ?? job.platform}</span>
                  {" · "}
                  {statusLine(job, Boolean(state?.pcOnline))}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {job.state === "done" && job.video ? (
                  <a
                    href={job.video}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded border border-line px-2.5 text-[11px] font-semibold text-ink transition hover:bg-elevated"
                  >
                    <Icon.Download width={12} height={12} aria-hidden />
                    Save it
                  </a>
                ) : null}
                {job.state === "failed" ? (
                  <button
                    type="button"
                    onClick={() => void act("retry", job.id)}
                    disabled={busy === job.id}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded border border-line px-2.5 text-[11px] font-semibold text-ink transition hover:bg-elevated disabled:opacity-50"
                  >
                    <Icon.Refresh width={12} height={12} aria-hidden />
                    Try again
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void act("forget", job.id)}
                  disabled={busy === job.id}
                  aria-label={`Forget ${job.title || job.url}`}
                  className="inline-flex min-h-[32px] items-center rounded p-1.5 text-ink-muted transition hover:bg-elevated hover:text-ink disabled:opacity-50"
                >
                  <Icon.Trash width={12} height={12} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
