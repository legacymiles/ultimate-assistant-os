"use client";

// ---------------------------------------------------------------------------
// Router › Tools in use — what this machine can actually reach, right now.
//
// The other half of the owner's ask: "the tools i am using now". Same rule as
// the models — nothing is typed in. The command-line tools come from `where` on
// this PC with each one's real version, the MCP servers say whether they are
// answering, and the generators are the apps Pinokio has installed, read from
// the same scan that lists their weights.
//
// A tool that is NOT here is as useful as one that is, so what is missing is
// shown too, with the one line that installs it. That is the difference between
// an inventory and a trophy cabinet.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";

import { Icon } from "../../icons";
import { call, type BridgeCapabilities } from "@/lib/new-jarvis/bridge";
import { engineLabel, type Scan } from "@/lib/new-jarvis/inventory";
import { poolLines, status as serviceStatus, type Service } from "@/lib/new-jarvis/services";

interface CliTool {
  name: string;
  label: string;
  installed: boolean;
  version?: string;
  why?: string;
  manager?: string;
  pkg?: string;
  path?: string;
}

interface McpServer {
  name: string;
  enabled: boolean;
  connected: boolean;
  tools: number;
  error: string;
  command: string;
}

export function ToolsNow({
  scan,
  capabilities,
  bridgeUp,
}: {
  scan: Scan | null;
  capabilities: Partial<BridgeCapabilities>;
  bridgeUp: boolean;
}) {
  const [clis, setClis] = useState<CliTool[] | null>(null);
  const [servers, setServers] = useState<McpServer[] | null>(null);
  const [services, setServices] = useState<Service[] | null>(null);
  const [missingOpen, setMissingOpen] = useState(false);

  useEffect(() => {
    if (!bridgeUp) return;
    let alive = true;
    void call<{ tools: CliTool[] }>("cli/list")
      .then((d) => alive && setClis(d.tools ?? []))
      .catch(() => alive && setClis([]));
    void call<{ servers: McpServer[] }>("mcp/list")
      .then((d) => alive && setServers(d.servers ?? []))
      .catch(() => alive && setServers([]));
    // Asked every time this face opens rather than cached: a service that was
    // up a minute ago may be down now, and "13 left" is a number that moves.
    void call<{ services: Service[] }>("services/list")
      .then((d) => alive && setServices(d.services ?? []))
      .catch(() => alive && setServices([]));
    return () => {
      alive = false;
    };
  }, [bridgeUp]);

  const have = (clis ?? []).filter((t) => t.installed);
  const missing = (clis ?? []).filter((t) => !t.installed);

  return (
    <>
      {!bridgeUp && (
        <p className="rt-note">
          This list is read off your PC, so it needs Jarvis connected to it. Press Connect in the chat and the tools fill
          in by themselves.
        </p>
      )}

      {/* --- the helpers running right now -------------------------------- */}
      {/* First, because it is what the owner reaches for most: "gflow is my
          main image generation tool right now". It used to be on no list here
          at all, since every other list is built from files and this one is a
          program on a port. */}
      <section className="rt-panel">
        <div className="rt-panelhead">
          <h3>Running on this PC</h3>
          <p>The helpers Jarvis talks to over a local port — asked just now, not remembered.</p>
        </div>
        {(services ?? []).map((svc, i) => {
          const st = serviceStatus(svc);
          return (
            <div className="rt-row" key={svc.id} style={{ "--i": i } as React.CSSProperties}>
              <div className="rt-name">{svc.label}</div>
              <div className="rt-what">
                {svc.why}
                <span className="rt-runs" data-where={st.tone === "off" ? "swap" : st.tone === "low" ? "ram" : "card"}>
                  {st.text}
                </span>
              </div>
              <div className="rt-size">
                <span className="rt-pill" data-tone={svc.up ? "free" : undefined}>
                  {svc.up ? "free · local" : "off"}
                </span>
              </div>
              <div className="rt-meta">{svc.up ? poolLines(svc).join(" · ") || svc.at : `${svc.at} · start it with ${svc.start}`}</div>
            </div>
          );
        })}
        {services === null && bridgeUp && (
          <p className="rt-file" style={{ padding: "0.75rem 1.125rem" }}>Asking this PC&hellip;</p>
        )}
        {services?.length === 0 && (
          <div className="rt-empty">
            <b>No local helpers known yet</b>
            <p>gflow and anything like it would show here, with how many free images are left today.</p>
          </div>
        )}
      </section>

      {/* --- what makes the pictures and video ---------------------------- */}
      <section className="rt-panel">
        <div className="rt-panelhead">
          <h3>Generators</h3>
          <p>The apps that hold the models above. Installed through Pinokio, running on your own card.</p>
        </div>
        {(scan?.apps ?? []).map((app, i) => {
          const roots = (scan?.roots ?? []).filter((r) => r.app === app);
          const files = roots.reduce((sum, r) => sum + r.files, 0);
          return (
            <div className="rt-row" key={app} style={{ "--i": i } as React.CSSProperties}>
              <div className="rt-name">{engineLabel(app)}</div>
              <div className="rt-what">
                {files > 0
                  ? `Holds ${files} weight ${files === 1 ? "file" : "files"} on this machine.`
                  : "Installed, with no model weights downloaded into it yet."}
              </div>
              <div className="rt-size">
                <span className="rt-pill" data-tone="free">
                  free · local
                </span>
              </div>
              <div className="rt-meta">{roots[0]?.path ?? ""}</div>
            </div>
          );
        })}
        {(scan?.apps ?? []).length === 0 && (
          <div className="rt-empty">
            <b>No generator found on this PC</b>
            <p>
              Pinokio is where WanGP lives — the free, local engine behind every picture and clip Jarvis makes. Nothing
              here has been scanned yet.
            </p>
          </div>
        )}
      </section>

      {/* --- the command line ---------------------------------------------- */}
      <section className="rt-panel">
        <div className="rt-panelhead">
          <h3>Command-line tools</h3>
          <p>Read from this PC with their real versions, so nothing assumes a tool that is not here.</p>
          {clis && (
            <span className="rt-pill">
              {have.length} of {clis.length}
            </span>
          )}
        </div>
        {clis === null && bridgeUp && <p className="rt-file" style={{ padding: "0.75rem 1.125rem" }}>Asking this PC&hellip;</p>}
        {have.map((tool, i) => (
          <div className="rt-row" key={tool.name} style={{ "--i": i } as React.CSSProperties}>
            <div className="rt-name">{tool.label}</div>
            <div className="rt-what">{tool.why}</div>
            <div className="rt-size">
              <span className="rt-pill" data-tone="live">
                installed
              </span>
            </div>
            <div className="rt-meta">{tool.version || tool.name}</div>
          </div>
        ))}
        {missing.length > 0 && (
          <div className="rt-files">
            <button type="button" className="rt-btn" onClick={() => setMissingOpen((v) => !v)} aria-expanded={missingOpen}>
              {missingOpen ? "Hide what is missing" : `${missing.length} not installed`}
            </button>
            {missingOpen &&
              missing.map((tool) => (
                <div className="rt-file" key={tool.name}>
                  <code>{tool.label}</code>
                  <span className="rt-what">{tool.why}</span>
                  <span className="rt-pill">
                    {tool.manager === "npm" ? `npm i -g ${tool.pkg}` : `winget install ${tool.pkg}`}
                  </span>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* --- MCP ------------------------------------------------------------ */}
      <section className="rt-panel">
        <div className="rt-panelhead">
          <h3>MCP servers</h3>
          <p>Other people&apos;s tools, run from this PC. Connected means it answered.</p>
          {servers && <span className="rt-pill">{servers.filter((s) => s.connected).length} answering</span>}
        </div>
        {(servers ?? []).map((s, i) => (
          <div className="rt-row" key={s.name} style={{ "--i": i } as React.CSSProperties}>
            <div className="rt-name">{s.name}</div>
            <div className="rt-what">
              {s.error || (s.connected ? `${s.tools} ${s.tools === 1 ? "tool" : "tools"} offered.` : "Configured, not started yet.")}
            </div>
            <div className="rt-size">
              <span className="rt-pill" data-tone={s.connected ? "live" : s.enabled ? "paid" : "off"}>
                {s.connected ? "answering" : s.enabled ? "idle" : "switched off"}
              </span>
            </div>
            <div className="rt-meta">{s.command}</div>
          </div>
        ))}
        {servers?.length === 0 && (
          <div className="rt-empty">
            <b>No MCP server added</b>
            <p>
              An MCP server lets Jarvis use any tool somebody has written one for. Adding one runs a program on this PC,
              so it is asked for by hand in the chat.
            </p>
          </div>
        )}
      </section>

      {/* --- what the PC itself can do -------------------------------------- */}
      <section className="rt-panel">
        <div className="rt-panelhead">
          <h3>What this PC lets Jarvis do</h3>
          <p>Reported by the helper itself, not assumed.</p>
        </div>
        {(
          [
            ["Run commands", "shell", "Anything you could type in a terminal."],
            ["Read and write files", "files", "Your folders, on this machine."],
            ["Drive a real browser", "browser", "Signed-in pages, forms, downloads."],
            ["See the screen and windows", "system", "Screenshots, window focus, launching apps."],
            ["Think on your Claude plan", "brain", "Claude Code here, at no per-token cost."],
            ["Run a coding harness", "harness", "Builds and edits apps on this machine."],
            ["Use MCP servers", "mcp", "Other people's tools over MCP."],
            ["Read your models", "models", "The inventory on the first tab."],
            ["Open your vault", "vault", "Your notes folder on this PC."],
          ] as const
        ).map(([label, key, what], i) => {
          const on = capabilities[key] === true;
          const why = (capabilities as Record<string, unknown>)[`${key}Why`];
          return (
            <div className="rt-row" key={key} style={{ "--i": i } as React.CSSProperties}>
              <div className="rt-name">{label}</div>
              <div className="rt-what">{on ? what : typeof why === "string" && why ? why : what}</div>
              <div className="rt-size">
                <span className="rt-pill" data-tone={on ? "live" : "off"}>
                  {on ? "yes" : bridgeUp ? "no" : "PC not connected"}
                </span>
              </div>
              <div className="rt-meta">
                {on ? <Icon.Check2 width={15} height={15} /> : <Icon.Close width={15} height={15} />}
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}
