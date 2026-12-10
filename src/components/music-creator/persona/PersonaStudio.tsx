"use client";

// ---------------------------------------------------------------------------
// Artist Persona Studio — the stage.
//
// The front door of the whole app: one huge artist search, the persona it
// finds or builds, and the way into a song. The screen is built around the one
// decision that matters — whose record are we making — which is why the search
// is the headline and everything else is one layer below it.
//
// The build is not a mock. It streams real stage events from
// /api/music-creator/persona, grounds them on Deezer + iTunes catalogue facts,
// and prepares a real Voice Library reference from a public preview or a file
// the user attaches. If the GPU is asleep the voice is still kept locally and
// uploads on first use.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../icons";
import { cutToWavDataUrl, fileToClip } from "@/lib/music-creator/audio";
import {
  buildPersona,
  fetchPreview,
  fileUrl,
  hasEngine,
  modelCaps,
} from "@/lib/music-creator/client";
import {
  NO_CAPS,
  type ArtistPersona,
  type ModelCaps,
  type PersonaModels,
  findPersona,
  normalizeArtist,
  searchPersonas,
} from "@/lib/music-creator/persona";
import type { VoiceProfile } from "@/lib/music-creator/types";
import type { ToolProps } from "@/lib/music-creator/tools";
import { useStudio } from "../studio";
import { PersonaEditor, PersonaTags, VoicePreview, capsNow, modelLabel } from "./persona-ui";
import { PersonaLab } from "./PersonaLab";
import { PersonaSession } from "./PersonaSession";
import "./persona.css";

type Phase = "idle" | "building" | "preview" | "session";

const SUGGESTIONS = ["Akon", "Tupac", "King Von", "Drake", "Michael Jackson", "Rihanna"];

const BUILD_STEPS = [
  { id: "catalogue", label: "Public catalogue" },
  { id: "sources", label: "Collect sources" },
  { id: "research", label: "Deep research" },
  { id: "profile", label: "Voice, flow & writing" },
  { id: "models", label: "Connect the models" },
  { id: "voice", label: "Reference voice" },
];

export function PersonaStudio({ project, update, setData, patch }: ToolProps) {
  const {
    personas,
    voices,
    savePersona,
    duplicatePersona,
    saveVoice,
    server,
    runAndFile,
    running,
    go,
    openTool,
  } = useStudio();

  const [phase, setPhase] = useState<Phase>("idle");
  const [selectedId, setSelectedId] = useState<string | null>(project.personaId ?? null);
  const [built, setBuilt] = useState<ArtistPersona | null>(null);
  const [query, setQuery] = useState("");
  const [reference, setReference] = useState<File | null>(null);
  const [probedCaps, setCaps] = useState<ModelCaps>(NO_CAPS);
  const caps = capsNow(probedCaps, server);
  const [editing, setEditing] = useState<ArtistPersona | null>(null);
  const [lab, setLab] = useState(false);
  const [labTab, setLabTab] = useState<"research" | "voice" | "adlibs" | "delivery" | "memory">("research");
  const [build, setBuild] = useState<{
    artist: string;
    stage: string;
    label: string;
    pct: number;
    log: { stage: string; label: string }[];
    warning?: string;
    error?: string;
  } | null>(null);
  const [seed, setSeed] = useState<{ mode: "idea" | "lyrics" | "instrumental"; brief: string } | null>(null);
  const [quickMode, setQuickMode] = useState<"idea" | "lyrics" | "instrumental">("idea");
  const [quickBrief, setQuickBrief] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  /** Bumped on every build/cancel so a late answer cannot replace a newer one. */
  const buildSeq = useRef(0);
  /** The Voice Library hand-off only pre-fills the search once. */
  const voicePrefill = useRef(false);

  const selected = built ?? personas.find((p) => p.id === selectedId) ?? null;
  const saved = !!selected && personas.some((p) => p.id === selected.id);
  const voice = voices.find((v) => v.id === selected?.voiceId);
  // Before anything is selected, the stage still shows the most recent artist
  // from the library. An empty black room reads as a broken screen; a portrait
  // reads as "this is where they will stand".
  const featured = selected ?? [...personas].sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;

  useEffect(() => {
    let alive = true;
    void modelCaps()
      .then((res) => alive && setCaps(res.caps))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // A project reopens on the artist it was written for. The persona list
  // arrives asynchronously from sync, so this waits for it instead of showing
  // an empty stage.
  useEffect(() => {
    if (phase !== "idle") return;
    if (project.personaId) {
      const found = personas.find((p) => p.id === project.personaId);
      if (found) {
        setSelectedId(found.id);
        setPhase("session");
      }
      return;
    }
    // The Voice Library's "Use voice" opens this tool with a voiceId and no
    // persona. If that voice already belongs to a persona, open it; otherwise
    // put the artist's name in the search box so the next step is obvious
    // instead of landing on an empty stage.
    if (project.voiceId && !voicePrefill.current) {
      const voice = voices.find((v) => v.id === project.voiceId);
      if (!voice) return;
      voicePrefill.current = true;
      const byVoice = personas.find((p) => p.voiceId === voice.id);
      if (byVoice) {
        setSelectedId(byVoice.id);
        setPhase("session");
      } else {
        setQuery(voice.artist || voice.name);
      }
    }
  }, [phase, personas, voices, project.personaId, project.voiceId]);

  const matches = useMemo(() => (query.trim() ? searchPersonas(personas, query).slice(0, 4) : []), [personas, query]);

  const select = useCallback(
    (persona: ArtistPersona) => {
      setSelectedId(persona.id);
      setBuilt(null);
      setPhase("preview");
      setQuery(persona.artist);
    },
    [],
  );

  async function search(term = query) {
    const artist = term.trim();
    if (!artist || phase === "building") return;
    const found = findPersona(personas, artist);
    if (found) {
      select(found);
      return;
    }
    await buildArtist(artist);
  }

  /** Attach a real reference clip to a freshly built persona. */
  async function prepareVoice(persona: ArtistPersona, blob: Blob, source: VoiceProfile["source"], note: string) {
    let clip = await fileToClip(blob);
    let usedIsolation = false;

    // A catalogue preview is a finished record. If the GPU is already awake,
    // isolate the vocal before cloning; if it is asleep, keep the clip and let
    // the first use upload it rather than spending minutes waking a pod just
    // to prepare a preview.
    if (server?.reachable && hasEngine(server, "auk")) {
      try {
        setBuild((b) => (b ? { ...b, stage: "voice", label: "Isolating the vocal from the reference", pct: 94 } : b));
        const dataUrl = cutToWavDataUrl(clip.buffer, 0, Math.min(12, clip.durationS));
        const separated = await runAndFile(
          project.id,
          "stem",
          "jobs/separate",
          { audio_b64: dataUrl, mode: "vocals" },
          "Persona reference",
        );
        if (separated?.fileId) {
          const res = await fetch(fileUrl(separated.fileId));
          if (res.ok) {
            clip = await fileToClip(await res.blob());
            usedIsolation = true;
          }
        }
      } catch {
        // The raw clip is still a reference. Say so rather than failing.
      }
    }

    // A persona's reference lives in localStorage with the rest of the Voice
    // Library, and 30s of mono WAV base64 is enough to blow the quota on its
    // own (two personas and the second clip silently fails to save). 12s is
    // ample for a zero-shot clone and leaves room for several artists.
    let seconds = Math.min(12, clip.durationS);
    let dataUrl = cutToWavDataUrl(clip.buffer, 0, seconds);
    if (dataUrl.length > 3_600_000) {
      seconds = Math.min(8, clip.durationS);
      dataUrl = cutToWavDataUrl(clip.buffer, 0, seconds);
    }
    const profile: VoiceProfile = {
      id: `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: persona.artist,
      artist: persona.artist,
      source,
      sourceNote: usedIsolation ? `${note} · vocal isolated` : note,
      created: Date.now(),
      durationS: seconds,
      clipDataUrl: dataUrl,
    };
    saveVoice(profile);
    return profile;
  }

  async function buildArtist(artist: string) {
    const seq = ++buildSeq.current;
    setPhase("building");
    setBuilt(null);
    setBuild({ artist, stage: "catalogue", label: "Reading the public catalogue", pct: 8, log: [] });

    try {
      const result = await buildPersona(artist, {
        reference: reference ? { note: reference.name, source: "upload" } : undefined,
        onEvent: (event) => {
          if (event.type !== "stage") return;
          setBuild((b) =>
            b
              ? {
                  ...b,
                  stage: event.stage ?? b.stage,
                  label: event.label ?? b.label,
                  pct: event.pct ?? b.pct,
                  log:
                    event.stage && event.label && !b.log.some((l) => l.stage === event.stage)
                      ? [...b.log, { stage: event.stage, label: event.label }]
                      : b.log,
                }
              : b,
          );
        },
      });

      if (seq !== buildSeq.current) return;
      setCaps(result.caps);
      let persona = result.persona;
      const warning = result.warning;
      if (warning) setBuild((b) => (b ? { ...b, warning } : b));

      // The voice is prepared from the user's own file first, then from the
      // catalogue's public preview. Both are real audio; neither is synthetic.
      try {
        let blob: Blob | null = reference;
        let source: VoiceProfile["source"] = "upload";
        let note = reference?.name ?? "";

        // A voice saved earlier for this artist is better than a fresh
        // catalogue preview: it is already the user's chosen reference, and
        // reusing it is the point of the Voice Library.
        const reusable = !blob
          ? voices.find(
              (v) =>
                (v.clipDataUrl || v.serverRefId) &&
                normalizeArtist(v.artist ?? v.name) === normalizeArtist(artist),
            )
          : undefined;
        if (reusable) {
          persona = {
            ...persona,
            voiceId: reusable.id,
            reference: {
              ...persona.reference,
              note: reusable.sourceNote ?? "saved Voice Library reference",
              durationS: reusable.durationS,
              source: "upload",
            },
          };
          setBuild((b) =>
            b
              ? {
                  ...b,
                  stage: "voice",
                  label: "Using the saved voice from your library",
                  pct: 100,
                  log: [...b.log, { stage: "voice", label: "Saved voice reused" }],
                }
              : b,
          );
        } else if (!blob && result.previewUrl) {
          setBuild((b) => (b ? { ...b, stage: "voice", label: "Fetching a public reference clip", pct: 90 } : b));
          blob = await fetchPreview(result.previewUrl);
          source = "preview";
          note = "public catalogue preview";
        }
        if (blob) {
          setBuild((b) => (b ? { ...b, stage: "voice", label: "Preparing the voice reference", pct: 92 } : b));
          const profile = await prepareVoice(persona, blob, source, note);
          persona = {
            ...persona,
            voiceId: profile.id,
            reference: {
              ...persona.reference,
              note,
              durationS: profile.durationS,
              source: source === "preview" ? "catalogue" : source,
            },
            // Quick voice is an instant, reference-conditioned profile, not a
            // trained model. The studio says exactly that; Studio training in
            // the Lab replaces this record with a persistent provider model.
            voiceModel: {
              provider: "auk",
              mode: "instant",
              state: "ready",
              modelId: profile.serverRefId,
              checkpoint: `auk:${profile.id}`,
              title: `${persona.artist} — instant reference`,
              createdAt: Date.now(),
              samples: [
                {
                  id: `vs_${profile.id}`,
                  title: note || "Reference clip",
                  durationS: profile.durationS ?? 0,
                  isolated: (profile.sourceNote ?? "").includes("isolated"),
                  note: profile.sourceNote,
                },
              ],
              tests: [],
              checks: [
                {
                  id: "reference",
                  label: "Reference clip",
                  passed: !!profile.clipDataUrl,
                  detail: profile.sourceNote ?? "Stored locally",
                },
                {
                  id: "state",
                  label: "Instant profile",
                  passed: true,
                  detail: "No training job; the reference conditions each generation.",
                },
              ],
              trainingLog: ["Instant reference prepared. No model training was run."],
              settings: { speed: 1 },
            },
          };
          setBuild((b) =>
            b ? { ...b, stage: "voice", label: "Voice reference ready", pct: 100, log: [...b.log, { stage: "voice", label: "Voice reference ready" }] } : b,
          );
        }
      } catch {
        // No reference is a supported state: the persona still steers the
        // record, and the UI says the clone is unavailable.
      }

      if (seq !== buildSeq.current) return;
      setBuilt(persona);
      setPhase("preview");
      setBuild((b) => (b ? { ...b, pct: 100 } : b));
    } catch (err) {
      if (seq !== buildSeq.current) return;
      setBuild((b) => (b ? { ...b, error: (err as Error).message, label: "The build failed", pct: 0 } : b));
      setPhase("building");
    }
  }

  function keep(persona: ArtistPersona) {
    savePersona(persona);
    setSelectedId(persona.id);
    setBuilt(null);
  }

  function usePersona(persona: ArtistPersona) {
    if (!saved) keep(persona);
    setSelectedId(persona.id);
    setBuilt(null);
    setPhase("session");
    update({
      personaId: persona.id,
      voiceId: persona.voiceId,
      title: persona.artist + (project.title.startsWith(persona.artist) ? "" : " session"),
    });
  }

  function startSession(persona: ArtistPersona) {
    // Clear an old brief explicitly: opening a second artist from the stage
    // must not inherit the first one's seed.
    setSeed(quickBrief.trim() ? { mode: quickMode, brief: quickBrief.trim() } : null);
    usePersona(persona);
  }

  function refreshModels(models: PersonaModels) {
    if (!selected) return;
    const next = { ...selected, models, updatedAt: Date.now() };
    if (built) setBuilt(next);
    savePersona(next);
  }

  if (phase === "session" && selected) {
    return (
      <>
        <PersonaSession
          persona={selected}
          caps={caps}
          voices={voices}
          project={project}
          update={update}
          patch={patch}
          setData={setData}
          onBack={() => setPhase("preview")}
          onEdit={() => setEditing(selected)}
          onLab={() => setLab(true)}
          onModels={refreshModels}
          onNewSong={() =>
            openTool("artist-voice", {
              personaId: selected.id,
              voiceId: selected.voiceId,
              title: `${selected.artist} session`,
            })
          }
          seed={seed}
        />
        {editing && (
          <PersonaEditor
            persona={editing}
            caps={caps}
            voices={voices}
            onClose={() => setEditing(null)}
            onSave={(next) => {
              if (built) setBuilt(next);
              savePersona(next);
              setSelectedId(next.id);
            }}
          />
        )}
        {lab && (
          <PersonaLab
            persona={selected}
            caps={caps}
            voices={voices}
            initialTab={labTab}
            onClose={() => {
              setLab(false);
              const fresh = personas.find((p) => p.id === selected.id);
              if (fresh) {
                setSelectedId(fresh.id);
                setBuilt(fresh);
              }
            }}
          />
        )}
      </>
    );
  }

  const art = featured?.image;

  return (
    <div className={`aps ${phase === "building" ? "is-building" : ""}`}>
      <section className="aps-hero">
        <div className="aps-hero-l">
          <div className="aps-eyebrow">AI Artist Persona Search</div>
          <h1>
            Any artist.
            <br />
            <em>Any record.</em>
          </h1>
          <p className="aps-sub">
            Type a name. Jarvis checks your library first, then researches their voice, accent, flow, writing and
            production — and connects the models that can perform it.
          </p>

          <div className="aps-searchwrap">
            <div className="aps-search">
              <Icon.Search width={19} height={19} aria-hidden />
              <input
                ref={searchInput}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void search(e.currentTarget.value);
                }}
                placeholder="Search any artist…"
                aria-label="Search any artist"
                spellCheck={false}
              />
              {query && (
                <button type="button" className="aps-clear" onClick={() => setQuery("")} aria-label="Clear search">
                  <Icon.Close width={14} height={14} />
                </button>
              )}
              <button type="button" className="aps-search-go" onClick={() => void search()} disabled={!query.trim()}>
                Search
                <Icon.ArrowRight width={14} height={14} />
              </button>
            </div>

            {matches.length > 0 && phase === "idle" && (
              <div className="aps-suggest">
                {matches.map((p) => (
                  <button key={p.id} type="button" onClick={() => select(p)}>
                    {p.image ? <img src={p.image} alt="" /> : <span>{p.artist.slice(0, 1)}</span>}
                    <b>{p.artist}</b>
                    <i>{p.production.genres.slice(0, 2).join(" · ") || "saved persona"}</i>
                  </button>
                ))}
              </div>
            )}

            <div className="aps-chips">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setQuery(s);
                    void search(s);
                  }}
                >
                  {s}
                </button>
              ))}
              <button
                type="button"
                className="is-build"
                onClick={() => {
                  setQuery("");
                  searchInput.current?.focus();
                }}
              >
                ✦ any artist
              </button>
            </div>

            <div className="aps-ref">
              <button type="button" className="aps-ref-btn" onClick={() => fileInput.current?.click()}>
                <Icon.Upload width={13} height={13} />
                {reference ? reference.name : "Add reference audio (optional)"}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="audio/*"
                hidden
                onChange={(e) => setReference(e.target.files?.[0] ?? null)}
              />
              <span>Better clone from an interview or a dry vocal. A catalogue preview works too.</span>
            </div>
          </div>

          <div className="aps-steps">
            <div>
              <span>01 / SEARCH</span>
              <strong>Find the artist</strong>
              <p>Saved personas open instantly. New ones are researched.</p>
            </div>
            <div>
              <span>02 / PERSONA</span>
              <strong>Load or build</strong>
              <p>Voice, flow, writing, genres, production — editable.</p>
            </div>
            <div>
              <span>03 / SONG</span>
              <strong>Make the record</strong>
              <p>Idea or lyrics → complete song, mastered and saved.</p>
            </div>
          </div>

          {personas.length > 0 && (
            <div className="aps-strip">
              <div className="aps-strip-h">
                <span>In your library</span>
                <em>{personas.length} persona{personas.length === 1 ? "" : "s"}</em>
              </div>
              <div className="aps-strip-row">
                {[...personas]
                  .sort((a, b) => b.updatedAt - a.updatedAt)
                  .slice(0, 5)
                  .map((p) => (
                    <button key={p.id} type="button" onClick={() => select(p)} className={selected?.id === p.id ? "is-on" : ""}>
                      {p.image ? <img src={p.image} alt="" /> : <span className="aps-initial">{p.artist.slice(0, 1)}</span>}
                      <b>{p.artist}</b>
                      <i>{p.production.genres[0] ?? "saved"}</i>
                    </button>
                  ))}
                <button type="button" className="aps-strip-more" onClick={() => go({ kind: "personas" })}>
                  <Icon.Grid width={16} height={16} />
                  <span>Library</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="aps-hero-art">
          {art ? (
            <img src={art} alt={featured?.artist ?? ""} />
          ) : (
            <div className="aps-art-empty">
              <div className="aps-orbit" />
              <div className="aps-orbit is-2" />
              <span>THE STAGE IS YOURS</span>
            </div>
          )}
          <div className="aps-fade-l" />
          <div className="aps-fade-t" />
          <div className="aps-fade-b" />

          <div className="aps-now">
            <span>{selected ? "NOW SELECTED" : featured ? "FROM YOUR LIBRARY" : "NOW SELECTED"}</span>
            <b>
              {selected
                ? `${selected.artist} · ${selected.production.genres.slice(0, 2).join(" / ") || "persona"}`
                : featured
                  ? `${featured.artist} · search to open`
                  : "NO ARTIST YET"}
            </b>
          </div>

          {phase === "building" && build && (
            <BuildCard
              build={build}
              onRetry={() => void buildArtist(build.artist)}
              onClose={() => {
                // Cancel means cancel: a build still in flight must not open
                // its preview on top of whatever the user does next.
                buildSeq.current++;
                setPhase("idle");
              }}
            />
          )}

          {selected && phase !== "building" && (
            <article className="aps-hero-card">
              <div className="aps-hero-card-h">
                {selected.image ? <img src={selected.image} alt="" /> : <span className="aps-initial">{selected.artist.slice(0, 1)}</span>}
                <div>
                  <h2>{selected.artist}</h2>
                  <p>{selected.production.genres.slice(0, 3).join(" / ") || "unsorted"}{selected.production.era ? ` · ${selected.production.era}` : ""}</p>
                </div>
                <span className="aps-conf">{selected.confidence}%</span>
              </div>
              <p className="aps-hero-tag">{selected.tagline}</p>
              <p className="aps-hero-sum">{selected.summary || "Catalogue-only persona — edit it or rebuild with an AI key."}</p>
              {build?.warning && normalizeArtist(build.artist) === normalizeArtist(selected.artist) && (
                <p className="aps-note is-warn" style={{ marginTop: 8 }}>{build.warning}</p>
              )}
              <PersonaTags persona={selected} />
              <div className="aps-hero-intel">
                <span className={selected.research ? "is-ok" : ""}>
                  {selected.research
                    ? `${selected.research.findings.length} research findings · ${selected.research.sources.length} sources`
                    : "No deep-research dossier"}
                </span>
                <span className={selected.voiceModel?.state === "ready" ? "is-ok" : ""}>
                  {selected.voiceModel?.provider === "fish" && selected.voiceModel.state === "ready"
                    ? "Trained voice model"
                    : selected.voiceModel?.provider === "auk"
                      ? "Instant reference voice"
                      : selected.voiceId
                        ? "Instant reference voice"
                        : "No voice reference"}
                </span>
                <span className={selected.adlibs?.length ? "is-ok" : ""}>
                  {selected.adlibs?.length ?? 0} ad-libs
                </span>
              </div>
              <div className="aps-hero-models">
                <span>{modelLabel(caps, selected, "voice")}</span>
                <span>{modelLabel(caps, selected, "music")}</span>
                <span>{modelLabel(caps, selected, "mastering")}</span>
              </div>
              <div className="aps-hero-a">
                {voice?.clipDataUrl ? (
                  <VoicePreview src={voice.clipDataUrl} />
                ) : (
                  <span className="aps-faint">No reference clip on this device.</span>
                )}
                <button
                  type="button"
                  className="mc-btn mc-btn-s"
                  onClick={() => {
                    setLabTab("voice");
                    setLab(true);
                  }}
                  title="Train the persistent voice model and generate ad-lib audio"
                >
                  <Icon.Mic width={12} height={12} /> Voice model
                </button>
                <button
                  type="button"
                  className="mc-btn mc-btn-s"
                  onClick={() => {
                    setLabTab("research");
                    setLab(true);
                  }}
                >
                  <Icon.Bot width={12} height={12} /> Persona Lab
                </button>
                <button type="button" className="mc-btn mc-btn-s" onClick={() => setEditing(selected)}>
                  <Icon.Edit width={12} height={12} /> Edit
                </button>
                {!saved ? (
                  <button type="button" className="mc-btn mc-btn-s" onClick={() => keep(selected)}>
                    <Icon.Plus width={12} height={12} /> Save to library
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mc-btn mc-btn-s"
                    onClick={() => {
                      const copy = duplicatePersona(selected.id);
                      if (copy) select(copy);
                    }}
                    title="Duplicate"
                  >
                    <Icon.Copy width={12} height={12} />
                  </button>
                )}
                <button type="button" className="aps-use" onClick={() => usePersona(selected)}>
                  Use this persona <Icon.ArrowRight width={14} height={14} />
                </button>
              </div>
              {!saved && <p className="aps-unsaved">Not saved yet — “Use this persona” adds it to your library first.</p>}
            </article>
          )}
        </div>
      </section>

      {selected && phase === "preview" && (
        <section className="aps-songbar">
          <div className="aps-songbar-who">
            {selected.image ? <img src={selected.image} alt="" /> : <span className="aps-initial">{selected.artist.slice(0, 1)}</span>}
            <div>
              <b>{selected.artist}</b>
              <span>{saved ? "in your library" : "unsaved preview"}</span>
            </div>
          </div>
          <div className="aps-songbar-modes">
            {(
              [
                ["idea", "Idea"],
                ["lyrics", "Lyrics"],
                ["instrumental", "Instrumental"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className={quickMode === id ? "is-on" : ""} onClick={() => setQuickMode(id)}>
                {label}
              </button>
            ))}
          </div>
          <input
            className="aps-songbar-input"
            value={quickBrief}
            onChange={(e) => setQuickBrief(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") startSession(selected);
            }}
            placeholder={
              quickMode === "lyrics"
                ? "Paste the first line — or open the session to write the full lyrics"
                : `${selected.artist} making an emotional song about losing someone…`
            }
            aria-label="Song brief"
          />
          <button type="button" className="aps-songbar-go" onClick={() => startSession(selected)}>
            Open the session <Icon.ArrowRight width={14} height={14} />
          </button>
        </section>
      )}

      {phase === "building" && running && (
        <p className="aps-global-run">
          <span className="mc-dot" /> {running.label} · {running.stage}
        </p>
      )}

      {editing && (
        <PersonaEditor
          persona={editing}
          caps={caps}
          voices={voices}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            if (built) setBuilt(next);
            savePersona(next);
            setSelectedId(next.id);
          }}
        />
      )}
      {lab && selected && (
        <PersonaLab
          persona={selected}
          caps={caps}
          voices={voices}
          initialTab={labTab}
          onClose={() => {
            setLab(false);
            const fresh = personas.find((p) => p.id === selected.id);
            if (fresh) {
              setSelectedId(fresh.id);
              if (built) setBuilt(fresh);
            }
          }}
        />
      )}
    </div>
  );
}

function BuildCard({
  build,
  onRetry,
  onClose,
}: {
  build: { artist: string; stage: string; label: string; pct: number; log: { stage: string; label: string }[]; error?: string; warning?: string };
  onRetry: () => void;
  onClose: () => void;
}) {
  const doneIds = new Set(build.log.map((l) => l.stage));
  return (
    <div className="aps-buildcard">
      <div className="aps-buildcard-h">
        <div className="aps-buildpulse" />
        <div>
          <span>BUILDING PERSONA</span>
          <h2>{build.artist}</h2>
        </div>
        <button type="button" className="aps-icon-btn" onClick={onClose} aria-label="Cancel">
          <Icon.Close width={15} height={15} />
        </button>
      </div>
      <p className="aps-build-label">{build.error ? build.error : build.label}</p>
      <div className="aps-buildbar">
        <i style={{ width: `${Math.max(4, build.pct)}%` }} />
      </div>
      <ol className="aps-buildsteps">
        {BUILD_STEPS.map((s) => {
          const done = doneIds.has(s.id) || build.pct >= 100;
          const on = build.stage === s.id && !build.error;
          return (
            <li key={s.id} className={done ? "is-done" : on ? "is-on" : ""}>
              <span>{done ? <Icon.Check width={11} height={11} /> : on ? <i /> : ""}</span>
              {s.label}
            </li>
          );
        })}
      </ol>
      <p className="aps-build-foot">
        {build.error
          ? "Nothing was saved. Retry, or close and try a different artist."
          : "Real research, not a template. Keep this tab open while it builds — about 40 seconds."}
      </p>
      {build.error && (
        <div className="aps-build-actions">
          <button type="button" className="mc-btn mc-btn-s" onClick={onRetry}>
            Retry
          </button>
          <button type="button" className="mc-btn mc-btn-s" onClick={onClose}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}
