"use client";

// The spec, field by field — the whole of what a Styleprint is.
//
// Shown in full, never behind a "show advanced": the fourteen characteristics
// ARE the product, and a style you cannot read is a style you cannot trust.
// Fields the last edit changed are marked, with what they used to say.

import { FACETS, type FacetDiffLike, type FacetId, type StyleSpec } from "@/lib/image-studio/styleprint/types";
import { Icon } from "./icons";

export function SpecTable({
  spec,
  diff = [],
  editable = false,
  onEdit,
}: {
  spec: StyleSpec;
  diff?: FacetDiffLike[];
  editable?: boolean;
  onEdit?: (facet: FacetId, text: string) => void;
}) {
  const changed = new Map(diff.map((d) => [d.facet, d.before]));
  const filled = FACETS.filter((f) => spec.facets[f.id]?.trim());
  const blank = FACETS.filter((f) => !spec.facets[f.id]?.trim());

  return (
    <div className="spec">
      {filled.map((f) => (
        <div className="spec-row" key={f.id} data-changed={changed.has(f.id) ? "true" : undefined}>
          <div className="spec-label">
            <b>{f.label}</b>
            {f.hard ? <i title="This one cannot be averaged in a mix — the strongest parent takes it whole.">Takes it whole</i> : null}
          </div>
          <div className="spec-text">
            {editable ? (
              <textarea
                className="textarea"
                value={spec.facets[f.id]}
                rows={2}
                aria-label={f.label}
                onChange={(e) => onEdit?.(f.id, e.target.value)}
              />
            ) : (
              <p>{spec.facets[f.id]}</p>
            )}
            {changed.has(f.id) ? <p className="was">was: {changed.get(f.id) || "(empty)"}</p> : null}
          </div>
        </div>
      ))}

      {blank.length ? (
        <div className="spec-row" data-blank="true">
          <div className="spec-label">
            <b>Not described</b>
          </div>
          <div className="spec-text">
            <p className="muted">
              {blank.map((f) => f.label).join(", ")} —{" "}
              {spec.overview?.prompt ? (
                <>
                  {blank.length === 1 ? "this one is" : "these are"} not part of what makes this look itself, so the prompt above does the work instead. Add one
                  here only if it really is part of the style.
                </>
              ) : (
                <>
                  {blank.length === 1 ? "this field is" : "these fields are"} empty, so the image model is left to decide. Tell the Style Director what you want
                  there, or type it in.
                </>
              )}
            </p>
          </div>
        </div>
      ) : null}

      <div className="spec-row">
        <div className="spec-label">
          <b>Always add</b>
        </div>
        <div className="spec-text">
          <div className="tags">
            {spec.positive.length ? spec.positive.map((p) => <span className="tag" key={p}>{p}</span>) : <span className="muted">Nothing extra.</span>}
          </div>
        </div>
      </div>

      <div className="spec-row">
        <div className="spec-label">
          <b>Never</b>
        </div>
        <div className="spec-text">
          <div className="tags">
            {spec.negative.map((n) => (
              <span className="tag" data-tone="never" key={n}>
                {n}
              </span>
            ))}
          </div>
          <p className="muted">
            <Icon name="lock" size={14} /> The first three are fixed on every Styleprint: a style copies a look, never the picture it was read from.
          </p>
        </div>
      </div>
    </div>
  );
}
