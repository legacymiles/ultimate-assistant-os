"use client";

// Style mode's right column: the style the artist read out of the person's
// picture, every field editable, the traits the last turn changed lit up,
// "Preview it" on three new subjects, and Save to Explore. The reference is
// shown as "read from — never copied": it is never the style, and never sent
// as a subject when the style is used.

import { assetUrl } from "@/lib/dtf/create/client";
import { filledTraits, styleUsable } from "@/lib/dtf/create/styles";
import { STYLE_CATEGORIES, TRAIT_IDS, TRAIT_LABELS, type ShirtStyle, type StyleCategory, type TraitId } from "@/lib/dtf/create/types";

export interface Sample {
  subject: string;
  src: string | null;
  failed?: string;
}

export function StyleProfile({
  style,
  changed,
  samples,
  busy,
  saved,
  onChange,
  onPreview,
  onSave,
  onUse,
  onRefine,
}: {
  style: ShirtStyle | null;
  changed: string[];
  samples: Sample[];
  busy: string | null;
  saved: boolean;
  onChange: (s: ShirtStyle) => void;
  onPreview: () => void;
  onSave: () => void;
  onUse: () => void;
  onRefine: () => void;
}) {
  if (!style) {
    return (
      <div className="dock" data-standout="style-profile">
        <p className="lbl">Style profile</p>
        <p style={{ margin: 0, fontSize: 18 }}>
          <b className="serif" style={{ fontStyle: "italic", fontSize: 28, display: "block", marginBottom: 8 }}>
            Nothing read yet
          </b>
          Drop a shirt design whose <b>look</b> you love into the chat — or just describe the look. The artist reads how it was made (linework, inks, lettering, texture…) into a style you can use on brand-new designs.
        </p>
      </div>
    );
  }
  const usable = styleUsable(style);
  const filled = filledTraits(style).length;
  const set = (patch: Partial<ShirtStyle>) => onChange({ ...style, ...patch });
  const setTrait = (id: TraitId, v: string) => onChange({ ...style, traits: { ...style.traits, [id]: v } });

  return (
    <div className="dock" data-standout="style-profile">
      <div className="grid2">
        <label className="field">
          Name
          <input value={style.name} maxLength={48} onChange={(e) => set({ name: e.target.value })} aria-label="Style name" />
        </label>
        <label className="field">
          Category
          <select value={style.category} onChange={(e) => set({ category: e.target.value as StyleCategory })} data-component="originui-select">
            {STYLE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        Description
        <textarea value={style.description} maxLength={900} onChange={(e) => set({ description: e.target.value })} />
      </label>
      {style.colors.length > 0 && (
        <div className="inks" aria-label="Inks">
          {style.colors.map((c) => (
            <span key={c} style={{ ["--c" as string]: c }}>
              {c}
            </span>
          ))}
        </div>
      )}
      <div>
        <p className="lbl">
          The look, trait by trait · {filled} of {TRAIT_IDS.length}
        </p>
        <div className="traits">
          {TRAIT_IDS.map((id) => (
            <div key={id} style={{ display: "contents" }}>
              <div className="k">{TRAIT_LABELS[id]}</div>
              <div className="v" data-changed={changed.includes(id) || changed.includes(TRAIT_LABELS[id])}>
                <textarea aria-label={TRAIT_LABELS[id]} value={style.traits[id]} maxLength={260} onChange={(e) => setTrait(id, e.target.value)} rows={2} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <label className="field">
        Print notes
        <textarea className="mono" value={style.printNotes} maxLength={400} onChange={(e) => set({ printNotes: e.target.value })} />
      </label>
      {style.referenceAssetId && (
        <figure style={{ margin: 0, display: "flex", gap: 12, alignItems: "center" }}>
          <img src={assetUrl(style.referenceAssetId)} alt="The picture this style was read from" style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 12, border: "1px solid var(--line)" }} />
          <figcaption style={{ fontSize: 15, color: "var(--ink-2)" }}>
            <b style={{ color: "var(--ink)" }}>Read from — never copied.</b> Only the look is kept; this picture is never drawn as a subject.
          </figcaption>
        </figure>
      )}
      <div>
        <p className="lbl">Preview it on new subjects</p>
        <div className="vars" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
          {samples.length
            ? samples.map((s) => (
                <button key={s.subject} type="button" aria-pressed={false} disabled>
                  <div>{s.src ? <img src={s.src} alt={`${s.subject} in this style`} /> : <span style={{ color: "#5a5f6a", fontSize: 13, padding: 8, textAlign: "center" }}>{s.failed ?? "drawing…"}</span>}</div>
                  <span>{s.subject}</span>
                </button>
              ))
            : ["a cat", "a rocket", "the word MOM"].map((t) => (
                <button key={t} type="button" disabled>
                  <div />
                  <span>{t}</span>
                </button>
              ))}
        </div>
        <button className="cbtn sm" type="button" style={{ marginTop: 12 }} onClick={onPreview} disabled={!usable || !!busy}>
          {samples.length ? "Preview again" : "Preview it"}
        </button>
      </div>
      {!usable && <p style={{ margin: 0, color: "var(--warn)", fontSize: 15 }}>A style needs a name and at least 6 traits before it can be saved — keep talking, or fill them in above.</p>}
      <div className="acts" style={{ marginTop: 0 }}>
        {saved ? (
          <button className="cbtn go" type="button" onClick={onUse}>
            Use it on a new design
          </button>
        ) : (
          <button className="cbtn go" type="button" onClick={onSave} disabled={!usable || !!busy}>
            Save to Explore
          </button>
        )}
        <button className="cbtn" type="button" onClick={onRefine}>
          Keep refining
        </button>
      </div>
    </div>
  );
}
