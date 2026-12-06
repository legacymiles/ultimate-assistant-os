"use client";

import { useCallback, useEffect, useState } from "react";
import { BorderBeam } from "@/components/magicui/border-beam";

/**
 * Reverse Engineer Anything Studio runs on the owner's PC (it needs the local Chrome, ffmpeg and a
 * process per generated app), so this page is its door: it asks the PC whether the Studio is up,
 * opens it when it is, and shows the one command that starts it when it is not.
 * Source: github.com/legacymiles/reverse-engineer-anything-studio (C:\dev\reverse-engineer-anything-studio).
 */

const STUDIO_URL = "http://localhost:4780";
const START_COMMAND = "cd C:\\dev\\reverse-engineer-anything-studio; npm start";

type Probe = "checking" | "running" | "stopped";

const STAGES: { name: string; agent: string; does: string }[] = [
  { name: "Intake", agent: "Tools", does: "ffmpeg cuts recordings at each screen change, a local Chrome captures sites at three widths, ZIPs are unpacked and never run" },
  { name: "Read", agent: "Vision + Video", does: "Screenshots and frames become layout, components, colours and the clicks between screens" },
  { name: "Report", agent: "Investigation", does: "Every finding graded confirmed, inferred or assumed, with the frame or file behind it" },
  { name: "Plan", agent: "Architecture", does: "Pages, tables, API routes and the test scenarios, before any code" },
  { name: "Build", agent: "Coding", does: "Real project files written and edited one at a time, then launched on its own port" },
  { name: "Prove", agent: "Testing", does: "A real browser runs every scenario; failures go back to Coding until they pass" },
];

const INPUTS: { what: string; becomes: string }[] = [
  { what: "Screenshots", becomes: "pages, responsive widths or states" },
  { what: "Screen recordings", becomes: "timestamped frames and what changed" },
  { what: "Web addresses", becomes: "colours, fonts, spacing, network calls" },
  { what: "ZIPs and source", becomes: "stack, routes and components mapped" },
];

export function StudioLauncher() {
  const [probe, setProbe] = useState<Probe>("checking");
  const [copied, setCopied] = useState(false);

  const check = useCallback(async () => {
    setProbe("checking");
    try {
      const res = await fetch(`${STUDIO_URL}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(2500) });
      const body = (await res.json()) as { ok?: boolean; app?: string };
      setProbe(body.ok ? "running" : "stopped");
    } catch {
      setProbe("stopped");
    }
  }, []);

  useEffect(() => {
    void check();
    // Picks the Studio up by itself once it has been started, so nobody has to press anything twice.
    const t = setInterval(() => { if (document.visibilityState === "visible") void check(); }, 8000);
    return () => clearInterval(t);
  }, [check]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(START_COMMAND);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const running = probe === "running";

  return (
    <main className="min-h-dvh bg-[#07090c] text-[#e8edf1]">
      <div className="mx-auto w-full max-w-[1180px] px-5 pt-16 pb-20 sm:px-8 lg:pt-24">
        <p className="font-mono text-[11px] tracking-[0.12em] text-[#8b97a4] uppercase">Apps · runs on your PC</p>
        <div className="mt-4 grid gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-6">
            <h1 className="text-[clamp(32px,4.4vw,52px)] leading-[1.04] font-semibold tracking-[-0.02em] text-white">
              Reverse Engineer Anything Studio
            </h1>
            <p className="mt-5 max-w-[52ch] text-[16px] leading-relaxed text-[#a3afbb]">
              Drop in screenshots, a screen recording, a web address or a source ZIP and say what you want. Six agents work out how
              it is made and build a working app, which is launched and tested in a real browser before it is called done.
            </p>
            <ul className="mt-8 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {INPUTS.map((i) => (
                <li key={i.what} className="border-l-2 border-[#c8f542]/60 pl-3">
                  <p className="text-[14px] font-semibold text-white">{i.what}</p>
                  <p className="text-[13px] text-[#8b97a4]">{i.becomes}</p>
                </li>
              ))}
            </ul>
          </div>

          {/* The door: live status of the Studio on this PC, and the way in. */}
          <section
            aria-label="Open the Studio"
            data-component="@magicui/border-beam"
            className="relative overflow-hidden rounded-2xl border border-white/10 bg-[linear-gradient(160deg,#121821,#0b0f14)] p-6 sm:p-7 lg:col-span-6"
          >
            {running && <BorderBeam size={140} duration={7} colorFrom="#c8f542" colorTo="#7fd6ff" borderWidth={1.5} />}
            <div className="flex items-center gap-2.5">
              <span
                className={
                  "inline-flex h-2.5 w-2.5 rounded-full " +
                  (running ? "bg-[#c8f542] shadow-[0_0_12px_#c8f542]" : probe === "checking" ? "animate-pulse bg-[#7fd6ff]" : "bg-[#ffbb55]")
                }
                aria-hidden
              />
              <p className="text-[14px] font-semibold text-white" role="status" aria-live="polite">
                {running ? "Running on this PC" : probe === "checking" ? "Looking for the Studio on this PC…" : "Not running on this PC"}
              </p>
            </div>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[#a3afbb]">
              {running
                ? "Your projects, the live preview of each generated app and its test results are all inside."
                : "It runs on your own computer because it needs Chrome, ffmpeg and a process for every app it builds. Start it with one command, and this page notices by itself."}
            </p>

            {running ? (
              <a
                href={STUDIO_URL}
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#c8f542] px-5 text-[15px] font-semibold text-[#0c1400] transition hover:-translate-y-px hover:bg-[#d6ff58] active:translate-y-0 sm:w-auto"
              >
                Open the Studio
              </a>
            ) : (
              <div className="mt-6">
                <p className="text-[12.5px] font-medium text-[#8b97a4]">In PowerShell on this PC:</p>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <code className="flex min-h-12 flex-1 items-center overflow-x-auto rounded-xl border border-white/10 bg-black/40 px-4 font-mono text-[12.5px] whitespace-nowrap text-[#e8edf1]">
                    {START_COMMAND}
                  </code>
                  <button
                    type="button"
                    onClick={copy}
                    className="min-h-12 rounded-xl border border-white/15 bg-white/[0.06] px-5 text-[14px] font-semibold text-white transition hover:bg-white/[0.1]"
                  >
                    {copied ? "Copied" : "Copy command"}
                  </button>
                </div>
                <button type="button" onClick={() => void check()} className="mt-3 min-h-11 text-[13px] text-[#8b97a4] underline underline-offset-4 hover:text-white">
                  Check again
                </button>
              </div>
            )}
            <p className="mt-6 border-t border-white/10 pt-4 text-[12px] leading-relaxed text-[#8b97a4]">
              Only on the PC it is installed on. Built on REA, Screenshot to Code and Shot2Code (all MIT). Source:{" "}
              <a className="underline underline-offset-2 hover:text-white" href="https://github.com/legacymiles/reverse-engineer-anything-studio" target="_blank" rel="noreferrer">
                legacymiles/reverse-engineer-anything-studio
              </a>
            </p>
          </section>
        </div>

        {/* The pipeline, in the order it really runs. */}
        <section className="mt-20" aria-labelledby="pipeline-h" data-standout="the six-stage teardown pipeline, ending in a browser-tested build">
          <h2 id="pipeline-h" className="text-[clamp(24px,2.8vw,34px)] font-semibold tracking-[-0.015em] text-white">How a teardown runs</h2>
          <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {STAGES.map((s, i) => (
              <li key={s.name} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                <p className="flex items-baseline gap-2">
                  <span className="font-mono text-[11px] text-[#c8f542]">{String(i + 1).padStart(2, "0")}</span>
                  <span className="text-[15px] font-semibold text-white">{s.name}</span>
                  <span className="ml-auto font-mono text-[10.5px] tracking-wide text-[#8b97a4] uppercase">{s.agent}</span>
                </p>
                <p className="mt-2 text-[13px] leading-relaxed text-[#a3afbb]">{s.does}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-[70ch] text-[13.5px] leading-relaxed text-[#a3afbb]">
            Nothing is marked verified unless it launched and every check passed. A build that ran but failed a check is saved as a
            version and labelled not verified, with the reason.
          </p>
        </section>
      </div>
    </main>
  );
}
