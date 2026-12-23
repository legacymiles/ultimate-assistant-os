"use client";

// ---------------------------------------------------------------------------
// Router › On this PC — every model the owner has actually downloaded.
//
// Read off the disk, grouped into the models themselves rather than the files
// they are made of, and re-read while the page is open. Nothing on this screen
// is typed into the code: delete a checkpoint and its row is gone on the next
// pass, which is the one thing the owner asked for by name.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";

import { Icon } from "../../icons";
import {
  ago,
  biggestMain,
  byKind,
  engineLabel,
  families,
  ROLE_LABEL,
  runsHere,
  size,
  totals,
  type Family,
  type Memory,
  type Scan,
} from "@/lib/new-jarvis/inventory";

export function Models({
  scan,
  live,
  from,
  loading,
  why,
  moved,
  onRefresh,
  loadedIds,
}: {
  scan: Scan | null;
  live: boolean;
  from: string;
  loading: boolean;
  why: string;
  moved: { added: string[]; gone: string[] };
  onRefresh: () => void;
  /** Model ids Bionic is holding in memory right now, when it can be reached. */
  loadedIds: string[];
}) {
  const all = useMemo(() => families(scan), [scan]);
  const groups = useMemo(() => byKind(all), [all]);
  const sum = useMemo(() => totals(all), [all]);
  const [open, setOpen] = useState<string>("");

  // The strip is drawn before the numbers arrive, with a dash where each one
  // will go. Rendering it only once a scan lands made the page jump as the
  // reading came in — 0.08 of layout shift, measured, against a bar of 0.05 —
  // and left the first second of the page with nothing on it to look at.
  const facts = (
    <dl className="rt-facts" data-standout="The live count of everything downloaded on the owner's own machine">
      <div className="rt-fact">
        <dt>Models downloaded</dt>
        <dd>
          {scan ? (
            <>
              {sum.models} <small>across {groups.length} kinds</small>
            </>
          ) : (
            <small>&mdash;</small>
          )}
        </dd>
      </div>
      <div className="rt-fact">
        <dt>Disk they take</dt>
        <dd>{scan ? size(sum.bytes) : <small>&mdash;</small>}</dd>
      </div>
      <div className="rt-fact">
        <dt>What they cost you</dt>
        <dd>
          {scan ? (
            <>
              nothing <small>every one runs on your own card</small>
            </>
          ) : (
            <small>&mdash;</small>
          )}
        </dd>
      </div>
      <div className="rt-fact">
        <dt>{live ? "Read just now" : "Last read"}</dt>
        <dd>
          {live ? (
            <span className="rt-pill" data-tone="live">
              live
            </span>
          ) : (
            <small>{scan ? `${ago(scan.scannedAt)} \u00b7 ${from || scan.machine}` : loading ? "reading\u2026" : "never"}</small>
          )}
        </dd>
      </div>
    </dl>
  );

  if (!scan) {
    return (
      <>
        {facts}
        <div className="rt-panel">
          <div className="rt-empty">
            <Icon.Database width={28} height={28} className="mx-auto mb-3 text-ink-muted" />
            <b>{loading ? "Reading this machine\u2026" : "Nothing scanned yet"}</b>
            <p>
              {why ||
                "This page lists every image, video, music and chat model downloaded on your PC, and drops one the moment you delete it. It needs Jarvis open on that PC once to read the disk."}
            </p>
            {/* Not data-primary: the page's one primary action is the header's
                "Read this machine again", and this does the same job. Two accent
                buttons for one act is how a screen stops having a primary. */}
            <button type="button" className="rt-btn" onClick={onRefresh}>
              <Icon.Refresh width={16} height={16} />
              Scan this PC
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {facts}

      {/* The proof the sync is real. Saying "Qwen 2511 is gone" is worth more
          than silently dropping its row, because silence is also what a broken
          scanner looks like. */}
      {(moved.added.length > 0 || moved.gone.length > 0) && (
        <p className="rt-note" data-tone="moved" role="status">
          {moved.gone.length > 0 && <>Gone from this PC: {moved.gone.join(", ")}. </>}
          {moved.added.length > 0 && <>New here: {moved.added.join(", ")}. </>}
          Noticed on its own, from the disk.
        </p>
      )}

      {!live && (
        <p className="rt-note">
          {why} Showing what {from || scan.machine} had {ago(scan.scannedAt)}.
        </p>
      )}

      {groups.map((group) => (
        <section className="rt-panel" key={group.kind}>
          <div className="rt-panelhead">
            <h3>{group.label}</h3>
            <p>{group.note}</p>
            <span className="rt-pill">
              {group.items.length} · {size(group.bytes)}
            </span>
          </div>
          {group.items.map((item, i) => (
            <ModelRow
              key={item.id}
              item={item}
              index={i}
              open={open === item.id}
              onToggle={() => setOpen(open === item.id ? "" : item.id)}
              loaded={loadedIds.some((id) => sameModel(id, item.name))}
              memory={scan.memory}
            />
          ))}
        </section>
      ))}

      {scan.truncated && (
        <p className="rt-note">
          There are more weight files here than this list shows. The scan stops at 1,500 so a stray folder cannot turn
          this page into a disk listing.
        </p>
      )}
    </>
  );
}

/**
 * Does a Bionic model id name the same thing as a family on disk?
 *
 * Bionic reports `huihui-qwen3.5-4b-abliterated`; the folder on disk is
 * `Huihui-Qwen3.5-4B-abliterated-GGUF`. Comparing them literally would never
 * match, and the page would say "not loaded" about a model that is loaded.
 */
function sameModel(bionicId: string, family: string): boolean {
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  return flat(bionicId) === flat(family);
}

function ModelRow({
  item,
  index,
  open,
  onToggle,
  loaded,
  memory,
}: {
  item: Family;
  index: number;
  open: boolean;
  onToggle: () => void;
  loaded: boolean;
  memory?: Memory;
}) {
  const extras = item.parts + item.addons;
  const run = runsHere(biggestMain(item), memory);
  return (
    <>
      <div className="rt-row" style={{ "--i": index } as React.CSSProperties}>
        <div className="rt-name">
          {item.name}
          {loaded && (
            <span className="rt-pill" data-tone="live" style={{ marginLeft: "0.5rem" }}>
              loaded now
            </span>
          )}
        </div>
        <div className="rt-what">
          {item.what}
          {/* How it runs HERE. Never "fits / does not fit": WanGP streams a
              model's layers, so the 21GB checkpoint the owner uses every day
              would have been labelled too big for the card it runs on. */}
          {run.text && (
            <span className="rt-runs" data-where={run.where}>
              {run.text}
            </span>
          )}
        </div>
        <div className="rt-size">{size(item.bytes)}</div>
        <div className="flex items-center gap-2">
          <span className="rt-pill" data-tone="free">
            free · {item.apps.map(engineLabel).join(", ")}
          </span>
          {/* Labelled, not an unlabelled chevron: the Obvious Features Law bans
              the version of this control that is only an arrow. */}
          <button type="button" className="rt-btn" onClick={onToggle} aria-expanded={open}>
            {open ? "Hide files" : `${item.files.length} ${item.files.length === 1 ? "file" : "files"}`}
          </button>
        </div>
      </div>
      {open && (
        <div className="rt-files">
          <p className="rt-file">
            Downloaded {ago(item.newestAt)}
            {extras > 0 && (
              <>
                {" "}
                · {item.mains} {item.mains === 1 ? "model" : "models"} and {extras} supporting{" "}
                {extras === 1 ? "file" : "files"}
              </>
            )}
            {item.folder && <> · {item.folder}</>}
          </p>
          {item.files.map((f) => (
            <div className="rt-file" key={f.path}>
              <code>{f.rel}</code>
              <span className="rt-pill">{ROLE_LABEL[f.role]}</span>
              <span className="rt-size">{size(f.bytes)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
