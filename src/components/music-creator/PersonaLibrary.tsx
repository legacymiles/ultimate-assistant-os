"use client";

// ---------------------------------------------------------------------------
// Artist Persona Studio — the library.
//
// Every saved persona, searchable, with its portrait, the traits that matter
// at a glance, the models it is connected to and its reference audio. This is
// the screen the stage's "Library" link lands on, and the one place a persona
// is edited or removed without opening a song.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";
import { modelCaps } from "@/lib/music-creator/client";
import { NO_CAPS, type ArtistPersona, type ModelCaps } from "@/lib/music-creator/persona";
import { useStudio } from "./studio";
import { PersonaCard, PersonaEditor, capsNow } from "./persona/persona-ui";
import "./persona/persona.css";

export function PersonaLibrary() {
  const { personas, voices, server, savePersona, deletePersona, duplicatePersona, openTool } = useStudio();
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState<string>("all");
  const [editing, setEditing] = useState<ArtistPersona | null>(null);
  const [probedCaps, setCaps] = useState<ModelCaps>(NO_CAPS);
  const caps = capsNow(probedCaps, server);

  useEffect(() => {
    let alive = true;
    void modelCaps()
      .then((res) => alive && setCaps(res.caps))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const p of personas) for (const g of p.production.genres) set.add(g);
    return [...set].slice(0, 8);
  }, [personas]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...personas]
      .filter((p) => {
        if (genre !== "all" && !p.production.genres.includes(genre)) return false;
        if (!q) return true;
        return (
          p.artist.toLowerCase().includes(q) ||
          (p.aka ?? "").toLowerCase().includes(q) ||
          p.production.genres.some((g) => g.toLowerCase().includes(q)) ||
          p.tagline.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [personas, query, genre]);

  function open(persona: ArtistPersona) {
    openTool("artist-voice", {
      personaId: persona.id,
      voiceId: persona.voiceId,
      title: `${persona.artist} session`,
    });
  }

  return (
    <div className="aps aps-lib">
      <header className="aps-lib-h">
        <div>
          <div className="aps-eyebrow">Artist library</div>
          <h1>Your artists</h1>
          <p>
            Saved personas are the ones the studio never has to research twice. Each carries its voice,
            delivery, writing, production and the models it is connected to.
          </p>
        </div>
        <div className="aps-lib-tools">
          <label className="aps-lib-search">
            <Icon.Search width={13} height={13} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or genre"
              aria-label="Search personas"
            />
          </label>
          <button type="button" className="mc-btn mc-btn-go" onClick={() => openTool("artist-voice")}>
            <Icon.Plus width={13} height={13} /> New persona
          </button>
        </div>
      </header>

      {genres.length > 0 && (
        <div className="aps-chips" style={{ marginTop: 12 }}>
          <button type="button" className={genre === "all" ? "is-on" : ""} onClick={() => setGenre("all")}>
            All · {personas.length}
          </button>
          {genres.map((g) => (
            <button key={g} type="button" className={genre === g ? "is-on" : ""} onClick={() => setGenre(g)}>
              {g}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="aps-lib-empty">
          <div className="aps-eyebrow" style={{ justifyContent: "center" }}>
            {personas.length ? "Nothing matches" : "The library is empty"}
          </div>
          <h2>{personas.length ? "Try another name or genre." : "Search an artist to build the first persona."}</h2>
          <p>
            {personas.length
              ? "Clear the filters, or start a new search on the stage."
              : "Akon, Tupac, King Von, Drake, Rihanna — any artist with a public musical identity can be researched."}
          </p>
          <button type="button" className="mc-btn mc-btn-go" onClick={() => openTool("artist-voice")}>
            <Icon.Search width={13} height={13} /> Open the stage
          </button>
        </div>
      ) : (
        <div className="aps-lib-grid">
          {filtered.map((persona) => (
            <PersonaCard
              key={persona.id}
              persona={persona}
              caps={caps}
              voice={voices.find((v) => v.id === persona.voiceId)}
              onOpen={() => open(persona)}
              onEdit={() => setEditing(persona)}
              onDuplicate={() => {
                const copy = duplicatePersona(persona.id);
                if (copy) setEditing(copy);
              }}
              onDelete={() => deletePersona(persona.id)}
            />
          ))}
        </div>
      )}

      <p className="aps-note" style={{ marginTop: 18 }}>
        {personas.length} persona{personas.length === 1 ? "" : "s"} · the reference clips stay on the device that made
        them, the persona record syncs. A cloned voice of a real person is theirs — keep what you make here private
        rather than publishing or selling it as that artist.
      </p>

      {editing && (
        <PersonaEditor
          persona={editing}
          caps={caps}
          voices={voices}
          onClose={() => setEditing(null)}
          onSave={(next) => savePersona(next)}
        />
      )}
    </div>
  );
}
