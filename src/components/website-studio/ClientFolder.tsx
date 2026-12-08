"use client";

// ---------------------------------------------------------------------------
// The client folder — one website's client, in one place, and the place the
// delivery actually happens from.
//
// Modelled on Profile's screen on purpose (src/components/profile): a column
// browser rather than a card grid, because the trail of columns IS the
// breadcrumb and the whole depth is visible at once. Rows are dense — the
// owner reads lists — and dense never means small: 15px type, 44px rows.
//
// Two halves, in the order the owner needs them:
//
//   DELIVERY — the eight steps, each with its real state read live, and each
//   with the one button that moves it. The step waiting on them wears the
//   accent; the one step no API can do says so in words and hands over the
//   clicks rather than pretending a button exists.
//
//   THEIR DETAILS — the folder. Browse it, type into it, add to it. Secrets
//   are masked and are never sent anywhere a model can read them.
//
// Nothing here is hidden: every action is a labelled button on screen, and
// everything on this tab is one click from the tab itself.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BorderBeam } from "../magicui/border-beam";
import { NumberTicker } from "../magicui/number-ticker";
import { Icon } from "../icons";
import { addMenu } from "@/lib/client-folder/packs";
import { childrenOf, countFilled, nodeById, pathOf, roots, type ClientFolder as Folder } from "@/lib/client-folder/folder";
import { deliveryNext, deliveryProgress, type ClickStep, type Step } from "@/lib/client-folder/deliver";
import { isSecret } from "@/lib/profile/redact";
import type { Field, Node } from "@/lib/profile/types";

type Half = "delivery" | "details";

interface StatusPayload {
  steps: Step[];
  line: string;
  clicks: ClickStep[];
}

interface Props {
  /** The website this folder belongs to — its project id. */
  id: string;
  siteName: string;
  /** Optional: the panel draws before the project fetch lands. */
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

/** What this tab can do, said out loud before anything is pressed. */
const RAIL: { icon: keyof typeof ICONS; label: string; line: string; half: Half }[] = [
  { icon: "Flag", label: "Get it live", line: "Eight steps, each checked for real", half: "delivery" },
  { icon: "Database", label: "Push to GitHub", line: "Give the site its own repository", half: "delivery" },
  { icon: "Server", label: "Connect Cloudflare", line: "Their account, or yours", half: "delivery" },
  { icon: "Globe", label: "Attach the domain", line: "With the DNS rows that block it named", half: "delivery" },
  { icon: "Users", label: "Their details", line: "Contacts, brand, money, access", half: "details" },
  { icon: "Key", label: "Access they gave you", line: "Held as secrets, never shown to the chat", half: "details" },
];

export function ClientFolderPanel({ id, siteName, clientName, onOpenChat }: Props) {
  const [half, setHalf] = useState<Half>("delivery");
  const [folder, setFolder] = useState<Folder | null>(null);
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [showClicks, setShowClicks] = useState(false);
  const [confirmDns, setConfirmDns] = useState(false);
  const [tokenBox, setTokenBox] = useState(false);
  const [token, setToken] = useState("");
  const [adding, setAdding] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const post = useCallback(async (body: Record<string, unknown>) => {
    const res = await fetch("/api/client-review/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, id }),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data || typeof data.error === "string") throw new Error((data?.error as string) ?? `The website answered ${res.status}.`);
    return data;
  }, [id]);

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

  const nodes = folder?.nodes ?? [];
  const selected = trail.length ? nodeById(nodes, trail[trail.length - 1]) : null;
  const progress = useMemo(() => deliveryProgress(status?.steps ?? []), [status]);

  /** Run one step's action. Each one is a real call, and each reports back. */
  const runStep = useCallback(
    async (step: Step) => {
      if (step.doer === "browser") {
        setShowClicks(true);
        return;
      }
      if (step.id === "account") {
        setTokenBox(true);
        return;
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
          // leaving the owner on this tab would be a dead end, so this takes
          // them to the one place that can do it.
          setNote("A site's code is pushed by its build, which runs on your PC. Send the change in Chat and the build lane commits and pushes into this repository.");
          onOpenChat?.();
        } else if (step.id === "dns") {
          setConfirmDns(true);
          return;
        } else if (step.id === "domain") {
          const out = await post({ action: "folderAttachDomain" });
          setNote(String(out.said));
        }
        await loadStatus();
      } catch (e) {
        setNote(e instanceof Error ? e.message : "That didn't work.");
      } finally {
        if (alive.current) setBusy("");
      }
    },
    [post, loadFolder, loadStatus, onOpenChat],
  );

  /** Delete the rows in the way — named one by one before anything happens. */
  const clearDns = useCallback(async () => {
    setBusy("dns");
    setNote("");
    try {
      const out = await post({ action: "folderClearDns" });
      const deleted = (out.deleted as string[]) ?? [];
      setConfirmDns(false);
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
      setTokenBox(false);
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
      setAdding(false);
      try {
        const data = await post({ action: "folderAddNode", name, pack, parentId: trail.length ? trail[trail.length - 1] : null });
        if (alive.current) setFolder(data.folder as Folder);
      } catch (e) {
        setNote(e instanceof Error ? e.message : "Couldn't add that folder.");
      }
    },
    [post, trail],
  );

  const columns = useMemo(() => {
    const out: { parentId: string | null; items: Node[] }[] = [{ parentId: null, items: roots(nodes) }];
    for (const nodeId of trail) {
      const items = childrenOf(nodes, nodeId);
      if (!items.length) break;
      out.push({ parentId: nodeId, items });
    }
    return out;
  }, [nodes, trail]);

  const nextStep = progress.next;

  return (
    <div className="cf-root" data-rail="client-folder">
      {/* The page introducing itself — every feature named, nothing behind a hover. */}
      <nav className="cf-rail" aria-label="What this folder can do">
        {RAIL.map((r) => {
          const Glyph = ICONS[r.icon];
          return (
            <button
              key={r.label}
              type="button"
              className={`cf-rail-item${half === r.half ? " is-on" : ""}`}
              onClick={() => setHalf(r.half)}
            >
              <Glyph width={18} height={18} className="cf-rail-glyph" />
              <span className="cf-rail-label">{r.label}</span>
              <span className="cf-rail-line">{r.line}</span>
            </button>
          );
        })}
      </nav>

      <div className="cf-switch" role="tablist" aria-label="Half">
        <button type="button" role="tab" aria-selected={half === "delivery"} className={half === "delivery" ? "is-on" : ""} onClick={() => setHalf("delivery")}>
          Get it live
        </button>
        <button type="button" role="tab" aria-selected={half === "details"} className={half === "details" ? "is-on" : ""} onClick={() => setHalf("details")}>
          Their details
        </button>
      </div>

      {note ? (
        <p className="cf-note" role="status">
          {note}
          <button type="button" className="cf-note-x" onClick={() => setNote("")} aria-label="Dismiss">
            <Icon.Close width={14} height={14} />
          </button>
        </p>
      ) : null}

      {half === "delivery" ? (
        <section className="cf-delivery" data-standout="delivery-ladder">
          <header className="cf-head">
            <div className="cf-score">
              {/* Real Magic UI components, restyled to Studio dark. */}
              <span className="cf-score-n" data-component="@magicui/number-ticker">
                <NumberTicker value={progress.done} />
              </span>
              <span className="cf-score-of">of {progress.total || 8} done</span>
            </div>
            <div className="cf-head-words">
              {/* The page's one h1: when this tab is open the folder IS the page,
                  and the shell's own title is a label, not a heading. */}
              <h1>{clientName ? `${clientName}'s website` : siteName}</h1>
              <p>{status ? deliveryNext(status.steps) : "Checking every step against GitHub and Cloudflare…"}</p>
            </div>
            <button type="button" className="cf-btn" onClick={() => void loadStatus()} disabled={busy === "status"}>
              <Icon.Refresh width={16} height={16} />
              {busy === "status" ? "Checking…" : "Check again"}
            </button>
          </header>

          <ol className="cf-steps">
            {(status?.steps ?? []).map((s) => {
              const isNext = nextStep?.id === s.id;
              return (
                <li key={s.id} className={`cf-step is-${s.state}${isNext ? " is-next" : ""}`}>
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
                    <button
                      type="button"
                      className={`cf-btn${isNext ? " is-primary" : ""}`}
                      {...(isNext ? { "data-primary": "true" } : {})}
                      disabled={s.state === "waiting" || busy === s.id}
                      onClick={() => void runStep(s)}
                    >
                      {busy === s.id ? "Working…" : s.action}
                    </button>
                  ) : s.state === "done" ? (
                    <span className="cf-done">
                      <Icon.Check width={16} height={16} /> Done
                    </span>
                  ) : null}
                  {isNext && s.state === "ready" ? (
                    <BorderBeam size={60} duration={7} colorFrom="#6f6bff" colorTo="#30d158" borderWidth={1} dataComponent="@magicui/border-beam" />
                  ) : null}
                </li>
              );
            })}
            {!status ? <li className="cf-step is-waiting">Reading GitHub and Cloudflare…</li> : null}
          </ol>

          {tokenBox ? (
            <div className="cf-token">
              <label htmlFor="cf-token-input">
                Cloudflare API token — the client&apos;s own account, or yours
                <span>
                  Make it at dash.cloudflare.com → My Profile → API Tokens, with Workers Scripts:Edit, Workers Routes:Edit and Zone:DNS:Edit. It is verified
                  with Cloudflare before anything is saved, then held as a secret on this folder. Nothing shows it again.
                </span>
              </label>
              <div className="cf-token-row">
                <input
                  id="cf-token-input"
                  type="password"
                  value={token}
                  autoComplete="off"
                  placeholder="Paste the token"
                  onChange={(e) => setToken(e.target.value)}
                />
                <button type="button" className="cf-btn is-primary" data-primary="true" onClick={() => void connect()} disabled={!token.trim() || busy === "account"}>
                  {busy === "account" ? "Verifying…" : "Verify & save"}
                </button>
                <button type="button" className="cf-btn" onClick={() => setTokenBox(false)}>
                  Not now
                </button>
              </div>
            </div>
          ) : null}

          {confirmDns ? (
            <div className="cf-token">
              <h4>Delete these records?</h4>
              <p>
                Cloudflare refuses a custom domain while an old host&apos;s record is sitting at the same name. These are the only rows in the way — the
                client&apos;s email (MX) and their proof of ownership (TXT) are not in this list and are not touched. The rows are read and judged again on the
                server before anything is deleted, so this cannot reach a row that is not in the way. <strong>DNS is live within seconds, and a delete cannot be
                undone from here.</strong>
              </p>
              <ul className="cf-doomed">
                {(status?.steps.find((x) => x.id === "dns")?.detail ?? "").split(" · ").filter(Boolean).map((row) => (
                  <li key={row}>{row}</li>
                ))}
              </ul>
              <div className="cf-token-row">
                <button type="button" className="cf-btn is-primary" data-primary="true" onClick={() => void clearDns()} disabled={busy === "dns"}>
                  {busy === "dns" ? "Deleting…" : "Delete them"}
                </button>
                <button type="button" className="cf-btn" onClick={() => setConfirmDns(false)}>
                  Leave them alone
                </button>
              </div>
            </div>
          ) : null}

          {showClicks && status?.clicks?.length ? (
            <div className="cf-clicks">
              <h4>The one step no API can do</h4>
              <p>
                Connecting the repository to Cloudflare Workers Builds is an OAuth grant between GitHub and Cloudflare. A person has to accept it — that is the
                whole point of the screen — so there is no call that can. Ask the Jarvis chat to drive it while your PC is on, or do these five yourself.
              </p>
              <ol>
                {status.clicks.map((c, i) => (
                  <li key={i}>
                    <span className="cf-click-where">{c.where}</span>
                    <span className="cf-click-do">{c.do}</span>
                    {c.careful ? <span className="cf-click-careful">Careful: {c.careful}</span> : null}
                  </li>
                ))}
              </ol>
              <button type="button" className="cf-btn" onClick={() => setShowClicks(false)}>
                Close these
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="cf-details">
          <div className="cf-headline">
            <label htmlFor="cf-headline-input">
              One line Jarvis should always know about this client
              <span>It survives every rebuild of the briefing and reaches every chat about this website.</span>
            </label>
            <input
              id="cf-headline-input"
              value={folder?.headline ?? ""}
              placeholder="Books 40 weddings a year · hates stock photography · pays on the 1st"
              onChange={(e) => setFolder((f) => (f ? { ...f, headline: e.target.value } : f))}
              onBlur={(e) => void post({ action: "folderHeadline", headline: e.target.value }).then((d) => setFolder(d.folder as Folder)).catch(() => {})}
            />
          </div>

          {/* Columns scroll across the top, the record sits full width beneath.
              Side by side overflowed the moment the panel was open — and the
              record is the half being read and typed into, so it gets the
              width rather than competing for it. */}
          <div className="cf-browser">
            <div className="cf-cols">
            {columns.map((col, level) => (
              <div className="cf-col" key={`${col.parentId ?? "root"}-${level}`}>
                <span className="cf-col-head">{level === 0 ? "This client" : nodeById(nodes, col.parentId ?? "")?.name ?? ""}</span>
                {col.items.map((n) => {
                  const Glyph = ICONS[n.icon] ?? Icon.Folder;
                  const filled = countFilled(n);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      className={`cf-row${trail[level] === n.id ? " is-on" : ""}`}
                      onClick={() => setTrail([...trail.slice(0, level), n.id])}
                    >
                      <Glyph width={16} height={16} className="cf-row-glyph" />
                      <span className="cf-row-name">{n.name}</span>
                      <span className="cf-row-count">{filled ? `${filled} filled` : "empty"}</span>
                    </button>
                  );
                })}
                {level === columns.length - 1 ? (
                  <button type="button" className="cf-row cf-row-add" onClick={() => setAdding(true)}>
                    <Icon.Plus width={16} height={16} className="cf-row-glyph" />
                    <span className="cf-row-name">Add a folder here</span>
                  </button>
                ) : null}
              </div>
            ))}
            </div>

            <div className="cf-record">
              {selected ? (
                <>
                  <header>
                    <h4>{selected.name}</h4>
                    <p>{pathOf(nodes, selected.id)}</p>
                  </header>
                  <dl>
                    {selected.fields.map((f) => (
                      <FieldRow key={f.id} field={f} onSave={(v) => void saveField(selected.id, f.id, v)} />
                    ))}
                  </dl>
                  <label className="cf-notes" htmlFor={`cf-notes-${selected.id}`}>
                    Notes
                    <textarea
                      id={`cf-notes-${selected.id}`}
                      defaultValue={selected.notes}
                      rows={3}
                      placeholder="Anything that does not fit a row"
                      onBlur={(e) => void post({ action: "folderNotes", nodeId: selected.id, notes: e.target.value }).then((d) => setFolder(d.folder as Folder)).catch(() => {})}
                    />
                  </label>
                </>
              ) : (
                <div className="cf-record-empty">
                  <h4>Their details, in one folder</h4>
                  <p>
                    Everything about this client in one place: who they are, who to call, the domain, the hosting account, the repo, what they pay, and the
                    access they gave you. Pick a folder on the left, or add one. The Jarvis chat reads this folder before it answers anything about them.
                  </p>
                  <button type="button" className="cf-btn is-primary" data-primary="true" onClick={() => setAdding(true)}>
                    Add a folder
                  </button>
                </div>
              )}
            </div>
          </div>

          {adding ? (
            <div className="cf-add">
              <h4>What kind of folder?</h4>
              <p>Each one arrives with the rows that kind of thing always has, so you fill in answers instead of designing a structure.</p>
              <div className="cf-add-grid">
                {addMenu().map((pk) => {
                  const Glyph = ICONS[pk.icon] ?? Icon.Folder;
                  return (
                    <button key={pk.id} type="button" className="cf-add-item" onClick={() => void addFolder(pk.id, pk.label)}>
                      <Glyph width={18} height={18} />
                      <span className="cf-add-label">{pk.label}</span>
                      <span className="cf-add-fields">{pk.fields.length ? `${pk.fields.length} rows` : "no rows, just a folder"}</span>
                    </button>
                  );
                })}
              </div>
              <button type="button" className="cf-btn" onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}

/**
 * One row of the record.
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
        {secret ? <span className="cf-field-tag">held · never sent to the chat</span> : null}
      </dt>
      <dd>
        {field.kind === "multiline" ? (
          <textarea
            rows={2}
            value={value}
            placeholder="—"
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => value !== field.value && onSave(value)}
          />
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
