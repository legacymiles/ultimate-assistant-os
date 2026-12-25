"use client";

// ---------------------------------------------------------------------------
// Router › Where it all goes — the interactive donut the owner asked for.
//
// "I want to see where my storage is going … a super cool interactive pie chart
// with all of storage you are showing inside of the pie chart, on auto sync so
// it removes automatically when removed."
//
// Taken literally, all four parts:
//
//  - a pie, as asked, as a donut so the total can sit INSIDE it;
//  - interactive: hover or focus a slice and it lifts out of the ring, the
//    middle changes to that slice, and the bars below it highlight. Click it
//    and it opens, listing every model or folder inside;
//  - all of storage, which is both halves of the disk — the models AND the
//    renders, songs and clips those models have made;
//  - auto sync, which is not a feature here so much as the absence of one:
//    nothing on this screen is written down anywhere. It is the scan, as
//    arithmetic. A model deleted off the disk leaves the next scan twenty
//    seconds later, so it leaves the ring, the bars and the total at once,
//    with nothing to remember and nothing to clean up.
//
// The chart guidance in the house deprioritises a pie, and it is right about
// why: slices are poor at comparison. So the donut carries the WHOLE — one
// glance, is it models or is it footage — and the ranked bars underneath carry
// the comparison, on one baseline, in one hue, largest first. Both read off the
// same numbers. Nothing here is colour-alone: every slice is named and
// measured in the list beside it, and the table at the bottom is the whole
// thing as text.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";

import { Icon } from "../../icons";
import { families, size, type Scan } from "@/lib/new-jarvis/inventory";
import { arcs, duplicates, share, storageView, type MediaScan, type Slice } from "@/lib/new-jarvis/storage";

/** The ring's geometry, in its own units. The SVG scales; these never change. */
const R = 132;
const THICK = 46;
/** How far a slice lifts out of the ring when it is the one being read. */
const LIFT = 9;

export function Storage({
  scan,
  media,
  live,
}: {
  scan: Scan | null;
  media: MediaScan | null;
  live: boolean;
}) {
  const all = useMemo(() => families(scan), [scan]);
  const view = useMemo(() => storageView(all, media), [all, media]);
  const ring = useMemo(() => arcs(view.slices, R, THICK), [view.slices]);
  const dupes = useMemo(() => duplicates(all), [all]);

  // Which slice is being read, and which is opened. Reading follows the pointer
  // and the keyboard; opening takes a click, so a passing cursor never dumps a
  // list of forty files on the page.
  const [reading, setReading] = useState<string>("");
  const [open, setOpen] = useState<string>("");

  const active: Slice | undefined =
    view.slices.find((s) => s.id === reading) ?? view.slices.find((s) => s.id === open);
  const opened = view.slices.find((s) => s.id === open);
  const biggest = view.slices[0]?.bytes ?? 1;

  if (view.total <= 0) {
    return (
      <section className="rt-panel" aria-labelledby="rt-storage-empty">
        <div className="rt-headrow">
          <div>
            <h3 id="rt-storage-empty" className="rt-h3">
              Where it all goes
            </h3>
            <p className="rt-sub">
              Every model, render and song on this machine, drawn as one circle. Nothing has been read off a
              disk yet — open Jarvis on your PC and press Connect, and this fills in by itself.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rt-panel rt-storage" aria-labelledby="rt-storage-h" data-standout="storage-donut">
      <div className="rt-headrow">
        <div>
          <h3 id="rt-storage-h" className="rt-h3">
            Where it all goes
          </h3>
          <p className="rt-sub">
            {size(view.total)} on this machine: {size(view.modelBytes)} of models you can run, and{" "}
            {size(view.mediaBytes)} of things they have made. Touch a slice to read it, press it to open it.
          </p>
        </div>
        <p className="rt-headside rt-pill" data-live={live || undefined}>
          {live ? "Reading the disk now" : "Last read from your PC"}
        </p>
      </div>

      <div className="rt-storage-body">
        {/* The ring. One SVG, no library: every path comes from storage.ts,
            which is tested without a browser. */}
        <figure className="rt-ring" role="group" aria-label="Storage by what it is for">
          <svg viewBox={`${-R - LIFT} ${-R - LIFT} ${(R + LIFT) * 2} ${(R + LIFT) * 2}`} aria-hidden="true">
            <g className="rt-ring-g">
              {ring.map((arc) => {
                const slice = view.slices.find((s) => s.id === arc.id)!;
                const lit = active?.id === arc.id;
                // Lift along the slice's own direction, so it moves out of the
                // ring rather than sideways across its neighbour.
                const len = Math.hypot(arc.mid.x, arc.mid.y) || 1;
                const dx = (arc.mid.x / len) * LIFT;
                const dy = (arc.mid.y / len) * LIFT;
                return (
                  <path
                    key={arc.id}
                    d={arc.d}
                    fill={arc.color}
                    className="rt-slice"
                    data-lit={lit || undefined}
                    data-dim={active && !lit ? true : undefined}
                    style={lit ? { transform: `translate(${dx}px, ${dy}px)` } : undefined}
                    onPointerEnter={() => setReading(slice.id)}
                    onPointerLeave={() => setReading("")}
                  />
                );
              })}
            </g>
          </svg>

          {/* "All of storage … inside of the pie chart", as asked. It shows the
              whole until a slice is being read, then that slice. */}
          <figcaption className="rt-ring-mid" aria-live="polite">
            <strong>{size(active ? active.bytes : view.total)}</strong>
            <span>{active ? active.label : "on this machine"}</span>
            {active && <em>{share(active.share)} of the disk</em>}
          </figcaption>
        </figure>

        {/* The comparison layer: one bar per slice, one baseline, largest
            first. This is what the donut is bad at and what these are for. */}
        <ul className="rt-bars">
          {view.slices.map((slice) => {
            const lit = active?.id === slice.id;
            return (
              <li key={slice.id} data-lit={lit || undefined}>
                <button
                  type="button"
                  className="rt-barrow"
                  aria-expanded={open === slice.id}
                  onPointerEnter={() => setReading(slice.id)}
                  onPointerLeave={() => setReading("")}
                  onFocus={() => setReading(slice.id)}
                  onBlur={() => setReading("")}
                  onClick={() => setOpen((o) => (o === slice.id ? "" : slice.id))}
                >
                  <span className="rt-barhead">
                    <span className="rt-swatch" style={{ background: slice.color }} aria-hidden="true" />
                    <span className="rt-barname">{slice.label}</span>
                    <span className="rt-barsize">{size(slice.bytes)}</span>
                    <span className="rt-barpct">{share(slice.share)}</span>
                  </span>
                  <span className="rt-bartrack" aria-hidden="true">
                    <span className="rt-barfill" style={{ width: `${(slice.bytes / biggest) * 100}%` }} />
                  </span>
                  <span className="rt-barwhat">
                    {slice.what}
                    <span className="rt-barmore">
                      {open === slice.id ? "Hide what's in it" : "Show what's in it"}
                      <Icon.Chevron className="rt-barchev" data-open={open === slice.id || undefined} />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Opened: what the slice is actually made of. */}
      {opened && (
        <div className="rt-opened">
          <h4 className="rt-h4">
            <span className="rt-swatch" style={{ background: opened.color }} aria-hidden="true" />
            {opened.label} · {size(opened.bytes)}
          </h4>
          <ul className="rt-openlist">
            {opened.parts.map((part) => (
              <li key={part.id}>
                <span className="rt-openname">{part.label}</span>
                <span className="rt-opensize">{size(part.bytes)}</span>
                <span className="rt-opennote">{part.note}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Space that is going nowhere useful. Finding this is half the reason a
          person opens a storage page at all, so it is said plainly. */}
      {dupes.length > 0 && (
        <div className="rt-dupes">
          <h4 className="rt-h4">
            <Icon.Copy className="rt-h4icon" />
            The same download, more than once
          </h4>
          <p className="rt-sub">
            {size(dupes.reduce((sum, d) => sum + d.wasted, 0))} could come back. These are byte-for-byte
            copies kept in separate folders — usually a cache that saved a revision instead of linking to it.
            Nothing here deletes anything; the folder is yours to clear.
          </p>
          <ul className="rt-dupelist">
            {dupes.slice(0, 6).map((d) => (
              <li key={`${d.family}-${d.name}`}>
                <span className="rt-openname">
                  {d.family} · {d.name}
                </span>
                <span className="rt-opensize">{d.copies} copies</span>
                <span className="rt-opennote">{size(d.wasted)} of it is spare · {d.folders[1]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* The same figures as text, for anyone the colours do not reach. */}
      <details className="rt-table">
        <summary>Read it as a table instead</summary>
        <table>
          <caption>Storage on {scan?.machine ?? "this PC"}, by what it is for</caption>
          <thead>
            <tr>
              <th scope="col">What</th>
              <th scope="col">Size</th>
              <th scope="col">Share</th>
              <th scope="col">Made of</th>
            </tr>
          </thead>
          <tbody>
            {view.slices.map((s) => (
              <tr key={s.id}>
                <th scope="row">{s.label}</th>
                <td>{size(s.bytes)}</td>
                <td>{share(s.share)}</td>
                <td>{s.parts.map((p) => p.label).join(", ")}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Everything</th>
              <td>{size(view.total)}</td>
              <td>100%</td>
              <td>
                {view.modelCount} models · {view.mediaFiles.toLocaleString()} files made
              </td>
            </tr>
          </tfoot>
        </table>
      </details>
    </section>
  );
}
