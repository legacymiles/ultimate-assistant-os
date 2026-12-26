"use client";

// ---------------------------------------------------------------------------
// The client's desk — one website's client, as a folder world, and the place
// the delivery actually happens from.
//
// Modelled on the Profiles app (/apps/profiles, src/components/profiles) at
// the owner's word, 2026-12-08: "it needs to be like a folder system of all
// the information … like the profiles app … with an agent that helps with all
// the info … and a button for 1 click github deploy." What that app does and
// this one now does too:
//
//   • a LEVEL, not a page. Breadcrumb, the name set large against the
//     subject's own light, the folders inside it as drawers you open. Opening
//     one descends: its own rows become the wide drawer and its children line
//     up beside them, so the depth is walked rather than navigated.
//   • its OWN LIGHT. This tab is lit amber (`--cf-hue`) where the rest of the
//     workspace is the studio's indigo, because the owner asked for the client
//     tab to read differently from Chat, Changes, Versions and Ship at a
//     glance — before any label is read.
//   • an AGENT, open beside it rather than hidden behind a tab. It is the one
//     Jarvis harness (JarvisChatPane, lane "website"): words out through
//     askJarvis, steps and gates back through liveChat, In Queue when the PC
//     is off. Never a second chat loop — that is a build failure.
//   • ONE loud thing: "Push to GitHub & go live", carrying the ring of how
//     many of the eight steps are done. It is the 1-click deploy: it walks the
//     ladder itself and stops at the first thing only a person can do, saying
//     which and why.
//
// Nothing here is hidden: every feature is a labelled button in the rail, the
// drawers' rows are typed into in place, and secrets are masked and are never
// sent anywhere a model can read them.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BentoGrid } from "../magicui/bento-grid";
import { BorderBeam } from "../magicui/border-beam";
import { NumberTicker } from "../magicui/number-ticker";
import { JarvisChatPane } from "../jarvis-chat/JarvisChatPane";
import { Icon } from "../icons";
import { ProjectBriefPanel } from "./ProjectBrief";
import { addMenu } from "@/lib/client-folder/packs";
import { childrenOf, countFilled, nodeById, roots, type ClientFolder as Folder } from "@/lib/client-folder/folder";
import { deliveryNext, deliveryProgress, type BuildRead, type ClickStep, type Step } from "@/lib/client-folder/deliver";
import { isSecret } from "@/lib/profile/redact";
import type { Field, Node } from "@/lib/profile/types";

/** The panels that open over the desk. One at a time, each closable. */
type Sheet = "" | "ladder" | "token" | "dns" | "clicks" | "add" | "log";

interface StatusPayload {
  steps: Step[];
  line: string;
  clicks: ClickStep[];
}

interface Props {
  /** The website this folder belongs to — its project id, or its share token. */
  id: string;
  siteName: string;
  /** Optional: the desk draws before the project fetch lands. */
  clientName?: string;
  /** Take the owner to the Chat tab — the only place that can push code. */
  onOpenChat?: () => void;
}

const ICONS: Record<string, (p: { width?: number; height?: number; className?: string }) => React.ReactElement> = {
  Folder: Icon.Folder,
  Users: Icon.Users,
  Globe: Icon.Globe,
  Server: Icon.Server,
  Database: Icon.Database,
  Key: Icon.Key,
  Cash: Icon.Cash,
  Star: Icon.Star,
  Flag: Icon.Flag,
  Note: Icon.Note,
  Shield: Icon.Shield,
};

/** The small live graphic each drawer wears, so a glance says which drawer. */
const MARKS = ["spark", "orbit", "bars", "pulse"] as const;

/** What this desk can do, said out loud before anything is pressed. */
const RAIL: { icon: keyof typeof ICONS; label: string; line: string; does: "ladder" | "golive" | "token" | "domain" | "log" | "add" }[] = [
  { icon: "Flag", label: "All eight steps", line: "Each one checked for real, just now", does: "ladder" },
  { icon: "Database", label: "Push to GitHub", line: "Repository, then as far as it gets", does: "golive" },
  { icon: "Server", label: "Connect Cloudflare", line: "Their account, or yours", does: "token" },
  { icon: "Globe", label: "Attach the domain", line: "With the DNS rows that block it named", does: "domain" },
  { icon: "Note", label: "Read the build log", line: "What Cloudflare said, in plain words", does: "log" },
  { icon: "Folder", label: "Add a drawer", line: "Contacts, brand, money, access", does: "add" },
];

const SHEET_TITLES: Record<Exclude<Sheet, "">, string> = {
  ladder: "All eight steps to live",
  token: "Connect a Cloudflare account",
  dns: "Delete the records in the way?",
  clicks: "The one step no API can do",
  log: "The last build, in plain words",
  add: "What kind of drawer?",
};

export function ClientFolderPanel({ id, siteName, clientName, onOpenChat }: Props) {
  const [folder, setFolder] = useState<Folder | null>(null);
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [sheet, setSheet] = useState<Sheet>("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [token, setToken] = useState("");
  const [log, setLog] = useState<{ read: BuildRead; where: string } | null>(null);
  const [ask, setAsk] = useState<{ text: string; at: number } | undefined>();
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const post = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch("/api/client-review/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, id }),
      });
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!data || typeof data.error === "string") throw new Error((data?.error as string) ?? `The website answered ${res.status}.`);
      return data;
    },
    [id],
  );

  const loadFolder = useCallback(async () => {
    try {
      const data = await post({ action: "folder" });
      if (alive.current) setFolder(data.folder as Folder);
    } catch (e) {
      if (alive.current) setNote(e instanceof Error ? e.message : "Couldn't read this client's folder.");
    }
  }, [post]);

  const loadStatus = useCallback(async () => {
    setBusy("status");
    try {
      const data = await post({ action: "folderStatus" });
      if (alive.current) setStatus(data as unknown as StatusPayload);
    } catch (e) {
      if (alive.current) setNote(e instanceof Error ? e.message : "Couldn't check how far this site is.");
    } finally {
      if (alive.current) setBusy("");
    }
  }, [post]);

  useEffect(() => {
    void loadFolder();
    void loadStatus();
  }, [loadFolder, loadStatus]);

  // Escape closes whatever is open over the desk.
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheet("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet]);

  const nodes = folder?.nodes ?? [];
  const progress = useMemo(() => deliveryProgress(status?.steps ?? []), [status]);
  const who = clientName || siteName;

  /** Read the build log into plain words. */
  const readLog = useCallback(async () => {
    setSheet("log");
    setBusy("log");
    setLog(null);
    try {
      const out = await post({ action: "folderBuildLog" });
      if (alive.current) setLog(out as unknown as { read: BuildRead; where: string });
    } catch (e) {
      if (!alive.current) return;
      setNote(e instanceof Error ? e.message : "Cloudflare would not give up the log.");
      setSheet("");
    } finally {
      if (alive.current) setBusy("");
    }
  }, [post]);

  /** Run one step. Every one of the eight passes through here. */
  const runStep = useCallback(
    async (step: Step): Promise<"moved" | "stopped"> => {
      if (step.doer === "browser") {
        setSheet("clicks");
        return "stopped";
      }
      if (step.id === "account") {
        setSheet("token");
        return "stopped";
      }
      if (step.id === "dns") {
        setSheet("dns");
        return "stopped";
      }
      if (step.id === "deployed") {
        await readLog();
        return "stopped";
      }
      setBusy(step.id);
      setNote("");
      try {
        if (step.id === "repo") {
          const out = await post({ action: "folderRepo" });
          setNote(out.fresh ? `Created ${String(out.repo)}. It holds a README until the site's code is pushed in.` : `Already on ${String(out.repo)}.`);
          await loadFolder();
        } else if (step.id === "pushed") {
          // The site's code is built in a worktree on the PC, so the only
          // thing that can push it is the build lane. Saying that and then
          // leaving the owner here would be a dead end, so this takes them to
          // the one place that can do it.
          setNote("A site's code is pushed by its build, which runs on your PC. Send the change in Chat and the build lane commits and pushes into this repository.");
          onOpenChat?.();
          return "stopped";
        } else if (step.id === "domain") {
          const out = await post({ action: "folderAttachDomain" });
          setNote(String(out.said));
        } else if (step.id === "live") {
          setNote("Nothing to press here: this step IS the address being asked, and it was asked just now.");
          await loadStatus();
          return "stopped";
        }
        await loadStatus();
        return "moved";
      } catch (e) {
        setNote(e instanceof Error ? e.message : "That didn't work.");
        return "stopped";
      } finally {
        if (alive.current) setBusy("");
      }
    },
    [post, loadFolder, loadStatus, onOpenChat, readLog],
  );

  /**
   * The one loud button: walk the ladder as far as the website can take it.
   *
   * This is the "1-click GitHub deploy" the owner asked for, and it is honest
   * about where one click stops: it runs each step the hub can run, in order,
   * and the moment it reaches one only a person can do it says which and why
   * rather than reporting a success it did not get.
   */
  const goLive = useCallback(async () => {
    const steps = status?.steps ?? [];
    if (!steps.length) {
      await loadStatus();
      return;
    }
    setBusy("golive");
    setNote("");
    try {
      for (const s of steps) {
        if (s.state === "done") continue;
        if (s.state === "waiting" && !s.action) {
          setNote(`Stopped at "${s.label}" — ${s.why || "it is waiting on the step before it."}`);
          return;
        }
        const went = await runStep(s);
        if (went === "stopped") return;
      }
      setNote("Every step reports done. The address answered.");
    } finally {
      if (alive.current) setBusy("");
    }
  }, [status, runStep, loadStatus]);

  /** Delete the rows in the way — named one by one before anything happens. */
  const clearDns = useCallback(async () => {
    setBusy("dns");
    setNote("");
    try {
      const out = await post({ action: "folderClearDns" });
      const deleted = (out.deleted as string[]) ?? [];
      setSheet("");
      setNote(
        deleted.length
          ? `Deleted ${deleted.length} record${deleted.length === 1 ? "" : "s"}: ${deleted.join(" · ")}. ${String(out.kept)} records left, including the client's email.`
          : "Nothing was in the way — the zone was already clear.",
      );
      await loadStatus();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Those records could not be deleted.");
    } finally {
      if (alive.current) setBusy("");
    }
  }, [post, loadStatus]);

  const connect = useCallback(async () => {
    const value = token.trim();
    if (!value) return;
    setBusy("account");
    setNote("");
    try {
      const out = await post({ action: "connectCloudflare", token: value });
      setToken("");
      setSheet("");
      setNote(`Connected to ${String(out.accountName) || "that account"}. The token is held as a secret on this folder.`);
      await loadFolder();
      await loadStatus();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Cloudflare refused that token.");
    } finally {
      if (alive.current) setBusy("");
    }
  }, [token, post, loadFolder, loadStatus]);

  const saveField = useCallback(
    async (nodeId: string, fieldId: string, value: string) => {
      setFolder((f) =>
        f
          ? {
              ...f,
              nodes: f.nodes.map((n) =>
                n.id !== nodeId ? n : { ...n, fields: n.fields.map((x) => (x.id === fieldId ? { ...x, value } : x)) },
              ),
            }
          : f,
      );
      try {
        const data = await post({ action: "folderSetField", nodeId, fieldId, value });
        if (alive.current) setFolder(data.folder as Folder);
      } catch (e) {
        setNote(e instanceof Error ? e.message : "That didn't save.");
      }
    },
    [post],
  );

  const addFolder = useCallback(
    async (pack: string, name: string) => {
      setSheet("");
      try {
        const data = await post({ action: "folderAddNode", name, pack, parentId: trail.length ? trail[trail.length - 1] : null });
        if (alive.current) setFolder(data.folder as Folder);
      } catch (e) {
        setNote(e instanceof Error ? e.message : "Couldn't add that folder.");
      }
    },
    [post, trail],
  );

  const seed = useCallback(async () => {
    setBusy("seed");
    try {
      const data = await post({ action: "folderSeed" });
      if (alive.current) setFolder(data.folder as Folder);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't set the drawers up.");
    } finally {
      if (alive.current) setBusy("");
    }
  }, [post]);

  const railDo = useCallback(
    (does: (typeof RAIL)[number]["does"]) => {
      if (does === "ladder") return setSheet("ladder");
      if (does === "add") return setSheet("add");
      if (does === "token") return setSheet("token");
      if (does === "log") return void readLog();
      if (does === "golive") return void goLive();
      const domain = (status?.steps ?? []).find((s) => s.id === "domain");
      if (domain) return void runStep(domain);
      setNote("The eight steps are still being read.");
    },
    [goLive, readLog, runStep, status],
  );

  // The level being looked at: the open drawer's own rows first (wide), then
  // the drawers inside it. At the top that is simply every root drawer.
  const here = trail.length ? nodeById(nodes, trail[trail.length - 1]) : null;
  const drawers: Node[] = here ? [here, ...childrenOf(nodes, here.id)] : roots(nodes);
  const nextStep = progress.next;
  const ringDeg = progress.total ? Math.round((progress.done / progress.total) * 360) : 0;

  return (
    <div className="cf-desk" data-rail="client-folder">
      {/* This client's own light — why the tab does not read like the rest of
          the workspace, and the Profiles app's own trick. */}
      <div className="cf-light" aria-hidden />
      <div className="cf-grain" aria-hidden />

      <div className="cf-world">
        <div className="cf-left">
          <nav className="cf-crumbs" aria-label="Where you are">
            {trail.length ? (
              <button type="button" className="cf-crumb-back" onClick={() => setTrail(trail.slice(0, -1))} aria-label="Back a level" title="Back a level">
                <Icon.ArrowLeft width={16} height={16} />
              </button>
            ) : null}
            <span className="cf-crumb-dim">My websites</span>
            <span aria-hidden>/</span>
            <span className="cf-crumb-dim">{siteName}</span>
            <span aria-hidden>/</span>
            <button type="button" className="cf-crumb" onClick={() => setTrail([])}>
              {who}
            </button>
            {trail.map((t, i) => (
              <span key={t} className="cf-crumb-wrap">
                <span aria-hidden>/</span>
                <button type="button" className="cf-crumb" onClick={() => setTrail(trail.slice(0, i + 1))}>
                  {nodeById(nodes, t)?.name ?? "…"}
                </button>
              </span>
            ))}
          </nav>

          <header className="cf-hero">
            <h1>{who}</h1>
            <div className="cf-hero-meta">
              <span className="cf-kick">Client · {siteName}</span>
              <span className="cf-sub">
                {folder?.headline || "One line about them lives in the drawers below — Jarvis reads it before it answers anything about them."}
              </span>
            </div>
          </header>

          {/* One loud thing on the desk, and the ring that says how far it is. */}
          <section className="cf-slab" data-standout="go-live-slab">
            <span className="cf-ring" style={{ ["--cf-deg" as string]: `${ringDeg}deg` }}>
              <span className="cf-ring-n" data-component="@magicui/number-ticker">
                <NumberTicker value={progress.done} />
                <i>/{progress.total || 8}</i>
              </span>
            </span>
            <span className="cf-slab-words">
              <b>{status ? (progress.total && progress.done === progress.total ? "It is live" : "Not live yet") : "Checking every step"}</b>
              <span>{status ? deliveryNext(status.steps) : "Asking GitHub and Cloudflare what is actually true, rather than what was typed."}</span>
            </span>
            <button type="button" className="cf-go" data-primary="true" onClick={() => void goLive()} disabled={busy === "golive" || !status}>
              <Icon.Database width={20} height={20} />
              {busy === "golive" ? "Going…" : "Push to GitHub & go live"}
              {status && busy !== "golive" ? (
                <BorderBeam size={90} duration={7} colorFrom="#f0a431" colorTo="#30d158" borderWidth={1.5} dataComponent="@magicui/border-beam" />
              ) : null}
            </button>
          </section>

          {/* The desk introducing itself. Nothing behind a hover, nothing small. */}
          <nav className="cf-rail" aria-label="What this desk can do">
            {RAIL.map((r) => {
              const Glyph = ICONS[r.icon];
              return (
                <button key={r.label} type="button" className="cf-rail-item" onClick={() => railDo(r.does)}>
                  <Glyph width={18} height={18} className="cf-rail-glyph" />
                  <span className="cf-rail-label">{r.label}</span>
                  <span className="cf-rail-line">{r.line}</span>
                </button>
              );
            })}
          </nav>

          {/* What this website was actually asked for, and what they handed
              over with it. Filled in by itself when a build is recognised as
              this client's (src/lib/client-projects). */}
          <ProjectBriefPanel id={id} clientName={who} />

          {note ? (
            <p className="cf-note" role="status">
              {note}
              <button type="button" className="cf-note-x" onClick={() => setNote("")} aria-label="Dismiss this message" title="Dismiss">
                <Icon.Close width={14} height={14} />
              </button>
            </p>
          ) : null}

          {/* The drawers. Magic UI's Bento Grid is the real grid underneath —
              its auto-rows and span-by-className are what make the open drawer
              wide and the rest small. The tiles are this file's own, because
              the registry's card is pointer-events-none with an overlay button
              and these rows are typed into in place. */}
          {drawers.length ? (
            <BentoGrid className="cf-bento" data-component="@magicui/bento-grid">
              {drawers.map((n, i) => {
                const Glyph = ICONS[n.icon] ?? Icon.Folder;
                const filled = countFilled(n);
                const kids = childrenOf(nodes, n.id).length;
                const open = here?.id === n.id;
                const mark = MARKS[i % MARKS.length];
                return (
                  <section key={n.id} className={`cf-drawer${i === 0 ? " is-wide" : ""}${open ? " is-open" : ""}`}>
                    <header className="cf-drawer-top">
                      <span className="cf-drawer-ico">
                        <Glyph width={18} height={18} />
                      </span>
                      <h2>{n.name}</h2>
                      <span className="cf-drawer-count">{filled ? `${filled} filled` : "empty"}</span>
                    </header>

                    <dl className="cf-rows">
                      {n.fields.length ? (
                        n.fields.map((f) => <FieldRow key={f.id} field={f} onSave={(v) => void saveField(n.id, f.id, v)} />)
                      ) : (
                        <p className="cf-rows-empty">
                          No rows yet. {kids ? "Open it — what you need is in a drawer inside." : "Add a drawer and it arrives with the rows this kind of thing always has."}
                        </p>
                      )}
                    </dl>

                    <footer className="cf-drawer-foot">
                      {kids && !open ? (
                        <button type="button" className="cf-btn" onClick={() => setTrail([...trail, n.id])}>
                          Open {n.name} · {kids} inside
                        </button>
                      ) : null}
                      {open ? (
                        <label className="cf-drawer-notes" htmlFor={`cf-notes-${n.id}`}>
                          Notes
                          <textarea
                            id={`cf-notes-${n.id}`}
                            defaultValue={n.notes}
                            rows={2}
                            placeholder="Anything that does not fit a row"
                            onBlur={(e) =>
                              void post({ action: "folderNotes", nodeId: n.id, notes: e.target.value })
                                .then((d) => setFolder(d.folder as Folder))
                                .catch(() => {})
                            }
                          />
                        </label>
                      ) : null}
                    </footer>

                    <span className={`cf-mark is-${mark}`} aria-hidden>
                      {mark === "spark" ? (
                        <svg viewBox="0 0 92 26" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <path className="cf-dash" d="M2 20 L22 12 L42 16 L62 6 L90 10" />
                        </svg>
                      ) : mark === "bars" ? (
                        <>
                          <i />
                          <i />
                          <i />
                          <i />
                        </>
                      ) : null}
                    </span>
                  </section>
                );
              })}
            </BentoGrid>
          ) : (
            <section className="cf-drawers-empty">
              <h2>Their details, in drawers</h2>
              <p>
                Everything about {who} in one place: who they are, who to call, the domain, the hosting account, the repository, what they pay, and the access
                they gave you. Set it up and it arrives with the drawers a client website always needs — then you fill in answers instead of designing a
                structure.
              </p>
              <button type="button" className="cf-btn is-primary" onClick={() => void seed()} disabled={busy === "seed"}>
                {busy === "seed" ? "Setting up…" : "Set up this client's drawers"}
              </button>
            </section>
          )}
        </div>

        {/* Jarvis, open beside the desk rather than behind a tab. ONE harness:
            this is the shared pane, on the "website" lane. */}
        <aside className="cf-agent" aria-label="Jarvis, on this client">
          <header className="cf-agent-top">
            <span className="cf-orb" aria-hidden />
            <b>Jarvis</b>
            <span className="cf-agent-knows">knows this folder</span>
          </header>
          <p className="cf-agent-line">
            Ask about {who}, or tell it something new and it writes it into the right drawer. It reads this folder before it answers. A secret row is held: it
            is told the row exists, never what is in it.
          </p>
          <ul className="cf-starters">
            <li>
              <button type="button" onClick={() => setAsk({ text: `What is left before ${who}'s website is live, and what is blocking it?`, at: Date.now() })}>
                What&apos;s left before they&apos;re live?
              </button>
            </li>
            <li>
              <button type="button" onClick={() => setAsk({ text: `Save this on ${who}'s folder: `, at: Date.now() })}>
                Write something into their folder
              </button>
            </li>
            <li>
              <button type="button" onClick={() => setAsk({ text: `Tell me everything you know about ${who} from their folder.`, at: Date.now() })}>
                Tell me about this client
              </button>
            </li>
          </ul>
          {/* shell={false}: .cf-agent is already the bordered panel, with its
              own orb and heading above this. One box, not two. */}
          <JarvisChatPane purpose="website" queueFolder="app:website-studio" accent="#f0a431" ask={ask} shell={false} className="cf-agent-pane" />
        </aside>
      </div>

      {sheet ? (
        <div className="cf-sheet-wrap" role="dialog" aria-modal="true" aria-label={SHEET_TITLES[sheet]}>
          <button type="button" className="cf-sheet-back" onClick={() => setSheet("")} aria-label="Close this panel" title="Close" />
          <section className="cf-sheet">
            <header className="cf-sheet-top">
              <h2>{SHEET_TITLES[sheet]}</h2>
              <button type="button" className="cf-sheet-x" onClick={() => setSheet("")} aria-label="Close this panel" title="Close">
                <Icon.Close width={16} height={16} />
              </button>
            </header>

            {sheet === "ladder" ? (
              <>
                <p className="cf-sheet-line">
                  Read live, just now — not what was typed. Seven of the eight run from this website with your PC shut. The one that cannot says so.
                </p>
                <ol className="cf-steps">
                  {(status?.steps ?? []).map((s) => (
                    <li key={s.id} className={`cf-step is-${s.state}${nextStep?.id === s.id ? " is-next" : ""}`}>
                      <span className={`cf-pip is-${s.state}`} aria-hidden />
                      <div className="cf-step-words">
                        <span className="cf-step-label">
                          {s.label}
                          {s.doer === "browser" ? <span className="cf-tag">needs a browser</span> : null}
                        </span>
                        <span className="cf-step-what">{s.what}</span>
                        {s.detail ? <span className="cf-step-detail">{s.detail}</span> : null}
                        {s.why ? <span className="cf-step-why">{s.why}</span> : null}
                      </div>
                      {s.action ? (
                        <button type="button" className="cf-btn" disabled={s.state === "waiting" || busy === s.id} onClick={() => void runStep(s)}>
                          {busy === s.id ? "Working…" : s.action}
                        </button>
                      ) : s.state === "done" ? (
                        <span className="cf-done">
                          <Icon.Check width={16} height={16} /> Done
                        </span>
                      ) : null}
                    </li>
                  ))}
                  {!status ? <li className="cf-step is-waiting">Reading GitHub and Cloudflare…</li> : null}
                </ol>
                <button type="button" className="cf-btn" onClick={() => void loadStatus()} disabled={busy === "status"}>
                  <Icon.Refresh width={16} height={16} />
                  {busy === "status" ? "Checking…" : "Check all eight again"}
                </button>
              </>
            ) : null}

            {sheet === "token" ? (
              <>
                <label className="cf-label" htmlFor="cf-token-input">
                  Cloudflare API token — the client&apos;s own account, or yours
                  <span>
                    Make it at dash.cloudflare.com → My Profile → API Tokens, with Workers Scripts:Edit, Workers Routes:Edit, Workers Builds:Read and
                    Zone:DNS:Edit. It is verified with Cloudflare before anything is saved, then held as a secret on this folder. Nothing shows it again.
                  </span>
                </label>
                <div className="cf-sheet-row">
                  <input
                    id="cf-token-input"
                    type="password"
                    value={token}
                    autoComplete="off"
                    placeholder="Paste the token"
                    onChange={(e) => setToken(e.target.value)}
                  />
                  <button type="button" className="cf-btn is-primary" onClick={() => void connect()} disabled={!token.trim() || busy === "account"}>
                    {busy === "account" ? "Verifying…" : "Verify & save"}
                  </button>
                </div>
              </>
            ) : null}

            {sheet === "dns" ? (
              <>
                <p className="cf-sheet-line">
                  Cloudflare refuses a custom domain while an old host&apos;s record is sitting at the same name. These are the only rows in the way — the
                  client&apos;s email (MX) and their proof of ownership (TXT) are not in this list and are not touched. The rows are read and judged again on
                  the server before anything is deleted, so this cannot reach a row that is not in the way.{" "}
                  <strong>DNS is live within seconds, and a delete cannot be undone from here.</strong>
                </p>
                <ul className="cf-doomed">
                  {(status?.steps.find((x) => x.id === "dns")?.detail ?? "")
                    .split(" · ")
                    .filter(Boolean)
                    .map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                </ul>
                <div className="cf-sheet-row">
                  <button type="button" className="cf-btn is-primary" onClick={() => void clearDns()} disabled={busy === "dns"}>
                    {busy === "dns" ? "Deleting…" : "Delete them"}
                  </button>
                  <button type="button" className="cf-btn" onClick={() => setSheet("")}>
                    Leave them alone
                  </button>
                </div>
              </>
            ) : null}

            {sheet === "clicks" ? (
              <>
                <p className="cf-sheet-line">
                  Connecting the repository to Cloudflare Workers Builds is an OAuth grant between GitHub and Cloudflare. A person has to accept it — that is
                  the whole point of the screen — so there is no call that can. Hand it to Jarvis and it drives the dashboard with the PC&apos;s own browser,
                  or do these yourself.
                </p>
                <ol className="cf-clicks">
                  {(status?.clicks ?? []).map((c, i) => (
                    <li key={i}>
                      <span className="cf-click-where">{c.where}</span>
                      <span className="cf-click-do">{c.do}</span>
                      {c.careful ? <span className="cf-click-careful">Careful: {c.careful}</span> : null}
                    </li>
                  ))}
                </ol>
                <div className="cf-sheet-row">
                  <button
                    type="button"
                    className="cf-btn is-primary"
                    onClick={() => {
                      setAsk({
                        text: `Drive the Cloudflare dashboard with the browser and connect this client's repository to Workers Builds for ${who}. Call client_deliver action=clicks on this website first for the exact path, and stop and tell me if a screen asks for something only I can accept.`,
                        at: Date.now(),
                      });
                      setSheet("");
                    }}
                  >
                    Have Jarvis click it
                  </button>
                  <button type="button" className="cf-btn" onClick={() => setSheet("")}>
                    I&apos;ll do it myself
                  </button>
                </div>
              </>
            ) : null}

            {sheet === "log" ? (
              <>
                {busy === "log" && !log ? <p className="cf-sheet-line">Asking Cloudflare for the last build…</p> : null}
                {log ? (
                  <>
                    <p className="cf-sheet-head">{log.read.headline}</p>
                    {log.read.why ? <p className="cf-sheet-line">{log.read.why}</p> : null}
                    {log.read.fix ? <p className="cf-sheet-fix">{log.read.fix}</p> : null}
                    {log.read.lines.length ? <pre className="cf-log">{log.read.lines.join("\n")}</pre> : null}
                    <div className="cf-sheet-row">
                      <a className="cf-btn" href={log.where} target="_blank" rel="noreferrer">
                        Open it on Cloudflare
                      </a>
                      <button
                        type="button"
                        className="cf-btn"
                        onClick={() => {
                          setAsk({ text: `Read ${who}'s last build log and tell me what to change.`, at: Date.now() });
                          setSheet("");
                        }}
                      >
                        Ask Jarvis about it
                      </button>
                    </div>
                  </>
                ) : null}
              </>
            ) : null}

            {sheet === "add" ? (
              <>
                <p className="cf-sheet-line">
                  Each one arrives with the rows that kind of thing always has, so you fill in answers instead of designing a structure. It lands{" "}
                  {here ? `inside ${here.name}` : "at the top of this client's desk"}.
                </p>
                <div className="cf-add-grid">
                  {addMenu().map((pk) => {
                    const Glyph = ICONS[pk.icon] ?? Icon.Folder;
                    return (
                      <button key={pk.id} type="button" className="cf-add-item" onClick={() => void addFolder(pk.id, pk.label)}>
                        <Glyph width={18} height={18} />
                        <span className="cf-add-label">{pk.label}</span>
                        <span className="cf-add-fields">{pk.fields.length ? `${pk.fields.length} rows` : "no rows, just a drawer"}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One row of a drawer.
 *
 * A secret is masked and stays masked: the owner can replace it, and they can
 * reveal it deliberately, but nothing shows it by default and `redactForAi`
 * means nothing sends it. The eye is the ONE icon-only control here and it
 * carries a label.
 */
function FieldRow({ field, onSave }: { field: Field; onSave: (value: string) => void }) {
  const secret = isSecret(field.label, field.kind);
  const [shown, setShown] = useState(false);
  const [value, setValue] = useState(field.value);

  useEffect(() => {
    setValue(field.value);
  }, [field.value]);

  return (
    <div className={`cf-field${secret ? " is-secret" : ""}`}>
      <dt>
        {field.label}
        {secret ? <span className="cf-field-tag">held</span> : null}
      </dt>
      <dd>
        {field.kind === "multiline" ? (
          <textarea rows={2} value={value} placeholder="—" onChange={(e) => setValue(e.target.value)} onBlur={() => value !== field.value && onSave(value)} />
        ) : (
          <input
            type={secret && !shown ? "password" : field.kind === "date" ? "date" : "text"}
            value={value}
            autoComplete="off"
            placeholder="—"
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => value !== field.value && onSave(value)}
          />
        )}
        {secret ? (
          <button
            type="button"
            className="cf-reveal"
            onClick={() => setShown((v) => !v)}
            aria-label={shown ? `Hide ${field.label}` : `Show ${field.label}`}
            title={shown ? `Hide ${field.label}` : `Show ${field.label}`}
          >
            {shown ? <Icon.EyeOff width={16} height={16} /> : <Icon.Eye width={16} height={16} />}
          </button>
        ) : null}
      </dd>
    </div>
  );
}
