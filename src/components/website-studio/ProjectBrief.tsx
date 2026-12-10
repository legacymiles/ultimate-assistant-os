"use client";

// ---------------------------------------------------------------------------
// "The project" — the one slab on a client's desk that says what their website
// was actually asked for, and keeps what they handed over with it.
//
// Four things, because four things is what the owner asked for and no more
// (src/lib/client-projects/brief.ts): the ORIGINAL prompt, an overview of what
// the site is for, where it lives, and the reference pictures and clips.
//
// The original prompt is shown read-only on purpose. It is the agreement the
// website was built on, and a box the owner can retype is a record that
// quietly becomes whatever they thought last. The overview is theirs to
// improve, because what a site is for genuinely gets clearer as it is built.
//
// Everything on it is filled in by itself when a build is recognised as a
// client's — this is where it lands, not where it is entered.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import { find, forgetReference, keepReference, referenceSrc, route } from "@/lib/client-projects/client";
import type { ProjectBrief, ProjectReference } from "@/lib/client-review/types";
import { Icon } from "../icons";

interface Props {
  /** The website: its project id, or its share token. */
  id: string;
  clientName: string;
}

const ACCEPT = "image/*,video/*";

export function ProjectBriefPanel({ id, clientName }: Props) {
  const [brief, setBrief] = useState<ProjectBrief | null>(null);
  const [projectId, setProjectId] = useState("");
  const [refs, setRefs] = useState<ProjectReference[]>([]);
  const [overview, setOverview] = useState("");
  const [showPrompt, setShowPrompt] = useState(false);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<ProjectReference | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const out = await find({ project: id });
      if (!alive.current || !out.project) return;
      setProjectId(out.project.id);
      setBrief(out.project.brief);
      setRefs(out.project.references ?? []);
      setOverview(out.project.brief?.overview ?? "");
    } catch (e) {
      if (alive.current) setNote(e instanceof Error ? e.message : "Couldn't read this project's brief.");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveOverview = useCallback(async () => {
    setBusy("overview");
    setNote("");
    try {
      const out = await route({ project: projectId || id, overview, source: "owner", forClient: true });
      if (alive.current && out.project) {
        setBrief(out.project.brief);
        setNote("Saved.");
      }
    } catch (e) {
      if (alive.current) setNote(e instanceof Error ? e.message : "That didn't save.");
    } finally {
      if (alive.current) setBusy("");
    }
  }, [id, overview, projectId]);

  const addFiles = useCallback(
    async (list: FileList | null) => {
      if (!list?.length) return;
      setNote("");
      for (const f of Array.from(list)) {
        setBusy(`ref:${f.name}`);
        try {
          const out = await keepReference({ project: projectId || id, file: f, source: "owner" });
          if (alive.current) setRefs(out.references);
        } catch (e) {
          if (alive.current) setNote(e instanceof Error ? e.message : `Couldn't keep ${f.name}.`);
        }
      }
      if (alive.current) setBusy("");
    },
    [id, projectId],
  );

  const forget = useCallback(
    async (r: ProjectReference) => {
      setBusy(`drop:${r.id}`);
      try {
        const out = await forgetReference(projectId || id, r.id);
        if (alive.current) setRefs(out.references);
      } catch (e) {
        if (alive.current) setNote(e instanceof Error ? e.message : "That reference wouldn't go.");
      } finally {
        if (alive.current) setBusy("");
      }
    },
    [id, projectId],
  );

  const where = brief?.where ?? {};
  const whereRows: [string, string][] = [
    ["Repository", where.repo ?? ""],
    ["On the PC", where.path ?? ""],
    ["Preview", where.previewUrl ?? ""],
    ["Live", where.liveUrl ?? ""],
  ];
  const known = whereRows.filter(([, v]) => v);

  return (
    <section className="cf-proj" aria-labelledby="cf-proj-h" data-rail="project-brief">
      <header className="cf-proj-top">
        <span className="cf-proj-ico" aria-hidden>
          <Icon.Note width={18} height={18} />
        </span>
        <h2 id="cf-proj-h">The project</h2>
        <span className="cf-proj-sub">
          {brief
            ? `What ${clientName || "this client"} asked for, kept as they asked for it`
            : "Nothing filed yet — say a build is for this client and it lands here"}
        </span>
      </header>

      <div className="cf-proj-grid">
        <div className="cf-proj-cell">
          <label className="cf-proj-label" htmlFor="cf-proj-overview">
            What it is for
          </label>
          <textarea
            id="cf-proj-overview"
            className="cf-proj-text"
            value={overview}
            onChange={(e) => setOverview(e.target.value)}
            placeholder="Its purpose and its main features, in a few lines."
            rows={4}
            maxLength={4000}
          />
          <button
            type="button"
            className="cf-btn"
            onClick={() => void saveOverview()}
            disabled={busy === "overview" || overview === (brief?.overview ?? "")}
          >
            {busy === "overview" ? "Saving…" : "Save the overview"}
          </button>
        </div>

        <div className="cf-proj-cell">
          <span className="cf-proj-label">Where it lives</span>
          {known.length ? (
            <dl className="cf-proj-where">
              {known.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>
                    {/^https?:\/\//.test(v) ? (
                      <a href={v} target="_blank" rel="noreferrer">
                        {v}
                      </a>
                    ) : (
                      v
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="cf-proj-empty">
              No repository or address on this project yet. A build fills these in as it goes, and Jarvis or Claude Code can
              write them any time.
            </p>
          )}
        </div>
      </div>

      {brief?.prompt ? (
        <div className="cf-proj-brief">
          <button type="button" className="cf-proj-reveal" onClick={() => setShowPrompt((v) => !v)} aria-expanded={showPrompt}>
            <Icon.Note width={15} height={15} />
            {showPrompt ? "Hide the original brief" : "Read the original brief"}
            <em>
              {brief.firstAt ? `written ${brief.firstAt.slice(0, 10)}` : ""}
              {brief.signal ? ` · you said “${brief.signal}”` : ""}
            </em>
          </button>
          {showPrompt && (
            <>
              <p className="cf-proj-kept">Kept exactly as it was asked for — later changes are added underneath, never over it.</p>
              <pre className="cf-proj-pre">{brief.prompt}</pre>
            </>
          )}
        </div>
      ) : null}

      <div className="cf-proj-refs">
        <div className="cf-proj-refs-top">
          <span className="cf-proj-label">
            References they gave{refs.length ? ` (${refs.length})` : ""}
          </span>
          <button type="button" className="cf-btn" onClick={() => file.current?.click()} disabled={busy.startsWith("ref:")}>
            <Icon.Plus width={14} height={14} />
            {busy.startsWith("ref:") ? "Keeping…" : "Add pictures or clips"}
          </button>
          <input
            ref={file}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
        {refs.length ? (
          <ul className="cf-proj-tiles">
            {refs.map((r) => (
              <li key={r.id}>
                <button type="button" className="cf-proj-tile" onClick={() => setOpen(r)} title={`Open ${r.name}`}>
                  {r.thumb ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={r.thumb} alt="" loading="lazy" />
                  ) : r.kind === "image" ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={referenceSrc(projectId || id, r.id)} alt="" loading="lazy" />
                  ) : (
                    <span className="cf-proj-tile-blank" aria-hidden>
                      <Icon.Play width={22} height={22} />
                    </span>
                  )}
                  <span className="cf-proj-tile-name">{r.name}</span>
                  <span className="cf-proj-tile-kind">{r.kind === "video" ? "Clip" : "Picture"}</span>
                </button>
                <button
                  type="button"
                  className="cf-proj-drop"
                  onClick={() => void forget(r)}
                  disabled={busy === `drop:${r.id}`}
                  aria-label={`Remove ${r.name}`}
                  title={`Remove ${r.name}`}
                >
                  <Icon.Close width={13} height={13} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="cf-proj-empty">
            Nothing yet. Pictures and clips attached when you describe a build for this client are kept here automatically — and
            you can drop more in any time.
          </p>
        )}
      </div>

      {note ? (
        <p className="cf-note" role="status">
          {note}
          <button type="button" className="cf-note-x" onClick={() => setNote("")} aria-label="Dismiss this message" title="Dismiss">
            <Icon.Close width={14} height={14} />
          </button>
        </p>
      ) : null}

      {open ? (
        <div className="cf-sheet-wrap" role="dialog" aria-modal="true" aria-label={open.name}>
          <button type="button" className="cf-sheet-back" onClick={() => setOpen(null)} aria-label="Close" title="Close" />
          <section className="cf-sheet cf-proj-view">
            <header className="cf-sheet-top">
              <h2>{open.name}</h2>
              <button type="button" className="cf-sheet-x" onClick={() => setOpen(null)} aria-label="Close" title="Close">
                <Icon.Close width={16} height={16} />
              </button>
            </header>
            {open.kind === "video" ? (
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <video className="cf-proj-full" src={referenceSrc(projectId || id, open.id)} controls playsInline />
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img className="cf-proj-full" src={referenceSrc(projectId || id, open.id)} alt={open.name} />
            )}
            <p className="cf-sheet-line">
              {open.note ? `${open.note} · ` : ""}
              {open.kind === "video" ? "Clip" : "Picture"}
              {open.bytes ? ` · ${Math.max(1, Math.round(open.bytes / 1024))} KB` : ""} · kept{" "}
              {open.at.slice(0, 10)} ·{" "}
              {open.source === "claude-code" ? "from Claude Code" : open.source === "jarvis" ? "from a chat with Jarvis" : "added by you"}
            </p>
          </section>
        </div>
      ) : null}
    </section>
  );
}
