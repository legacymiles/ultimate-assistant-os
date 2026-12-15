"use client";

// The brief sheet a workflow card opens — OpenArt Director's 992×626 intake:
// a stacked example carousel on the left, the workflow's own questions on the
// #1B1D1F side, one pink-to-violet button. Each workflow asks for what ITS
// director needs (a song for a music video, product shots for an ad, the cast
// for a drama) — the slots come from the skill, not from this file.

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, ImagePlus, Loader2, PenLine, UserPlus, Users, X } from "lucide-react";
import { useCharacters } from "@/lib/studio/useCharacters";
import { galleryFor } from "@/lib/video-director/workflows";
import { tokenFor } from "@/lib/video-director/director";
import { newId, shrinkImage, storeFile } from "@/lib/video-director/client";
import type { CastMember, DirectorWorkflow, IntakeSlot, Production, RefItem, RefRole, SlotKind } from "@/lib/video-director/types";

const ROLE_OF: Partial<Record<SlotKind, RefRole>> = { product: "object", style: "style", location: "location", song: "music", footage: "footage" };
const LIMIT: Partial<Record<SlotKind, number>> = { story: 5000, direction: 500, pitch: 300, name: 80 };

interface Upload {
  id: string;
  kind: SlotKind;
  file: File;
  thumb?: string;
}

export function IntakeModal({ workflow, workflows, story, onClose, onCreate }: { workflow: DirectorWorkflow; workflows: DirectorWorkflow[]; story?: string; onClose: () => void; onCreate: (p: Production) => Promise<void> }) {
  const w = workflow;
  const pics = useMemo(() => galleryFor(w, workflows), [w, workflows]);
  const [i, setI] = useState(0);
  const [mode, setMode] = useState(w.modes?.[0]?.id);
  const [answers, setAnswers] = useState<Partial<Record<SlotKind, string>>>(() => (story ? { [w.intake.some((s) => s.kind === "story") ? "story" : w.intake.some((s) => s.kind === "direction") ? "direction" : "pitch"]: story } : {}));
  const [cast, setCast] = useState<CastMember[]>([]);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [picker, setPicker] = useState(false);
  const [describing, setDescribing] = useState(false);
  const [desc, setDesc] = useState({ name: "", text: "" });
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const { characters } = useCharacters();
  const fileFor = useRef<SlotKind | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") (picker ? setPicker(false) : describing ? setDescribing(false) : onClose());
      if (e.key === "ArrowRight" && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLInputElement)) setI((x) => (x + 1) % pics.length);
      if (e.key === "ArrowLeft" && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLInputElement)) setI((x) => (x - 1 + pics.length) % pics.length);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose, pics.length, picker, describing]);

  const castSlot = w.intake.find((s) => s.kind === "cast");
  const castMax = castSlot?.max ?? 4;
  const required = w.intake.filter((s) => !s.optional);
  const missing = required.filter((s) => {
    if (s.kind === "cast") return cast.length === 0;
    if (s.kind === "song") return !answers.song?.trim() && !uploads.some((u) => u.kind === "song");
    if (s.kind === "product" || s.kind === "style" || s.kind === "location" || s.kind === "footage") return !uploads.some((u) => u.kind === s.kind) && !answers[s.kind]?.trim();
    return !answers[s.kind]?.trim();
  });

  const pickFiles = (kind: SlotKind) => {
    fileFor.current = kind;
    const input = fileInput.current!;
    input.accept = kind === "song" ? "audio/*" : kind === "footage" ? "video/*" : "image/*";
    input.multiple = kind !== "song" && kind !== "footage";
    input.click();
  };

  const onFiles = async (files: FileList | null) => {
    const kind = fileFor.current;
    if (!files?.length || !kind) return;
    setErr("");
    for (const file of [...files].slice(0, 8)) {
      try {
        if (kind === "cast") {
          if (cast.length >= castMax) break;
          const thumb = await shrinkImage(file, 768);
          const name = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").slice(0, 30) || "New person";
          setCast((c) => [...c, { token: tokenFor(name, c.map((x) => x.token)), name, role: "", images: [thumb], source: "upload" }]);
        } else {
          const thumb = file.type.startsWith("image/") ? await shrinkImage(file, 768) : undefined;
          setUploads((u) => [...u, { id: newId("ref"), kind, file, thumb }]);
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "That file couldn't be read.");
      }
    }
    if (fileInput.current) fileInput.current.value = "";
  };

  const submit = async () => {
    if (missing.length) return setErr(`Still needed: ${missing.map((s) => s.label.replace(/\?$/, "").toLowerCase()).join(", ")}.`);
    setBusy("Setting up your production…");
    setErr("");
    try {
      const id = newId("prod");
      const refs: RefItem[] = [];
      for (const u of uploads) {
        const ext = (u.file.name.split(".").pop() || "").toLowerCase();
        let key: string | undefined;
        if (!u.thumb) {
          setBusy(`Uploading ${u.file.name}…`);
          key = await storeFile("prod", id, `${u.id}.${ext || (u.kind === "song" ? "mp3" : "mp4")}`, u.file);
        }
        refs.push({ id: u.id, name: u.file.name, kind: u.file.type.startsWith("audio/") ? "audio" : u.file.type.startsWith("video/") ? "video" : "image", role: ROLE_OF[u.kind] ?? "ask", thumb: u.thumb, key });
      }
      const words = (answers.story || answers.direction || answers.pitch || "").trim();
      const title = answers.name?.trim() ? `${answers.name.trim()} — ${w.name}` : words ? words.split(/[.!?\n]/)[0].slice(0, 64) : `New ${w.name}`;
      const now = new Date().toISOString();
      await onCreate({
        id,
        title,
        workflowId: w.id,
        mode,
        stage: cast.length ? "cast" : "concept",
        createdAt: now,
        updatedAt: now,
        intake: answers,
        cast,
        refs,
        scenes: [],
        turns: [],
        notes: "",
        cover: w.image,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "It couldn't be set up.");
      setBusy("");
    }
  };

  const verb = w.cta.replace(/^Direct my |^Create my /, "");

  return (
    <div className="vd-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="vd-modal" role="dialog" aria-modal="true" aria-labelledby="vd-intake-h">
        <button type="button" className="vd-close" onClick={onClose} aria-label="Close" title="Close">
          <X size={20} />
        </button>
        <div className="vd-modal-left">
          <div>
            <h2 id="vd-intake-h" className="vd-grad-text">
              Turn your idea into a <span className="vd-pink-text">{w.name}</span>
            </h2>
            <p>{w.tagline}</p>
          </div>
          <div className="vd-carousel" aria-roledescription="carousel" aria-label={`${w.name} examples`}>
            {pics.length > 2 && (
              <div className="vd-car-card back" aria-hidden>
                <img src={pics[(i + 2) % pics.length]} alt="" />
              </div>
            )}
            {pics.length > 1 && (
              <>
                <div className="vd-car-card side" style={{ transform: "translateX(-150px) scale(0.86)" }} aria-hidden>
                  <img src={pics[(i - 1 + pics.length) % pics.length]} alt="" />
                </div>
                <div className="vd-car-card side" style={{ transform: "translateX(150px) scale(0.86)" }} aria-hidden>
                  <img src={pics[(i + 1) % pics.length]} alt="" />
                </div>
              </>
            )}
            <div className="vd-car-card" style={{ zIndex: 1 }}>
              <img src={pics[i]} alt={`${w.name} example ${i + 1}`} />
              <span className="vd-car-pill">Example</span>
            </div>
            {pics.length > 1 && (
              <>
                <button type="button" className="vd-car-nav prev" onClick={() => setI((x) => (x - 1 + pics.length) % pics.length)} aria-label="Previous example" title="Previous example">
                  <ChevronLeft size={20} />
                </button>
                <button type="button" className="vd-car-nav next" onClick={() => setI((x) => (x + 1) % pics.length)} aria-label="Next example" title="Next example">
                  <ChevronRight size={20} />
                </button>
              </>
            )}
          </div>
          <div className="vd-car-dots">
            {pics.map((_, k) => (
              <button key={k} type="button" aria-current={k === i} aria-label={`Example ${k + 1}`} onClick={() => setI(k)}>
                <i />
              </button>
            ))}
          </div>
        </div>

        <div className="vd-modal-right">
          <div className="vd-form">
            {w.modes && (
              <div>
                <div className="vd-field-label">What kind?</div>
                <div className="vd-modes">
                  {w.modes.map((m) => (
                    <button key={m.id} type="button" className="vd-mode" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                      <b>{m.name}</b>
                      <span>{m.blurb}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {w.intake.map((slot) => (
              <Slot
                key={slot.kind + slot.label}
                slot={slot}
                value={answers[slot.kind] ?? ""}
                onValue={(v) => setAnswers((a) => ({ ...a, [slot.kind]: v }))}
                cast={cast}
                castMax={castMax}
                uploads={uploads.filter((u) => u.kind === slot.kind)}
                onPickFiles={() => pickFiles(slot.kind)}
                onImport={() => setPicker(true)}
                onDescribe={() => setDescribing(true)}
                onRemoveCast={(t) => setCast((c) => c.filter((x) => x.token !== t))}
                onRemoveUpload={(id) => setUploads((u) => u.filter((x) => x.id !== id))}
              />
            ))}
            {err && <p className="vd-note" role="alert">{err}</p>}
          </div>
          <div className="vd-modal-foot">
            <button type="button" className="vd-cta" data-primary onClick={submit} disabled={Boolean(busy)}>
              {busy ? <Loader2 size={18} className="vd-spin" aria-hidden /> : null}
              {busy || w.cta}
              {!busy && <ArrowRight size={18} aria-hidden />}
            </button>
            <p>Opens your {verb} production. Nothing renders until you say yes.</p>
          </div>
        </div>

        {picker && (
          <div className="vd-pop" role="dialog" aria-label="Import from your cast">
            <header>
              Import from your cast ({cast.length}/{castMax})
              <button type="button" className="vd-btn" onClick={() => setPicker(false)}>
                Done
              </button>
            </header>
            {characters.length ? (
              <div className="vd-pop-list">
                {characters.map((c) => {
                  const on = cast.some((x) => x.token === c.token);
                  return (
                    <button
                      key={c.token}
                      type="button"
                      aria-pressed={on}
                      style={on ? { borderColor: "var(--vd-pink)", boxShadow: "0 0 0 2px var(--vd-pink)" } : undefined}
                      onClick={() =>
                        setCast((list) =>
                          on ? list.filter((x) => x.token !== c.token) : list.length >= castMax ? list : [...list, { token: c.token, name: c.name, role: c.role || "", images: c.images.slice(0, 3), source: "library", description: c.appearance }],
                        )
                      }
                    >
                      {c.images[0] ? <img src={c.images[0]} alt="" /> : <div style={{ aspectRatio: 1, display: "grid", placeItems: "center" }}>{c.name[0]}</div>}
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="vd-pop-empty">
                <b>No cast yet.</b> People you name in Jarvis › Photos show up here with their reference faces. You can upload a face or describe someone instead.
              </div>
            )}
          </div>
        )}

        {describing && (
          <div className="vd-pop" role="dialog" aria-label="Describe someone">
            <header>
              Describe someone
              <button type="button" className="vd-btn" onClick={() => setDescribing(false)}>
                Cancel
              </button>
            </header>
            <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="vd-box">
                <input placeholder="Name, e.g. Maya" value={desc.name} onChange={(e) => setDesc((d) => ({ ...d, name: e.target.value.slice(0, 40) }))} aria-label="Name" />
              </div>
              <div className="vd-box">
                <textarea placeholder="Age, face, hair, build, signature outfit — what the camera sees" value={desc.text} onChange={(e) => setDesc((d) => ({ ...d, text: e.target.value.slice(0, 500) }))} aria-label="Appearance" />
              </div>
              <button
                type="button"
                className="vd-cta"
                disabled={!desc.name.trim() || desc.text.trim().length < 12 || cast.length >= castMax}
                onClick={() => {
                  setCast((c) => [...c, { token: tokenFor(desc.name, c.map((x) => x.token)), name: desc.name.trim(), role: "", images: [], source: "described", description: desc.text.trim() }]);
                  setDesc({ name: "", text: "" });
                  setDescribing(false);
                }}
              >
                Add to the cast
              </button>
            </div>
          </div>
        )}
        <input ref={fileInput} type="file" hidden onChange={(e) => onFiles(e.target.files)} />
      </div>
    </div>
  );
}

function Slot({
  slot,
  value,
  onValue,
  cast,
  castMax,
  uploads,
  onPickFiles,
  onImport,
  onDescribe,
  onRemoveCast,
  onRemoveUpload,
}: {
  slot: IntakeSlot;
  value: string;
  onValue: (v: string) => void;
  cast: CastMember[];
  castMax: number;
  uploads: Upload[];
  onPickFiles: () => void;
  onImport: () => void;
  onDescribe: () => void;
  onRemoveCast: (token: string) => void;
  onRemoveUpload: (id: string) => void;
}) {
  const lim = LIMIT[slot.kind];
  const opt = slot.optional ? <small>Optional</small> : null;

  if (slot.kind === "cast") {
    return (
      <div>
        <div className="vd-field-label">
          {slot.label}
          <small>
            {cast.length}/{castMax}
            {slot.optional ? " · optional" : ""}
          </small>
        </div>
        <div className="vd-slot-row">
          {cast.map((c) => (
            <div key={c.token} className={`vd-face${c.images[0] ? "" : " described"}`}>
              {c.images[0] ? <img src={c.images[0]} alt="" /> : <PenLine size={22} aria-hidden />}
              <span>{c.name}</span>
              <button type="button" className="vd-face-x" onClick={() => onRemoveCast(c.token)} aria-label={`Remove ${c.name}`} title={`Remove ${c.name}`}>
                <i>×</i>
              </button>
            </div>
          ))}
          {cast.length < castMax && (
            <>
              <button type="button" className="vd-slot-add" onClick={onImport}>
                <Users size={22} aria-hidden />
                Import cast
              </button>
              <button type="button" className="vd-slot-add" onClick={onPickFiles}>
                <UserPlus size={22} aria-hidden />
                Upload a face
              </button>
              <button type="button" className="vd-slot-add" onClick={onDescribe}>
                <PenLine size={22} aria-hidden />
                Describe someone
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  if (slot.kind === "vibe") {
    return (
      <div>
        <div className="vd-field-label">
          {slot.label}
          {opt}
        </div>
        <div className="vd-slot-row">
          {(slot.choices ?? []).map((c) => (
            <button key={c} type="button" className="vd-chip" aria-pressed={value === c} onClick={() => onValue(value === c ? "" : c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (slot.kind === "product" || slot.kind === "style" || slot.kind === "location" || slot.kind === "song" || slot.kind === "footage") {
    const max = slot.max ?? (slot.kind === "song" || slot.kind === "footage" ? 1 : 6);
    return (
      <div>
        <div className="vd-field-label">
          {slot.label}
          <small>
            {uploads.length}/{max}
            {slot.optional ? " · optional" : ""}
          </small>
        </div>
        <div className="vd-slot-row">
          {uploads.map((u) => (
            <div key={u.id} className={`vd-face${u.thumb ? "" : " described"}`}>
              {u.thumb ? <img src={u.thumb} alt="" /> : <span style={{ position: "static", background: "none", padding: 0, whiteSpace: "normal" }}>{u.file.name}</span>}
              <button type="button" className="vd-face-x" onClick={() => onRemoveUpload(u.id)} aria-label={`Remove ${u.file.name}`} title="Remove">
                <i>×</i>
              </button>
            </div>
          ))}
          {uploads.length < max && (
            <button type="button" className="vd-slot-add" onClick={onPickFiles}>
              <ImagePlus size={22} aria-hidden />
              {slot.kind === "song" ? "Upload audio" : slot.kind === "footage" ? "Upload video" : "Upload"}
            </button>
          )}
        </div>
        {(slot.kind === "song" || slot.kind === "product") && (
          <div className="vd-box" style={{ marginTop: 10 }}>
            <input value={value} onChange={(e) => onValue(e.target.value.slice(0, 400))} placeholder={slot.kind === "song" ? "…or paste a Suno, YouTube or SoundCloud link" : "…or paste a product link"} aria-label={`${slot.label} link`} />
          </div>
        )}
        {slot.hint && slot.kind !== "song" && slot.kind !== "product" && <p className="vd-sub" style={{ fontSize: 15, margin: "8px 0 0" }}>{slot.hint}</p>}
      </div>
    );
  }

  const long = slot.kind === "story" || slot.kind === "direction" || slot.kind === "pitch";
  return (
    <div>
      <div className="vd-field-label">
        <label htmlFor={`vd-slot-${slot.kind}`}>{slot.label}</label>
        {opt}
      </div>
      <div className="vd-box">
        {long ? (
          <textarea id={`vd-slot-${slot.kind}`} value={value} maxLength={lim} onChange={(e) => onValue(e.target.value)} placeholder={slot.hint} />
        ) : (
          <input id={`vd-slot-${slot.kind}`} value={value} maxLength={lim} onChange={(e) => onValue(e.target.value)} placeholder={slot.hint} />
        )}
        {long && lim && (
          <span className="vd-count">
            {value.length}/{lim}
          </span>
        )}
      </div>
    </div>
  );
}
