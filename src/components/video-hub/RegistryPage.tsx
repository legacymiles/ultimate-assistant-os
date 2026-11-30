"use client";

// The Verified Workflows & Skills Registry: every entry, the evidence behind its
// status, and the one thing to do next about it. The rules are registry.ts.

import { useEffect, useMemo, useState } from "react";
import { relativeTime } from "@/lib/utils";
import { allItems, itemById, searchItems, type HubItem, type System } from "@/lib/video-hub/catalog";
import { clearTest, loadHub, reg, testItem, useHub, type TestRun } from "@/lib/video-hub/client";
import { countByStatus, isTesting, statusOf, STATUS_NAME } from "@/lib/video-hub/registry";
import type { RegEntry, RegStatus } from "@/lib/video-hub/types";
import { Icon } from "../icons";
import { RegistryCombo } from "./RegistryCombo";
import { RegistryImport } from "./RegistryImport";
import { ItemSheet } from "./RegistryItemSheet";
import { ENGINE_WORDS, FIX_RENDERER, MIN_PER_TEST, minutes, ownScreen, SYSTEM_WORD, testLive, useRenderer, type RendererState } from "./registryShared";
import { Btn, Chips, Empty, IconBtn, ItemArt, RegChip, Seg, type PageProps } from "./ui";
import "./registry.css";

const STATUSES: RegStatus[] = ["experimental", "testing", "verified", "approved", "disabled"];
type StatusPick = RegStatus | "all";
type SystemPick = System | "all";

const PHASE: Record<TestRun["phase"], string> = {
  queued: "Queued",
  checking: "Checking",
  writing: "Writing the shot",
  rendering: "Rendering",
  saving: "Saving",
  done: "Passed",
  failed: "Failed",
};

/** A test that stopped only because its entry renders on its own screen did not fail. */
const phaseWord = (t: TestRun) => (t.phase === "failed" && t.note.startsWith("Checks passed") ? "Checks passed" : PHASE[t.phase]);

export function RegistryPage({ flash, go, focus, clearFocus }: PageProps) {
  const registry = useHub((s) => s.registry);
  const tests = useHub((s) => s.tests);
  const loaded = useHub((s) => s.loaded);
  const error = useHub((s) => s.error);
  const renderer = useRenderer();

  const [status, setStatus] = useState<StatusPick>("all");
  const [system, setSystem] = useState<SystemPick>("all");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const all = useMemo(() => allItems(registry.imported), [registry.imported]);
  const totals = useMemo(() => countByStatus(registry), [registry]);

  useEffect(() => {
    if (!focus || !loaded) return;
    if (itemById(focus, useHub.getState().registry.imported)) setOpenId(focus);
    clearFocus();
  }, [focus, loaded, clearFocus]);

  // Counts follow the system and the search, so a chip never promises rows the list won't show.
  const inSystem = useMemo(() => all.filter((i) => system === "all" || i.system === system), [all, system]);
  const found = useMemo(() => searchItems(inSystem, query, inSystem.length), [inSystem, query]);
  const counts = useMemo(() => {
    const out: Record<RegStatus, number> = { experimental: 0, testing: 0, verified: 0, approved: 0, disabled: 0 };
    for (const i of found) out[statusOf(registry.entries[i.id])] += 1;
    return out;
  }, [found, registry.entries]);
  const shown = useMemo(() => found.filter((i) => status === "all" || statusOf(registry.entries[i.id]) === status), [found, status, registry.entries]);
  const groups = useMemo(() => {
    const m = new Map<string, HubItem[]>();
    for (const i of shown) m.set(i.group, [...(m.get(i.group) ?? []), i]);
    return [...m];
  }, [shown]);

  const open = openId ? itemById(openId, registry.imported) : undefined;
  // Only rows that still exist and are on screen count as selected: a bulk action never touches what can't be seen.
  const selected = shown.filter((i) => picked.has(i.id));

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const toggleMany = (ids: string[]) =>
    setPicked((p) => {
      const n = new Set(p);
      const every = ids.every((id) => n.has(id));
      for (const id of ids) if (every) n.delete(id);
      else n.add(id);
      return n;
    });

  const switchOn = async (item: HubItem) => {
    setBusy(item.id);
    const r = await reg("disable", item.id, { on: false });
    setBusy(null);
    flash(r.ok ? `${item.name} is switched on.` : r.error, !r.ok);
  };

  return (
    <div className="vh-page rg-page">
      <div className="vh-head rg-head">
        <div>
          <h1>Nothing reaches your menus until it has rendered a real clip and you&apos;ve <em>said yes</em>.</h1>
          <p className="vh-sub">
            {loaded && !error ? `${totals.approved} of ${all.length} workflows, styles and skills are in your menus.` : "Every workflow, style and video skill, and the proof behind each one."}
          </p>
        </div>
        <Btn className="vh-end" onClick={() => setAdding(true)}>
          <Icon.Plus width={14} height={14} /> Add a workflow, style or skill
        </Btn>
      </div>

      {error && (
        <div className="vh-note is-bad rg-error" role="alert">
          {error}
          <Btn size="sm" onClick={() => void loadHub()}>
            Try again
          </Btn>
        </div>
      )}

      <div className="rg-filters">
        <Seg<SystemPick>
          label="Which system"
          value={system}
          onChange={setSystem}
          options={[
            { id: "all", label: "All" },
            { id: "workflow", label: "Workflows" },
            { id: "style", label: "Styles" },
            { id: "skill", label: "Skills" },
          ]}
        />
        <label className="vh-search rg-search">
          <Icon.Search width={14} height={14} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, group or what it does" aria-label="Search the registry" />
        </label>
        <Chips<StatusPick> label="Status" value={status} onChange={setStatus} options={[{ id: "all", label: "Any status", count: found.length }, ...STATUSES.map((s) => ({ id: s, label: STATUS_NAME[s], count: counts[s] }))]} />
      </div>

      <div className="rg-cols">
        <section className="rg-main" aria-label="Registry entries">
          {!loaded ? (
            <div className="rg-skels" aria-label="Loading the registry">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="vh-skel" />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <Empty
              title={query ? `Nothing matches "${query}"` : `Nothing is ${status === "all" ? "here" : STATUS_NAME[status].toLowerCase()} yet`}
              action={
                <Btn
                  onClick={() => {
                    setQuery("");
                    setStatus("all");
                    setSystem("all");
                  }}
                >
                  Show everything
                </Btn>
              }
            >
              {status === "approved" ? "Approve an entry after watching the clip that proves it, and it appears here and in your menus." : status === "verified" ? "An entry becomes verified once its checks pass and a real clip has been rendered with it." : "Clear the filters to see the rest."}
            </Empty>
          ) : (
            groups.map(([group, items]) => (
              <section key={group} className="rg-group" aria-label={group}>
                <header className="rg-group-h">
                  <label className="rg-check">
                    <input type="checkbox" checked={items.every((i) => picked.has(i.id))} onChange={() => toggleMany(items.map((i) => i.id))} aria-label={`Select all ${items.length} in ${group}`} />
                  </label>
                  <h2>{group}</h2>
                  <span className="vh-mut vh-num">{items.length}</span>
                </header>
                <ul className="rg-list">
                  {items.map((item) => (
                    <Row
                      key={item.id}
                      item={item}
                      entry={registry.entries[item.id]}
                      run={tests.find((t) => t.id === item.id)}
                      picked={picked.has(item.id)}
                      busy={busy === item.id}
                      onPick={() => toggle(item.id)}
                      onOpen={() => setOpenId(item.id)}
                      onSwitchOn={() => void switchOn(item)}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
          {selected.length > 0 && <Bulk items={selected} renderer={renderer} flash={flash} onDone={() => setPicked(new Set())} />}
        </section>

        <aside className="rg-side">
          <Bench tests={tests} renderer={renderer} onOpen={setOpenId} />
          <RegistryCombo flash={flash} go={go} />
        </aside>
      </div>

      {open && <ItemSheet item={open} onClose={() => setOpenId(null)} onOpen={setOpenId} flash={flash} go={go} />}
      {adding && (
        <RegistryImport
          flash={flash}
          onClose={() => setAdding(false)}
          onAdded={(id) => {
            setAdding(false);
            setOpenId(id);
          }}
        />
      )}
    </div>
  );
}

// --- one row -------------------------------------------------------------------

function lastLine(entry: RegEntry | undefined, run: TestRun | undefined): { text: string; tone: "" | "bad" | "live" } {
  if (run && testLive(run)) return { text: `${PHASE[run.phase]}. ${run.note}`, tone: "live" };
  if (isTesting(entry)) return { text: `A test started ${relativeTime(entry!.testingSince!)} somewhere else`, tone: "live" };
  const t = entry?.tests[0];
  if (!t) return { text: "Never tested", tone: "" };
  const what = t.kind === "checks" ? "Checks" : "Render";
  return t.ok ? { text: `${what} passed ${relativeTime(t.at)}`, tone: "" } : { text: `${what} failed ${relativeTime(t.at)}. ${t.detail}`, tone: "bad" };
}

interface RowProps {
  item: HubItem;
  entry: RegEntry | undefined;
  run: TestRun | undefined;
  picked: boolean;
  busy: boolean;
  onPick: () => void;
  onOpen: () => void;
  onSwitchOn: () => void;
}

function Row({ item, entry, run, picked, busy, onPick, onOpen, onSwitchOn }: RowProps) {
  const status = statusOf(entry);
  const line = lastLine(entry, run);
  const live = run && testLive(run);
  const needsProof = ownScreen(item) && entry?.tests.find((t) => t.kind === "checks")?.ok;
  return (
    <li className={`rg-row is-${status} ${picked ? "is-picked" : ""}`}>
      <label className="rg-check">
        <input type="checkbox" checked={picked} onChange={onPick} aria-label={`Select ${item.name}`} />
      </label>
      <button type="button" className="rg-open" onClick={onOpen}>
        <ItemArt item={item} className="rg-art" />
        <span className="rg-name">
          <b>{item.name}</b>
          <span>{item.note || "No note written yet."}</span>
        </span>
      </button>
      <span className="rg-meta">
        {SYSTEM_WORD[item.system]}
        <span>{ENGINE_WORDS[item.engine]}</span>
      </span>
      <span className="rg-state">
        <RegChip status={status} />
        <span className={`rg-last ${line.tone ? `is-${line.tone}` : ""}`} title={line.text}>
          {line.text}
        </span>
      </span>
      <span className="rg-act">
        {live || isTesting(entry) ? (
          <span className="rg-running">
            <i className="vh-spin" aria-hidden /> Testing
          </span>
        ) : status === "disabled" ? (
          <Btn size="sm" onClick={onSwitchOn} disabled={busy}>
            Switch on
          </Btn>
        ) : status === "verified" ? (
          <Btn size="sm" className="rg-watch" onClick={onOpen}>
            <Icon.Play width={12} height={12} /> Watch and approve
          </Btn>
        ) : status === "approved" ? (
          <span className="rg-quiet">In your menus</span>
        ) : needsProof ? (
          <Btn size="sm" onClick={onOpen}>
            Add its proof
          </Btn>
        ) : (
          <Btn size="sm" onClick={() => testItem(item)} aria-label={`Test ${item.name}`}>
            Test
          </Btn>
        )}
      </span>
    </li>
  );
}

// --- bulk ------------------------------------------------------------------------

function Bulk({ items, renderer, flash, onDone }: { items: HubItem[]; renderer: RendererState; flash: PageProps["flash"]; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [checking, setChecking] = useState(false);
  const entries = useHub((s) => s.registry.entries);
  const ready = items.filter((i) => !ownScreen(i) && !entries[i.id]?.disabled);
  const skipped = items.length - ready.length;

  const runChecks = async () => {
    setChecking(true);
    const ids = items.map((i) => i.id);
    let failed: string | null = null;
    // The server takes 200 at a time.
    for (let i = 0; i < ids.length && !failed; i += 200) {
      const part = ids.slice(i, i + 200);
      const r = await reg("check-many", part[0], { ids: part });
      if (!r.ok) failed = r.error;
    }
    setChecking(false);
    if (failed) return flash(failed, true);
    const after = useHub.getState().registry.entries;
    const bad = ids.filter((id) => !after[id]?.tests.find((t) => t.kind === "checks")?.ok).length;
    flash(bad ? `${ids.length - bad} passed their checks, ${bad} didn't.` : `All ${ids.length} passed their checks.`, bad > 0);
    onDone();
  };

  const queue = () => {
    for (const i of ready) testItem(i);
    flash(`${ready.length} render ${ready.length === 1 ? "test" : "tests"} queued. Keep this tab open while they run.`);
    setAsking(false);
    onDone();
  };

  return (
    <div className="rg-bulk" role="region" aria-label="Selected entries">
      {asking ? (
        <>
          <p>
            {ready.length ? (
              <>
                <b>
                  {ready.length} render {ready.length === 1 ? "test" : "tests"}, about {minutes(ready.length * MIN_PER_TEST)}.
                </b>{" "}
                They run one at a time on your PC, 6 to 20 minutes each, and this tab has to stay open.
              </>
            ) : (
              <b>None of these can be rendered here. </b>
            )}
            {skipped > 0 && ` ${skipped} left out: switched off, or made on its own screen, which needs an existing video as proof.`}
            {renderer === "off" && <span className="rg-fix"> The local renderer isn&apos;t reachable. {FIX_RENDERER}.</span>}
          </p>
          <div className="vh-row">
            <Btn size="sm" tone="hot" disabled={!ready.length || renderer === "off"} onClick={queue}>
              Queue {ready.length}
            </Btn>
            <Btn size="sm" tone="ghost" onClick={() => setAsking(false)}>
              Not now
            </Btn>
          </div>
        </>
      ) : (
        <>
          <p>
            <b className="vh-num">{items.length} selected</b>
          </p>
          <div className="vh-row">
            <Btn size="sm" disabled={checking} onClick={() => void runChecks()}>
              {checking && <i className="vh-spin" aria-hidden />}
              {checking ? "Running checks" : "Run checks"}
            </Btn>
            <Btn size="sm" onClick={() => setAsking(true)}>
              Queue render tests
            </Btn>
            <Btn size="sm" tone="ghost" onClick={onDone}>
              Clear
            </Btn>
          </div>
        </>
      )}
    </div>
  );
}

// --- the test bench ----------------------------------------------------------------

function Bench({ tests, renderer, onOpen }: { tests: TestRun[]; renderer: RendererState; onOpen: (id: string) => void }) {
  const going = tests.filter(testLive);
  // Announce a change of step, not every tick of a render's progress note.
  const said = tests.map((t) => `${t.name}: ${phaseWord(t)}${testLive(t) ? "" : `. ${t.note}`}`).join(" ");
  return (
    <section className="rg-bench" aria-label="Test bench">
      <header className="rg-side-h">
        <h2>Test bench</h2>
        <span className={`vh-pill ${renderer === "on" ? "is-on" : ""}`} role="status">
          <i aria-hidden />
          {renderer === "on" ? "Local renderer on" : renderer === "off" ? "Local renderer off" : "Looking for the renderer"}
        </span>
      </header>
      {renderer === "off" && <p className="vh-note rg-fixnote">{FIX_RENDERER}</p>}
      <p className="rg-about">
        {going.length > 1 ? `Tests run one at a time on your PC, 6 to 20 minutes each. ${going.length} to go, about ${minutes(going.length * MIN_PER_TEST)} at most.` : `Tests run one at a time on your PC, 6 to 20 minutes each.`}
      </p>
      <p className="rg-sr" aria-live="polite">
        {said}
      </p>
      {tests.length > 0 && (
        <ul className="rg-tests">
          {tests.map((t) => (
            <li key={t.id} className={`is-${phaseWord(t) === "Checks passed" ? "half" : t.phase}`}>
              <button type="button" className="rg-test" onClick={() => onOpen(t.id)}>
                <span>
                  <b>{t.name}</b>
                  <em>{phaseWord(t)}</em>
                </span>
                <span className="rg-test-n">{t.note}</span>
              </button>
              {(t.phase === "queued" || !testLive(t)) && (
                <IconBtn label={t.phase === "queued" ? `Cancel the ${t.name} test` : `Dismiss ${t.name}`} onClick={() => clearTest(t.id)}>
                  <Icon.Close width={13} height={13} />
                </IconBtn>
              )}
              {testLive(t) && t.phase !== "queued" && <i className="vh-spin" aria-hidden />}
            </li>
          ))}
        </ul>
      )}
      {tests.length === 0 && <p className="rg-none">No tests running. Press Test on any entry to start one.</p>}
    </section>
  );
}
