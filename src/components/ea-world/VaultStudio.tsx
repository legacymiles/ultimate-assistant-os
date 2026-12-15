"use client";

// ---------------------------------------------------------------------------
// The Vault studio — four ledgers over one store.
//
// Features (the mechanics worth stealing, with their code), Bots (what you
// have and how each one fails), Strategies (the families, filed by how they
// die) and Ideas. One rail, one dense table, one record pane, and the bench
// dock along the bottom so drafting never means leaving what you are reading.
//
// Everything a judgement is attached to is drawn the same way everywhere (see
// Bits.tsx): a meter for a proportion, a chip for a class, one hue per feature
// category carried from the rail to the row to the record. Reading by colour
// first and word second is the whole point of a dense table — one you must
// read word by word may as well be a list.
//
// Two rules this never breaks: a missing number is never drawn as a zero
// (unmeasured and 0% are opposite facts), and colour never carries meaning on
// its own.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { STRATEGY_FAMILIES, STRATEGY_LABEL } from "@/lib/ea-world/strategies";
import {
  BAND_HUE,
  BAND_LABEL,
  CATEGORIES,
  PROVEN_LABEL,
  RISK_HUE,
  RISK_LABEL,
  categoryDef,
  hues,
  type FeatureCategory,
} from "@/lib/ea-world/categories";
import { bandFrom } from "@/lib/ea-world/intake";
import {
  EA_WORLD_KEY,
  loadRaw,
  remove,
  resolve,
  save,
  setDraft,
  toggleDraft,
  uid,
  upsert,
} from "@/lib/ea-world/store";
import {
  BOT_STATUS_LABEL,
  IDEA_STAGE_LABEL,
  PLATFORM_LABEL,
  emptyDraft,
  type Bot,
  type EaWorldStore,
  type Feature,
  type Idea,
} from "@/lib/ea-world/types";
import { reconcile } from "@/lib/sync/appState";

import { BenchDock } from "./Bench";
import { CatIcon, Chip, Dash, DrawdownCell, Meter, NumCell, PfCell, RankDots, StatTile, Star, Steps } from "./Bits";
import { BotRecord, EmptyPane, FeatureRecord, IdeaRecord, StrategyRecord } from "./Records";

type Section = "features" | "bots" | "strategies" | "ideas";

const SECTIONS: { id: Section; label: string; hint: string }[] = [
  { id: "features", label: "Features", hint: "mechanics worth stealing" },
  { id: "bots", label: "Bots", hint: "what you have, and how it fails" },
  { id: "strategies", label: "Strategies", hint: "the families, by how they die" },
  { id: "ideas", label: "Ideas", hint: "not built yet" },
];

/** A bot's risk band, from whichever evidence it has. */
function bandOf(b: Bot) {
  return bandFrom(b.sourceRisk, b.measuredRisk);
}

export function VaultStudio({ onGoAnalyze, onGoBench }: {
  /** The shell switches studios; the vault only asks it to. */
  onGoAnalyze: () => void;
  onGoBench: () => void;
}) {
  const [raw, setRaw] = useState<EaWorldStore | null>(null);
  // Declared here, above the loader that seeds it: the write path below
  // reads it, and so does the effect that fills it.
  const rawRef = useRef<EaWorldStore | null>(null);
  const [section, setSection] = useState<Section>("features");
  const [query, setQuery] = useState("");
  const [facet, setFacet] = useState<string>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [sort, setSort] = useState<"rank" | "name" | "new" | "risk" | "dd" | "mine">("rank");
  const search = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      await reconcile(EA_WORLD_KEY);
      if (!alive) return;
      const loaded = loadRaw();
      rawRef.current = loaded;
      setRaw(loaded);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const vault = useMemo(() => (raw ? resolve(raw) : null), [raw]);

  /**
   * Every write goes through here, and it takes a FUNCTION of the current
   * store rather than a finished one.
   *
   * Taking a value reads `raw` out of the render closure, so two writes in one
   * tick — drafting two rows quickly, which is the normal way to use the
   * bench — both compute from the same starting store and the second silently
   * discards the first. The ref is updated before setRaw so a second call in
   * the same tick already sees the first one's result.
   */
  const write = useCallback((update: (prev: EaWorldStore) => EaWorldStore) => {
    const current = rawRef.current;
    if (!current) return;
    const next = update(current);
    rawRef.current = next;
    setRaw(next);
    save(next);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        search.current?.focus();
      } else if (e.key === "Escape" && document.activeElement === search.current) {
        setQuery("");
        search.current?.blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const goSection = (s: Section) => {
    setSection(s);
    setFacet("all");
    setSelected(null);
  };

  if (!vault || !raw) {
    return (
      <div className="eaw flex h-[100dvh] items-center justify-center bg-canvas text-[12px] text-ink-faint">
        Opening the vault…
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const hit = (...fields: (string | string[] | undefined)[]) =>
    !q || fields.flat().filter(Boolean).join(" ").toLowerCase().includes(q);

  // --- rows ----------------------------------------------------------------

  const features = vault.features
    .filter((f) => hit(f.title, f.summary, f.tags, f.takenFrom, f.code, f.spec))
    .filter((f) =>
      facet === "all"
        ? true
        : facet.startsWith("cat:")
          ? f.category === facet.slice(4)
          : facet.startsWith("risk:")
            ? f.risk === facet.slice(5)
            : facet.startsWith("proven:")
              ? f.proven === facet.slice(7)
              : facet === "kind:code"
                ? f.kind === "code"
                : facet === "kind:spec"
                  ? f.kind === "spec"
                  : f.tags.includes(facet),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title)
        : sort === "new"
          ? b.addedAt - a.addedAt
          : b.rating - a.rating || a.complexity - b.complexity || a.title.localeCompare(b.title),
    );

  const bots = vault.bots
    .filter((b) => hit(b.name, b.how, b.weakness, b.tags, b.origin, b.measured))
    .filter((b) =>
      facet === "all"
        ? true
        : facet === "fav"
          ? b.favorite === true
          : facet.startsWith("st:")
            ? b.status === facet.slice(3)
            : facet.startsWith("band:")
              ? bandOf(b) === facet.slice(5)
              : b.strategy === facet,
    )
    .sort((a, b) => {
      // The leaderboard: favourites above everything, then your score high to
      // low, and UNRATED last — "unrated" and "rated 1" are opposite claims,
      // so an unrated bot must never sort above one you scored.
      if (sort === "mine") {
        if (!!b.favorite !== !!a.favorite) return b.favorite ? 1 : -1;
        const ra = a.rating ?? -1;
        const rb = b.rating ?? -1;
        if (rb !== ra) return rb - ra;
        return a.name.localeCompare(b.name);
      }
      if (sort === "new") return b.addedAt - a.addedAt;
      // Unmeasured sorts last rather than first: an unknown drawdown is not a
      // good drawdown, and a table that leads with it says the opposite.
      if (sort === "dd") return (a.metrics?.maxDrawdownPct ?? 1e9) - (b.metrics?.maxDrawdownPct ?? 1e9);
      if (sort === "risk")
        return Math.max(b.sourceRisk ?? 0, b.measuredRisk ?? 0) - Math.max(a.sourceRisk ?? 0, a.measuredRisk ?? 0);
      return a.name.localeCompare(b.name);
    });

  const ideas = vault.ideas
    .filter((i) => hit(i.title, i.body, i.tags))
    .filter((i) => (facet === "all" ? true : i.stage === facet))
    .sort((a, b) => b.addedAt - a.addedAt);

  const families = STRATEGY_FAMILIES.filter((f) =>
    hit(f.label, f.shape, f.earns, f.dies, f.tell, f.steal),
  );

  // --- header figures ------------------------------------------------------
  // Over everything, never over the filtered view: a headline number that
  // moves while you type is a number nobody can trust.

  const tested = vault.bots.filter((b) => b.metrics?.maxDrawdownPct !== undefined);
  const worstDd = tested.length ? Math.max(...tested.map((b) => b.metrics!.maxDrawdownPct!)) : undefined;
  const hazards = vault.features.filter((f) => f.risk === "hazard").length;
  const favourites = vault.bots.filter((b) => b.favorite).length;
  // The best thing you own, by your own score — shown on the tile so the
  // header answers "what am I happiest with?" without a click.
  const topBot = [...vault.bots]
    .filter((b) => b.rating !== undefined)
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.name.localeCompare(b.name))[0];
  const unproven = vault.features.filter((f) => f.proven === "unproven").length;
  const catCounts = new Map<FeatureCategory, number>();
  for (const f of vault.features) catCounts.set(f.category, (catCounts.get(f.category) ?? 0) + 1);

  const drafted = (id: string) =>
    raw.draft.featureIds.includes(id) || raw.draft.botIds.includes(id) || raw.draft.ideaIds.includes(id);
  const draftKind = (s: Section) =>
    s === "bots" ? ("botIds" as const) : s === "ideas" ? ("ideaIds" as const) : ("featureIds" as const);
  const toggle = (s: Section, id: string) => write((s0) => toggleDraft(s0, draftKind(s), id));

  // --- creating ------------------------------------------------------------

  const add = () => {
    const now = Date.now();
    if (section === "bots") {
      const b: Bot = {
        id: uid("b"), name: "", platform: "mt4", strategy: "unknown", status: "reference",
        origin: "", how: "", weakness: "", requires: "", measured: "", binaryPath: "",
        tags: [], sources: [], featureIds: [], notes: "", addedAt: now,
      };
      write((s0) => upsert(s0, "bots", b));
      setSelected(b.id);
    } else if (section === "ideas") {
      const i: Idea = { id: uid("i"), title: "", body: "", stage: "raw", tags: [], addedAt: now };
      write((s0) => upsert(s0, "ideas", i));
      setSelected(i.id);
    } else {
      const f: Feature = {
        id: uid("f"), title: "", summary: "", kind: "code", lang: "mql4", code: "", spec: "",
        takenFrom: "", category: "entry", tags: [], rating: 3, complexity: 2, risk: "safe",
        proven: "unproven", addedAt: now,
      };
      write((s0) => upsert(s0, "features", f));
      setSection("features");
      setSelected(f.id);
    }
  };

  /** A one-field edit from a row — starring, or setting a rank. */
  const patchBot = (id: string, patch: Partial<Bot>) =>
    write((s0) => {
      const current = resolve(s0).bots.find((b) => b.id === id);
      // Starring a SEEDED bot has to write the whole record into the store,
      // not a fragment: the store holds overrides by id, and a half record
      // would replace the seed with one missing every other field.
      return current ? upsert(s0, "bots", { ...current, ...patch }) : s0;
    });

  /** Same, for a feature's steal value. */
  const patchFeature = (id: string, patch: Partial<Feature>) =>
    write((s0) => {
      const current = resolve(s0).features.find((f) => f.id === id);
      return current ? upsert(s0, "features", { ...current, ...patch }) : s0;
    });

  const del = (collection: "bots" | "features" | "ideas", id: string) => {
    write((s0) => remove(s0, collection, id));
    setSelected(null);
  };

  // --- record pane ---------------------------------------------------------

  const pane = () => {
    if (section === "strategies") {
      const fam = families.find((f) => f.id === selected);
      return fam ? (
        <StrategyRecord
          family={fam}
          bots={vault.bots}
          onOpenBot={(id) => { setSection("bots"); setFacet("all"); setSelected(id); }}
        />
      ) : (
        <EmptyPane hint="Pick a family. Each says how it earns, how it dies, the tell that gives it away, and what is worth lifting out of it even if you would never run it." />
      );
    }
    if (section === "bots") {
      const bot = vault.bots.find((b) => b.id === selected);
      return bot ? (
        <BotRecord
          key={bot.id}
          bot={bot}
          features={vault.features}
          drafted={drafted(bot.id)}
          own={vault.isOwn(bot.id)}
          onDraft={() => toggle("bots", bot.id)}
          onSave={(b) => write((s0) => upsert(s0, "bots", b))}
          onDelete={() => del("bots", bot.id)}
          onOpenFeature={(id) => { setSection("features"); setFacet("all"); setSelected(id); }}
        />
      ) : (
        <EmptyPane hint="Pick a bot. The numbers, the tells, the source and the features taken out of it are all on the record." />
      );
    }
    if (section === "ideas") {
      const idea = vault.ideas.find((i) => i.id === selected);
      return idea ? (
        <IdeaRecord
          key={idea.id}
          idea={idea}
          drafted={drafted(idea.id)}
          own={vault.isOwn(idea.id)}
          onDraft={() => toggle("ideas", idea.id)}
          onSave={(i) => write((s0) => upsert(s0, "ideas", i))}
          onDelete={() => del("ideas", idea.id)}
        />
      ) : (
        <EmptyPane hint="Ideas for the bot that does not exist yet, with the stage each has reached." />
      );
    }
    const feature = vault.features.find((f) => f.id === selected);
    return feature ? (
      <FeatureRecord
        key={feature.id}
        feature={feature}
        drafted={drafted(feature.id)}
        own={vault.isOwn(feature.id)}
        onDraft={() => toggle("features", feature.id)}
        onSave={(f) => write((s0) => upsert(s0, "features", f))}
        onDelete={() => del("features", feature.id)}
      />
    ) : (
      <EmptyPane hint="Pick a feature. The short overview is the row; the code, the spec and what it costs to adopt are here." />
    );
  };


  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* --- the vault's own instruments --------------------------------
          Six figures over EVERYTHING, never over the filtered view: a
          headline number that moves while you type is one nobody trusts. */}
      <div className="shrink-0 border-b border-line-soft">
        {/* Three figures, not seven. The rest were counts you can already see
            where they matter: bots and features are on the rail, unproven is a
            rail filter, and what is on the bench is in the dock. A header that
            shows everything is one nobody reads.

            Capped in width so three tiles do not stretch across a wide screen
            — a number spread over 400px stops reading as an instrument. */}
        <div className="flex max-w-[560px] gap-2 overflow-x-auto px-3 py-2">
          <StatTile
            label="Worst drawdown"
            value={worstDd === undefined ? <span className="text-[13px] text-ink-faint">—</span> : `${worstDd.toFixed(1)}%`}
            hue={worstDd !== undefined && worstDd >= 25 ? 2 : 150}
            alert={worstDd !== undefined && worstDd >= 25}
            sub={tested.length ? `across ${tested.length} measured` : "nothing measured yet"}
          />
          <StatTile
            label="Favourites"
            value={favourites}
            hue={38}
            sub={topBot ? `top: ${topBot.name}` : "none starred yet"}
          />
          <StatTile label="Hazards" value={hazards} hue={2} alert={hazards > 0} sub="features that add risk" />
        </div>

        <nav className="flex gap-1 overflow-x-auto px-2 pb-1.5">
          {SECTIONS.map((s) => {
            const on = section === s.id;
            return (
              <button
                key={s.id}
                onClick={() => goSection(s.id)}
                title={s.hint}
                className={`shrink-0 rounded px-2.5 py-1 text-[12px] transition ${
                  on
                    ? "bg-elevated font-medium text-ink shadow-[inset_0_-2px_0_0_var(--eaw-accent)]"
                    : "text-ink-muted hover:bg-panel hover:text-ink"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* --- rail ----------------------------------------------------- */}
        {(
          <nav className="hidden w-[220px] shrink-0 flex-col overflow-auto border-r border-line bg-panel md:flex">
            {section === "features" && (
              <>
                <RailGroup title="Category">
                  <RailItem label="Everything" n={vault.features.length} on={facet === "all"} onClick={() => setFacet("all")} />
                  {CATEGORIES.map((c) => {
                    const n = catCounts.get(c.id) ?? 0;
                    if (n === 0) return null;
                    return (
                      <RailItem
                        key={c.id}
                        label={c.label}
                        hint={c.question}
                        n={n}
                        hue={c.hue}
                        icon={c.icon}
                        on={facet === `cat:${c.id}`}
                        onClick={() => setFacet(`cat:${c.id}`)}
                      />
                    );
                  })}
                </RailGroup>
                <RailGroup title="Safe to adopt?">
                  {(["safe", "caution", "hazard"] as const).map((r) => {
                    const n = vault.features.filter((f) => f.risk === r).length;
                    if (n === 0) return null;
                    return <RailItem key={r} label={RISK_LABEL[r]} n={n} hue={RISK_HUE[r]} on={facet === `risk:${r}`} onClick={() => setFacet(`risk:${r}`)} />;
                  })}
                </RailGroup>
                <RailGroup title="Proven?">
                  {(["live", "tested", "unproven"] as const).map((p) => {
                    const n = vault.features.filter((f) => f.proven === p).length;
                    if (n === 0) return null;
                    return <RailItem key={p} label={PROVEN_LABEL[p]} n={n} on={facet === `proven:${p}`} onClick={() => setFacet(`proven:${p}`)} />;
                  })}
                </RailGroup>
                <RailGroup title="Form">
                  <RailItem label="Has code" n={vault.features.filter((f) => f.kind === "code").length} on={facet === "kind:code"} onClick={() => setFacet("kind:code")} />
                  <RailItem label="Spec only" n={vault.features.filter((f) => f.kind === "spec").length} on={facet === "kind:spec"} onClick={() => setFacet("kind:spec")} />
                </RailGroup>
              </>
            )}

            {section === "bots" && (
              <>
                <RailGroup title="Yours">
                  <RailItem label="All bots" n={vault.bots.length} on={facet === "all"} onClick={() => setFacet("all")} />
                  <RailItem
                    label="Favourites"
                    hint="the ones you starred"
                    n={favourites}
                    hue={38}
                    on={facet === "fav"}
                    onClick={() => setFacet("fav")}
                  />
                </RailGroup>
                <RailGroup title="Strategy family">
                  {STRATEGY_FAMILIES.map((f) => {
                    const n = vault.bots.filter((b) => b.strategy === f.id).length;
                    if (n === 0) return null;
                    return <RailItem key={f.id} label={f.label} n={n} on={facet === f.id} onClick={() => setFacet(f.id)} />;
                  })}
                </RailGroup>
                <RailGroup title="Risk band">
                  {(["contained", "moderate", "high", "extreme", "unknown"] as const).map((b) => {
                    const n = vault.bots.filter((x) => bandOf(x) === b).length;
                    if (n === 0) return null;
                    return <RailItem key={b} label={BAND_LABEL[b]} n={n} hue={BAND_HUE[b]} on={facet === `band:${b}`} onClick={() => setFacet(`band:${b}`)} />;
                  })}
                </RailGroup>
                <RailGroup title="Status">
                  {(Object.keys(BOT_STATUS_LABEL) as (keyof typeof BOT_STATUS_LABEL)[]).map((k) => {
                    const n = vault.bots.filter((b) => b.status === k).length;
                    if (n === 0) return null;
                    return <RailItem key={k} label={BOT_STATUS_LABEL[k]} n={n} on={facet === `st:${k}`} onClick={() => setFacet(`st:${k}`)} />;
                  })}
                </RailGroup>
              </>
            )}

            {section === "ideas" && (
              <RailGroup title="Stage">
                <RailItem label="All ideas" n={vault.ideas.length} on={facet === "all"} onClick={() => setFacet("all")} />
                {(Object.keys(IDEA_STAGE_LABEL) as (keyof typeof IDEA_STAGE_LABEL)[]).map((k) => {
                  const n = vault.ideas.filter((i) => i.stage === k).length;
                  if (n === 0) return null;
                  return <RailItem key={k} label={IDEA_STAGE_LABEL[k]} n={n} on={facet === k} onClick={() => setFacet(k)} />;
                })}
              </RailGroup>
            )}

            {section === "strategies" && (
              <RailGroup title="Filed by how they die">
                <RailItem label="All families" n={STRATEGY_FAMILIES.length} on onClick={() => setFacet("all")} />
              </RailGroup>
            )}

            <div className="mt-auto border-t border-line px-3 py-2 text-[11px] leading-relaxed text-ink-faint">
              The twelve dictated specs are read live from the EA Feature List, so the two cannot drift.
              Everything you add or edit here is yours, and syncs.
            </div>
          </nav>
        )}

        {/* --- centre ---------------------------------------------------- */}
        <main className="flex min-w-0 flex-1 flex-col">
          {(
            <>
              <div className="flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-2">
                <input
                  ref={search}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${section}  ·  /`}
                  className="min-w-0 flex-1 rounded-sm bg-canvas px-2 py-1 font-mono text-[11.5px] text-ink outline-none ring-1 ring-inset ring-line placeholder:text-ink-faint focus:ring-brand"
                />
                {section !== "strategies" && (
                  <>
                    <select
                      value={sort}
                      onChange={(e) => setSort(e.target.value as typeof sort)}
                      className="shrink-0 rounded-sm border border-line bg-canvas px-1.5 py-1 font-mono text-[10.5px] uppercase tracking-wide text-ink-muted outline-none focus:border-brand"
                    >
                      <option value="rank">{section === "bots" ? "Sort: name" : "Sort: steal value"}</option>
                      {section === "bots" && <option value="mine">Sort: my ranking</option>}
                      {section === "bots" && <option value="dd">Sort: drawdown</option>}
                      {section === "bots" && <option value="risk">Sort: risk</option>}
                      {section !== "bots" && <option value="name">Sort: name</option>}
                      <option value="new">Sort: newest</option>
                    </select>
                    <button
                      onClick={add}
                      className="shrink-0 rounded bg-brand px-2 py-1 text-[11.5px] font-medium text-white transition hover:bg-brand-2"
                    >
                      + New
                    </button>
                  </>
                )}
              </div>

              <div className="min-h-0 flex-1 overflow-auto">
                {section === "features" && (
                  <FeatureTable
                    rows={features}
                    selected={selected}
                    onSelect={setSelected}
                    drafted={drafted}
                    onDraft={(id) => toggle("features", id)}
                    onPatch={patchFeature}
                  />
                )}
                {section === "bots" && (
                  <BotTable
                    rows={bots}
                    selected={selected}
                    onSelect={setSelected}
                    drafted={drafted}
                    onDraft={(id) => toggle("bots", id)}
                    onPatch={patchBot}
                  />
                )}
                {section === "ideas" && (
                  <IdeaTable rows={ideas} selected={selected} onSelect={setSelected} drafted={drafted} onDraft={(id) => toggle("ideas", id)} />
                )}
                {section === "strategies" && (
                  <FamilyTable rows={families} counts={vault.bots} selected={selected} onSelect={setSelected} />
                )}
              </div>
            </>
          )}
        </main>

        {/* --- record ---------------------------------------------------- */}
        {(
          <aside className="hidden w-[420px] shrink-0 flex-col overflow-hidden border-l border-line bg-panel lg:flex xl:w-[520px]">
            {pane()}
          </aside>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-40 flex flex-col bg-canvas lg:hidden">
          <button
            onClick={() => setSelected(null)}
            className="shrink-0 border-b border-line bg-panel-2 px-3 py-2 text-left text-[12px] text-ink-muted"
          >
            ← Back to {section}
          </button>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-panel">{pane()}</div>
        </div>
      )}

      {/* The dock stays, because drafting has to be possible without leaving
          what you are reading. Opening it now goes to the Bench studio rather
          than unfolding a sheet over the table — the assembly room is a room. */}
      <BenchDock
        draft={raw.draft}
        features={vault.features}
        onOpen={onGoBench}
        onClear={() => write((s0) => setDraft(s0, { ...emptyDraft(), goal: s0.draft.goal }))}
      />
    </div>
  );
}

// --- rail -------------------------------------------------------------------

function RailGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-line-soft py-1">
      <div className="px-3 py-1 text-[9.5px] font-medium uppercase tracking-[0.1em] text-ink-muted">
        {title}
      </div>
      <ul>{children}</ul>
    </div>
  );
}

function RailItem({
  label, hint, n, on, onClick, hue, icon,
}: {
  label: string;
  hint?: string;
  n: number;
  on: boolean;
  onClick: () => void;
  hue?: number;
  icon?: Parameters<typeof CatIcon>[0]["icon"];
}) {
  const h = hue !== undefined ? hues(hue) : null;
  return (
    <li>
      <button
        onClick={onClick}
        title={hint}
        className={`flex w-full items-center gap-2 px-3 py-[5px] text-left text-[12px] transition ${
          on ? "bg-elevated text-ink" : "text-ink-muted hover:bg-panel-2 hover:text-ink"
        }`}
        style={
          on
            ? { boxShadow: `inset 2px 0 0 0 ${h ? h.edge : "var(--color-brand)"}` }
            : undefined
        }
      >
        {icon && hue !== undefined ? (
          <CatIcon icon={icon} hue={hue} size={16} />
        ) : hue !== undefined ? (
          <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: h!.edge }} />
        ) : (
          <span className="h-[7px] w-[7px] shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-ink-faint">{n}</span>
      </button>
    </li>
  );
}

// --- tables -----------------------------------------------------------------

// The primary column takes w-full so that, under table-fixed, it absorbs every
// pixel the sized columns do not claim. Without it the browser splits the
// leftover space and the title ends up half the table wide on a phone, where
// every other column is display:none.
function Th({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return (
    <th className={`px-2 py-1.5 text-left text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-muted ${className}`}>
      {children}
    </th>
  );
}

function DraftCell({ on, onClick, what }: { on: boolean; onClick: () => void; what: string }) {
  return (
    <td className="w-9 px-1 py-1.5 text-center align-middle">
      <button
        onClick={(e) => { e.stopPropagation(); onClick(); }}
        aria-label={on ? `Remove ${what} from the bench` : `Draft ${what} onto the bench`}
        title={on ? "On the bench" : "Draft onto the bench"}
        className={`h-5 w-5 rounded border font-mono text-[11px] leading-none transition ${
          on ? "border-amber-500/50 bg-amber-500/15 text-amber-400" : "border-line text-ink-faint hover:border-ink-faint hover:text-ink"
        }`}
      >
        {on ? "✓" : "+"}
      </button>
    </td>
  );
}

function Empty({ what }: { what: string }) {
  return (
    <p className="px-3 py-12 text-center text-[12px] leading-relaxed text-ink-muted">
      Nothing matches.
      <span className="mt-1 block text-ink-faint">Clear the search, or add {what} with + New.</span>
    </p>
  );
}

function rowClass(on: boolean, draftedRow: boolean) {
  return `eaw-row cursor-pointer border-b border-line-soft transition hover:bg-panel ${
    draftedRow ? "eaw-drafted" : ""
  } ${on ? "bg-elevated" : ""}`;
}

function FeatureTable({
  rows, selected, onSelect, drafted, onDraft, onPatch,
}: {
  rows: Feature[];
  selected: string | null;
  onSelect: (id: string) => void;
  drafted: (id: string) => boolean;
  onDraft: (id: string) => void;
  /** Re-ranking a feature happens in the row, which is why ranks stay current. */
  onPatch: (id: string, patch: Partial<Feature>) => void;
}) {
  if (rows.length === 0) return <Empty what="a feature" />;
  return (
    <table className="w-full table-fixed border-collapse text-[12px]">
      <thead className="sticky top-0 z-10 bg-panel-2">
        <tr className="border-b border-line">
          <Th className="w-9" />
          <Th className="w-full">Feature</Th>
          <Th className="hidden w-[108px] lg:table-cell">Category</Th>
          <Th className="hidden w-[72px] sm:table-cell">Steal</Th>
          <Th className="hidden w-[56px] xl:table-cell">Work</Th>
          <Th className="hidden w-[76px] md:table-cell">Adopt</Th>
          <Th className="hidden w-[88px] 2xl:table-cell">Proven</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((f) => {
          const cat = categoryDef(f.category);
          const h = hues(cat.hue);
          return (
            <tr
              key={f.id}
              onClick={() => onSelect(f.id)}
              data-on={f.id === selected}
              className={rowClass(f.id === selected, drafted(f.id))}
              style={{ boxShadow: f.id === selected ? `inset 2px 0 0 0 ${h.edge}` : undefined }}
            >
              <DraftCell on={drafted(f.id)} onClick={() => onDraft(f.id)} what={f.title} />
              <td className="min-w-0 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="lg:hidden">
                    <CatIcon icon={cat.icon} hue={cat.hue} size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-medium text-ink">{f.title || "Untitled feature"}</span>
                      {f.kind === "spec" && (
                        <span className="shrink-0 rounded bg-elevated px-1 font-mono text-[9px] uppercase text-ink-faint">
                          spec
                        </span>
                      )}
                    </span>
                    <span className="mt-px block truncate text-[11.5px] text-ink-muted">{f.summary}</span>
                  </span>
                </div>
              </td>
              <td className="hidden px-2 py-1.5 lg:table-cell">
                <span className="flex items-center gap-1.5">
                  <CatIcon icon={cat.icon} hue={cat.hue} size={16} />
                  <span className="truncate text-[11px]" style={{ color: h.text }}>{cat.label}</span>
                </span>
              </td>
              <td className="hidden px-2 py-1.5 sm:table-cell" onClick={(e) => e.stopPropagation()}>
                <RankDots
                  value={f.rating}
                  onChange={(rating) => rating !== undefined && onPatch(f.id, { rating })}
                  hue={cat.hue}
                  what={f.title || "this feature"}
                  allowClear={false}
                />
              </td>
              <td className="hidden px-2 py-1.5 xl:table-cell">
                <Steps n={f.complexity} />
              </td>
              <td className="hidden px-2 py-1.5 md:table-cell">
                <Chip hue={RISK_HUE[f.risk]} solid={f.risk === "hazard"} title={RISK_LABEL[f.risk]}>
                  {f.risk === "safe" ? "safe" : f.risk === "caution" ? "care" : "hazard"}
                </Chip>
              </td>
              <td className="hidden px-2 py-1.5 2xl:table-cell">
                <span className="font-mono text-[10px] uppercase tracking-wide text-ink-faint">
                  {PROVEN_LABEL[f.proven]}
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function BotTable({
  rows, selected, onSelect, drafted, onDraft, onPatch,
}: {
  rows: Bot[];
  selected: string | null;
  onSelect: (id: string) => void;
  drafted: (id: string) => boolean;
  onDraft: (id: string) => void;
  /** Starring and ranking happen in the row — never behind an editor. */
  onPatch: (id: string, patch: Partial<Bot>) => void;
}) {
  if (rows.length === 0) return <Empty what="a bot" />;
  return (
    <table className="w-full table-fixed border-collapse text-[12px]">
      <thead className="sticky top-0 z-10 bg-panel-2">
        <tr className="border-b border-line">
          <Th className="w-9" />
          <Th className="w-7" />
          <Th className="w-full">Expert Advisor</Th>
          <Th className="w-[76px]">My rank</Th>
          <Th className="hidden w-[100px] xl:table-cell">Family</Th>
          <Th className="w-[100px] text-right">Max DD</Th>
          <Th className="hidden w-[52px] text-right sm:table-cell">PF</Th>
          <Th className="hidden w-[56px] text-right md:table-cell">Win</Th>
          <Th className="hidden w-[62px] text-right 2xl:table-cell">Trades</Th>
          <Th className="hidden w-[62px] text-right lg:table-cell">Naked</Th>
          <Th className="w-[96px]">Risk</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((b) => {
          const band = bandOf(b);
          const m = b.metrics;
          return (
            <tr
              key={b.id}
              onClick={() => onSelect(b.id)}
              data-on={b.id === selected}
              className={rowClass(b.id === selected, drafted(b.id))}
            >
              <DraftCell on={drafted(b.id)} onClick={() => onDraft(b.id)} what={b.name} />
              <td className="w-7 px-0 py-1.5 text-center align-middle">
                <Star
                  on={b.favorite === true}
                  onToggle={() => onPatch(b.id, { favorite: !b.favorite })}
                  what={b.name || "this bot"}
                />
              </td>
              <td className="min-w-0 px-2 py-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-medium text-ink">{b.name || "Untitled bot"}</span>
                  <span className="shrink-0 font-mono text-[9px] uppercase text-ink-faint">
                    {PLATFORM_LABEL[b.platform]} · {BOT_STATUS_LABEL[b.status]}
                  </span>
                </div>
                <div className="truncate text-[11.5px] text-ink-muted">
                  {b.weakness ? (
                    <><span className="text-ink-faint">dies: </span>{b.weakness}</>
                  ) : (
                    <span className="text-amber-500/80">failure mode not stated</span>
                  )}
                </div>
              </td>
              <td className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                <RankDots
                  value={b.rating}
                  onChange={(rating) => onPatch(b.id, { rating })}
                  what={b.name || "this bot"}
                />
              </td>
              <td className="hidden px-2 py-1.5 text-ink-muted xl:table-cell">
                <span className="truncate text-[11px]">{STRATEGY_LABEL[b.strategy]}</span>
              </td>
              <td className="px-2 py-1.5 text-right">
                <DrawdownCell pct={m?.maxDrawdownPct} />
              </td>
              <td className="hidden px-2 py-1.5 text-right sm:table-cell">
                <PfCell pf={m?.profitFactor} />
              </td>
              <td className="hidden px-2 py-1.5 text-right md:table-cell">
                <NumCell n={m?.winRatePct} digits={0} suffix="%" />
              </td>
              <td className="hidden px-2 py-1.5 text-right 2xl:table-cell">
                <NumCell n={m?.trades} />
              </td>
              <td className="hidden px-2 py-1.5 text-right lg:table-cell">
                {m?.maxNakedMultiple === undefined ? (
                  <Dash />
                ) : (
                  <span
                    className="font-mono text-[11px] tabular-nums"
                    style={{ color: hues(m.maxNakedMultiple >= 10 ? 2 : 150).text }}
                    title={`${m.maxNakedLots?.toFixed(2)} lots unhedged at peak`}
                  >
                    {m.maxNakedMultiple.toFixed(0)}×
                  </span>
                )}
              </td>
              <td className="px-2 py-1.5">
                <span className="flex items-center gap-1.5">
                  <Meter
                    value={Math.max(b.sourceRisk ?? 0, b.measuredRisk ?? 0) / 100}
                    hue={BAND_HUE[band]}
                    width={24}
                  />
                  <span className="truncate font-mono text-[9.5px] uppercase" style={{ color: hues(BAND_HUE[band]).text }}>
                    {BAND_LABEL[band]}
                  </span>
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function IdeaTable({
  rows, selected, onSelect, drafted, onDraft,
}: {
  rows: Idea[];
  selected: string | null;
  onSelect: (id: string) => void;
  drafted: (id: string) => boolean;
  onDraft: (id: string) => void;
}) {
  if (rows.length === 0) return <Empty what="an idea" />;
  const hue = (s: Idea["stage"]) =>
    s === "built" ? 150 : s === "specced" ? 212 : s === "worth-testing" ? 50 : s === "rejected" ? 220 : 280;
  return (
    <table className="w-full table-fixed border-collapse text-[12px]">
      <thead className="sticky top-0 z-10 bg-panel-2">
        <tr className="border-b border-line">
          <Th className="w-9" />
          <Th className="w-full">Idea</Th>
          <Th className="w-[120px]">Stage</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((i) => (
          <tr
            key={i.id}
            onClick={() => onSelect(i.id)}
            data-on={i.id === selected}
            className={rowClass(i.id === selected, drafted(i.id))}
          >
            <DraftCell on={drafted(i.id)} onClick={() => onDraft(i.id)} what={i.title} />
            <td className="min-w-0 px-2 py-1.5">
              <div className={`truncate font-medium ${i.stage === "rejected" ? "text-ink-muted line-through" : "text-ink"}`}>
                {i.title || "Untitled idea"}
              </div>
              <div className="truncate text-[11.5px] text-ink-muted">{i.body.split("\n")[0]}</div>
            </td>
            <td className="px-2 py-1.5">
              <Chip hue={hue(i.stage)}>{IDEA_STAGE_LABEL[i.stage]}</Chip>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FamilyTable({
  rows, counts, selected, onSelect,
}: {
  rows: typeof STRATEGY_FAMILIES;
  counts: Bot[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  if (rows.length === 0) return <Empty what="nothing — these are built in" />;
  return (
    <table className="w-full table-fixed border-collapse text-[12px]">
      <thead className="sticky top-0 z-10 bg-panel-2">
        <tr className="border-b border-line">
          <Th className="w-full">Family</Th>
          <Th className="hidden w-[44%] md:table-cell">How it dies</Th>
          <Th className="w-[60px] text-right">Yours</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((f) => {
          const n = counts.filter((b) => b.strategy === f.id).length;
          return (
            <tr
              key={f.id}
              onClick={() => onSelect(f.id)}
              data-on={f.id === selected}
              className={rowClass(f.id === selected, false)}
            >
              <td className="min-w-0 px-2 py-1.5">
                <div className="truncate font-medium text-ink">{f.label}</div>
                <div className="truncate text-[11.5px] text-ink-muted">{f.shape}</div>
              </td>
              <td className="hidden px-2 py-1.5 md:table-cell">
                <span className="line-clamp-2 text-[11.5px] leading-snug text-ink-faint">{f.dies}</span>
              </td>
              <td className="px-2 py-1.5 text-right font-mono text-[11px] tabular-nums">
                {n === 0 ? <Dash /> : <span className="text-ink-muted">{n}</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
