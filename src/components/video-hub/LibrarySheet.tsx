"use client";

// ---------------------------------------------------------------------------
// One video: watch it, fix what it's filed as, see where it went, and send it
// on: to a calendar, to a planned video, back to the deck, or off the shelf.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { boardNow, useBoardState } from "@/components/social-personas/useBoard";
import { deleteFromGallery, getBlob, prettyBytes } from "@/lib/studio/gallery";
import { PLATFORM_NAME, type Draft, type Persona } from "@/lib/social-personas/types";
import { itemById } from "@/lib/video-hub/catalog";
import { editVideo, loadDeck, mediaUrl, playableUrl, posterOf, removeVideo, useHub } from "@/lib/video-hub/client";
import type { VideoView } from "@/lib/video-hub/library";
import type { VideoRecord } from "@/lib/video-hub/types";
import { Icon } from "../icons";
import { DraftRow } from "./DraftSheet";
import { editDraft, planVideo, putVideo } from "./planMoves";
import { Btn, Chips, Field, hueStyle, Sheet, StateChip, clock, dayText, type Flash, type PageProps } from "./ui";
import "./planner.css";
import "./library.css";

const SOURCE: Record<VideoRecord["source"], string> = { studio: "Made here", upload: "Added by you", test: "Registry test clip" };

export function lengthText(sec: number | undefined): string | null {
  if (!sec || !Number.isFinite(sec)) return null;
  const s = Math.max(1, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function fileName(v: VideoRecord): string {
  const stem = v.title.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "video";
  return `${stem}.${/webm/.test(v.mime) ? "webm" : /quicktime/.test(v.mime) ? "mov" : "mp4"}`;
}

/** Every draft this clip is the video for. */
function draftsUsing(v: VideoRecord): { persona: Persona; draft: Draft }[] {
  return boardNow().personas.flatMap((persona) => persona.drafts.filter((d) => d.videoId === v.id || (v.mediaKey && d.media?.key === v.mediaKey)).map((draft) => ({ persona, draft })));
}

const pending = (d: Draft) => d.stage !== "posted" && (Boolean(d.scheduledAt) || d.results.some((r) => r.status === "queued" || r.status === "publishing"));

export function LibrarySheet({ view, types, flash, go, onClose, onOpenDraft }: { view: VideoView; types: string[]; flash: Flash; go: PageProps["go"]; onClose: () => void; onOpenDraft: (personaId: string, draftId: string) => void }) {
  const v = view.video;
  const { board } = useBoardState();
  const imported = useHub((s) => s.registry.imported);
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  const [broken, setBroken] = useState(false);
  const [title, setTitle] = useState(v.title);
  const [type, setType] = useState(v.contentType);
  const [tags, setTags] = useState(v.tags.join(", "));
  const [saving, setSaving] = useState<string | null>(null);
  const [panel, setPanel] = useState<"plan" | "use" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let gone = false;
    let made: string | null = null;
    setSrc(undefined);
    setBroken(false);
    void playableUrl(v).then((url) => {
      if (gone) {
        if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
        return;
      }
      made = url;
      setSrc(url);
    });
    return () => {
      gone = true;
      if (made?.startsWith("blob:")) URL.revokeObjectURL(made);
    };
    // A beat of the hub hands over a new record object for the same clip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.id, v.mediaKey]);

  useEffect(() => setTitle(v.title), [v.title]);
  useEffect(() => setType(v.contentType), [v.contentType]);
  const tagText = v.tags.join(", ");
  useEffect(() => setTags(tagText), [tagText]);

  const save = async (key: string, patch: Partial<VideoRecord>) => {
    setSaving(key);
    const r = await editVideo(v.id, patch);
    setSaving(null);
    if (!r.ok) flash(r.error, true);
    return r.ok;
  };
  const saveTitle = async () => {
    const t = title.trim();
    if (!t) return setTitle(v.title);
    if (t !== v.title && !(await save("title", { title: t }))) setTitle(v.title);
  };
  const saveType = async () => {
    const t = type.trim();
    if (!t) return setType(v.contentType);
    if (t !== v.contentType && !(await save("type", { contentType: t }))) setType(v.contentType);
  };
  const saveTags = async () => {
    const list = [...new Set(tags.split(/[,#\n]/).map((t) => t.trim().toLowerCase()).filter(Boolean))];
    if (list.join() !== v.tags.join() && !(await save("tags", { tags: list }))) setTags(tagText);
  };
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
  };

  const uses = useMemo(
    () => board.personas.flatMap((persona) => persona.drafts.filter((d) => d.videoId === v.id || (v.mediaKey && d.media?.key === v.mediaKey)).map((draft) => ({ persona, draft }))),
    [board, v.id, v.mediaKey],
  );
  const openDrafts = useMemo(() => board.personas.flatMap((persona) => persona.drafts.filter((d) => !d.media && !d.videoId && d.stage !== "posted").map((draft) => ({ persona, draft }))), [board]);

  const names = (ids: (string | undefined)[]) => ids.filter((x): x is string => Boolean(x)).map((id) => itemById(id, imported)?.name ?? "Something no longer in the registry");
  const recipe = [
    { k: "Workflow", v: names([v.recipe.workflow]) },
    { k: "Style", v: names([v.recipe.style]) },
    { k: "Skills", v: names(v.recipe.skills) },
  ].filter((r) => r.v.length);

  const planOn = (personaId: string) => {
    const r = planVideo(v, personaId);
    if (!r.ok) return flash(r.text, true);
    flash(["It's planned and ready. Give it a day and time.", ...r.warnings].join(" "));
    onOpenDraft(personaId, r.draftId);
  };
  const giveTo = async (personaId: string, draftId: string) => {
    setBusy(true);
    const r = await putVideo(v, draftId);
    setBusy(false);
    flash(r.text, !r.ok);
    if (r.ok) onOpenDraft(personaId, draftId);
  };
  const again = () => {
    loadDeck({ recipe: v.recipe, prompt: v.prompt || v.title, channelId: view.persona?.id ?? v.channelId });
    onClose();
    go("home");
  };
  const download = async () => {
    const a = document.createElement("a");
    const name = fileName(v);
    const blob = v.mediaKey ? null : await getBlob(v.id);
    if (!v.mediaKey && !blob) return flash("This clip is only on the device that made it. Download it there.", true);
    const url = blob ? URL.createObjectURL(blob) : mediaUrl(v.mediaKey!, name);
    a.href = url;
    a.download = name;
    a.click();
    if (blob) window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(v.prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      flash("The clipboard is blocked here. Select the prompt and copy it instead.", true);
    }
  };
  const blocked = uses.filter((u) => pending(u.draft));
  const remove = async () => {
    // Read again at the moment of deleting: it may have been scheduled from another screen.
    const now = draftsUsing(v);
    if (now.some((u) => pending(u.draft))) return flash("It's on the calendar. Take that video off the calendar first, then delete this.", true);
    setBusy(true);
    const r = await removeVideo(v);
    if (!r.ok) {
      setBusy(false);
      return flash(r.error, true);
    }
    await deleteFromGallery(v.id);
    // Plans that were going to use it say plainly that they need a video again.
    for (const u of now) if (u.draft.stage !== "posted") editDraft(u.draft.id, { videoId: undefined, media: null, ...(u.draft.stage === "ready" ? { stage: "film" as const } : {}) });
    flash(`"${v.title}" was deleted.`);
    onClose();
  };

  const wide = (v.width ?? 16) >= (v.height ?? 9);
  const facts: [string, string][] = [
    ["Made", `${dayText(v.createdAt)}, ${new Date(v.createdAt).getFullYear()}, ${clock(v.createdAt)}`],
    ["Length", lengthText(v.durationSec) ?? "Unknown"],
    ["Resolution", v.width && v.height ? `${v.width} x ${v.height}` : "Unknown"],
    ["Size", v.bytes ? prettyBytes(v.bytes) : "Unknown"],
    ["Kept", v.mediaKey ? "On every device" : "Only on the device that made it"],
    ["Came from", SOURCE[v.source]],
    ...(v.spec ? ([["Settings", v.spec]] as [string, string][]) : []),
  ];

  return (
    <Sheet
      title={v.title}
      onClose={onClose}
      wide
      footer={
        panel === "delete" ? (
          blocked.length ? (
            <div className="pl-sure" role="alert">
              <p>{`It's the video for "${blocked[0].draft.title || "Untitled"}" on ${blocked[0].persona.name}, which is on the calendar. Take that off the calendar first, or its post would fail.`}</p>
              <Btn onClick={() => onOpenDraft(blocked[0].persona.id, blocked[0].draft.id)}>Open it</Btn>
              <Btn onClick={() => setPanel(null)}>Keep the video</Btn>
            </div>
          ) : (
            <div className="pl-sure" role="alert">
              <p>{`Delete this video, its stored copy and cover, and the copy on this device? ${uses.some((u) => u.draft.stage !== "posted") ? "The planned video using it will need another. " : ""}A scheduled post using it would fail. This can't be undone.`}</p>
              <Btn tone="bad" disabled={busy} onClick={() => void remove()}>
                {busy ? "Deleting" : "Delete it"}
              </Btn>
              <Btn onClick={() => setPanel(null)}>Keep it</Btn>
            </div>
          )
        ) : (
          <>
            <Btn tone="ghost" onClick={() => setPanel("delete")}>
              <Icon.Trash width={14} height={14} /> Delete
            </Btn>
            <span className="pl-grow" />
            <Btn onClick={() => void download()}>
              <Icon.Download width={14} height={14} /> Download
            </Btn>
            <Btn onClick={again}>
              <Icon.Sparkles width={14} height={14} /> Make another like it
            </Btn>
          </>
        )
      }
    >
      <div className={`lb-player ${wide ? "is-wide" : "is-tall"}`} style={v.width && v.height ? ({ ["--ar" as string]: v.width / v.height } as CSSProperties) : undefined}>
        {src === undefined ? (
          <span className="vh-skel" aria-label="Loading the video" />
        ) : src && !broken ? (
          <video src={src} controls playsInline preload="metadata" poster={posterOf(v) ?? undefined} aria-label={v.title} onError={() => setBroken(true)} />
        ) : (
          <div className="lb-player-no">
            <Icon.Film width={24} height={24} />
            <p>{broken ? "This clip's file couldn't be opened. It may have been removed from storage." : "This clip is only on the device that made it. Open Video Studio there once and it's stored for every device."}</p>
          </div>
        )}
      </div>

      <div className="lb-acts">
        <Btn tone={view.draft ? "plain" : "hot"} aria-expanded={panel === "plan"} onClick={() => setPanel(panel === "plan" ? null : "plan")}>
          <Icon.Calendar width={14} height={14} /> {view.draft ? "Plan it again" : "Plan it"}
        </Btn>
        <Btn aria-expanded={panel === "use"} onClick={() => setPanel(panel === "use" ? null : "use")}>
          <Icon.Film width={14} height={14} /> Use for a planned video
        </Btn>
      </div>
      {panel === "plan" && (
        <section className="lb-panel" aria-label="Plan it on a channel">
          {board.personas.length ? (
            <>
              <p>Which channel is it for?</p>
              <div className="pl-wrap">
                <Chips label="Channel" value="" onChange={(id) => planOn(id)} options={board.personas.map((p) => ({ id: p.id, label: p.name, hue: p.hue }))} />
              </div>
            </>
          ) : (
            <p>
              There's no channel to plan it on yet.{" "}
              <button type="button" className="pl-link" onClick={() => { onClose(); go("home"); }}>
                Add one on Home
              </button>
            </p>
          )}
        </section>
      )}
      {panel === "use" && (
        <section className="lb-panel" aria-label="Planned videos without a clip">
          {!v.mediaKey ? (
            <p>It has to be stored before a post can use it. Open Video Studio once on the device that made it.</p>
          ) : openDrafts.length ? (
            <div className="lb-drafts">
              {openDrafts.map((u) => (
                <DraftRow key={u.draft.id} persona={u.persona} draft={u.draft} disabled={busy} onClick={() => void giveTo(u.persona.id, u.draft.id)} />
              ))}
            </div>
          ) : (
            <p>Every planned video already has its clip. Use Plan it to start a new one.</p>
          )}
        </section>
      )}

      <div className="pl-ed">
        <div className="pl-col">
          <Field label="Name" hint={saving === "title" ? "Saving" : undefined}>
            <input className="vh-input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} onBlur={() => void saveTitle()} onKeyDown={onEnter} />
          </Field>
          {view.draft ? (
            <div className="vh-field">
              <span className="vh-field-l">Channel</span>
              <span className="lb-ch" style={hueStyle(view.persona?.hue ?? 190)}>
                <i aria-hidden /> {view.persona?.name}
              </span>
              <span className="vh-field-h">It follows its planned video. Move that to change the channel.</span>
            </div>
          ) : (
            <Field label="Channel" hint={saving === "channel" ? "Saving" : undefined}>
              <select className="vh-input" value={view.persona?.id ?? ""} disabled={saving === "channel"} onChange={(e) => void save("channel", { channelId: e.target.value || null })}>
                <option value="">No channel</option>
                {board.personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Content type" hint={saving === "type" ? "Saving" : undefined}>
            <input className="vh-input" value={type} maxLength={60} list="lb-types" onChange={(e) => setType(e.target.value)} onBlur={() => void saveType()} onKeyDown={onEnter} />
          </Field>
          <datalist id="lb-types">
            {types.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <Field label="Tags" hint={saving === "tags" ? "Saving" : "Separate them with commas. Up to 12."}>
            <input className="vh-input" value={tags} onChange={(e) => setTags(e.target.value)} onBlur={() => void saveTags()} onKeyDown={onEnter} />
          </Field>
        </div>

        <div className="pl-col">
          <section className="pl-part">
            <h3>Publishing</h3>
            <StateChip state={view.state} label={view.stateLabel} />
            {uses.length > 0 && (
              <div className="lb-drafts">
                {uses.map((u) => (
                  <DraftRow key={u.draft.id} persona={u.persona} draft={u.draft} onClick={() => onOpenDraft(u.persona.id, u.draft.id)} />
                ))}
              </div>
            )}
            {uses.flatMap((u) =>
              u.draft.results
                .filter((r) => r.url)
                .map((r) => {
                  const a = u.persona.accounts.find((x) => x.id === r.accountId);
                  return (
                    <a key={`${u.draft.id}${r.accountId}`} href={r.url} target="_blank" rel="noreferrer">
                      {a ? `View on ${PLATFORM_NAME[a.platform]}` : "View the post"}
                    </a>
                  );
                }),
            )}
            {!uses.length && <p className="vh-mut">Not on any channel's plan yet.</p>}
          </section>
          <section className="pl-part">
            <h3>Made with</h3>
            {recipe.length ? (
              <dl className="pl-dl">
                {recipe.map((r) => (
                  <div key={r.k}>
                    <dt>{r.k}</dt>
                    <dd>{r.v.join(", ")}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="vh-mut">{v.source === "upload" ? "Added from a file, so there's no recipe." : "No recipe was saved with it."}</p>
            )}
          </section>
          <section className="pl-part">
            <h3>Details</h3>
            <dl className="pl-dl">
              {facts.map(([k, val]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{val}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>

      {v.prompt && (
        <section className="lb-prompt">
          <div className="vh-row">
            <h3>Prompt</h3>
            <Btn size="sm" onClick={() => void copy()}>
              <Icon.Copy width={13} height={13} /> <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
            </Btn>
          </div>
          <p tabIndex={0}>{v.prompt}</p>
        </section>
      )}
    </Sheet>
  );
}
