"use client";

// ---------------------------------------------------------------------------
// The right-hand column: one record, in full.
//
// Every record reads before it edits. The vault's job most of the time is to
// be read — "what was that feature, and what did it cost" — so editing is a
// mode you enter, not the default state of a form sitting there inviting
// typos into data that was already right.
//
// The bot record carries the source editor. Source is TEXT here, synced like
// everything else, because the whole value of keeping source is being able to
// read it — an .ex4 is 90KB that tells you nothing when you open it. The
// compiled file stays on disk and the record says where.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";
import {
  familyFor,
  STRATEGY_FAMILIES,
  STRATEGY_LABEL,
  type StrategyFamily,
} from "@/lib/ea-world/strategies";
import {
  BOT_STATUS_LABEL,
  IDEA_STAGE_LABEL,
  PLATFORM_LABEL,
  type Bot,
  type Feature,
  type Idea,
  type Lang,
  type SourceFile,
} from "@/lib/ea-world/types";
import { uid } from "@/lib/ea-world/store";
import { CodeBlock, CodeEditor, CopyButton } from "./CodeBlock";
import { CatIcon, Chip, Dash, DrawdownCell, Meter, NumCell, PfCell, RankDots, Star, Steps } from "./Bits";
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
  type FeatureRisk,
  type Proven,
} from "@/lib/ea-world/categories";
import { bandFrom } from "@/lib/ea-world/intake";

// --- small shared pieces ----------------------------------------------------

export function PaneHead({
  kind,
  title,
  drafted,
  own,
  onDraft,
  onEdit,
  onDelete,
}: {
  kind: string;
  title: string;
  drafted?: boolean;
  own?: boolean;
  onDraft?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="sticky top-0 z-10 border-b border-line bg-panel-2 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wide text-ink-faint">{kind}</span>
        {own && (
          <span className="rounded border border-line px-1 font-mono text-[9.5px] uppercase text-ink-faint">
            yours
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {onDraft && (
            <button
              onClick={onDraft}
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide transition ${
                drafted
                  ? "border-amber-500/50 bg-amber-500/10 text-amber-400"
                  : "border-line text-ink-faint hover:border-ink-faint hover:text-ink"
              }`}
            >
              {drafted ? "on bench" : "+ bench"}
            </button>
          )}
          {onEdit && (
            <button
              onClick={onEdit}
              className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:border-ink-faint hover:text-ink"
            >
              Edit
            </button>
          )}
          {onDelete && (
            <button
              onClick={onDelete}
              className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:border-red-500/50 hover:text-red-400"
            >
              Delete
            </button>
          )}
        </div>
      </div>
      <h2 className="mt-1 text-[14px] font-semibold leading-snug text-ink">{title}</h2>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-line-soft px-3 py-2">
      <div className="text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">{label}</div>
      <div className="mt-0.5 text-[12px] leading-relaxed text-ink">{children}</div>
    </div>
  );
}

/** One cell in a record's metric grid. The label is small; the figure is not. */
function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-muted">{label}</div>
      <div className="mt-0.5 text-[12px] text-ink">{children}</div>
    </div>
  );
}

function Prose({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((p, i) =>
        p.trim() === "" ? null : (
          <p key={i} className={i === 0 ? "" : "mt-2"}>
            {p}
          </p>
        ),
      )}
    </>
  );
}

export function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return <span className="text-ink-faint">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <span
          key={t}
          className="rounded border border-line bg-canvas px-1.5 py-px font-mono text-[10px] text-ink-muted"
        >
          {t}
        </span>
      ))}
    </span>
  );
}


function Field({
  label,
  value,
  onChange,
  rows = 1,
  placeholder,
  mono,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
  mono?: boolean;
}) {
  const cls = `w-full rounded border border-line bg-canvas px-2 py-1 text-[12px] leading-relaxed text-ink outline-none placeholder:text-ink-faint focus:border-brand ${
    mono ? "font-mono text-[11.5px]" : ""
  }`;
  return (
    <label className="block px-3 py-1.5">
      <span className="mb-1 block text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
        {label}
      </span>
      {rows > 1 ? (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={rows} placeholder={placeholder} className={`${cls} resize-y`} />
      ) : (
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cls} />
      )}
    </label>
  );
}

function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="block px-3 py-1.5">
      <span className="mb-1 block text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded border border-line bg-canvas px-2 py-1 text-[12px] text-ink outline-none focus:border-brand"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const LANGS: { value: Lang; label: string }[] = [
  { value: "mql4", label: "MQL4" },
  { value: "mql5", label: "MQL5" },
  { value: "python", label: "Python" },
  { value: "text", label: "Text" },
];

function EditBar({ onSave, onCancel }: { onSave: () => void; onCancel: () => void }) {
  return (
    <div className="sticky bottom-0 flex items-center gap-2 border-t border-line bg-panel-2 px-3 py-2">
      <button
        onClick={onSave}
        className="rounded bg-brand px-2.5 py-1 text-[12px] font-medium text-white transition hover:bg-brand-2"
      >
        Save
      </button>
      <button
        onClick={onCancel}
        className="rounded border border-line px-2.5 py-1 text-[12px] text-ink-muted transition hover:text-ink"
      >
        Cancel
      </button>
      <span className="ml-auto text-[11px] text-ink-faint">Synced to every device you sign in on.</span>
    </div>
  );
}

// --- feature ----------------------------------------------------------------

export function FeatureRecord({
  feature,
  drafted,
  own,
  onDraft,
  onSave,
  onDelete,
}: {
  feature: Feature;
  drafted: boolean;
  own: boolean;
  onDraft: () => void;
  onSave: (f: Feature) => void;
  onDelete: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const [d, setD] = useState<Feature>(feature);

  // A different record selected while editing: drop the half-typed copy rather
  // than carry it onto the new record, which would save it under the wrong id.
  if (!edit && d.id !== feature.id) setD(feature);

  const start = () => {
    setD(feature);
    setEdit(true);
  };

  if (edit) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PaneHead kind="Feature · editing" title={d.title || "Untitled feature"} />
        <div className="min-h-0 flex-1 overflow-auto pb-2">
          <Field label="Title" value={d.title} onChange={(title) => setD({ ...d, title })} />
          <Field
            label="Short overview"
            value={d.summary}
            onChange={(summary) => setD({ ...d, summary })}
            rows={4}
            placeholder="What it does, in one or two lines. This is what the list shows."
          />
          <Field
            label="Taken from"
            value={d.takenFrom}
            onChange={(takenFrom) => setD({ ...d, takenFrom })}
            placeholder="Which EA, and its licence if it has one."
          />
          <Field
            label="Tags (comma separated)"
            value={d.tags.join(", ")}
            onChange={(v) => setD({ ...d, tags: v.split(",").map((t) => t.trim()).filter(Boolean) })}
            mono
          />
          <div className="grid grid-cols-2">
            <Select
              label="Kind"
              value={d.kind}
              options={[
                { value: "code" as const, label: "Code" },
                { value: "spec" as const, label: "Spec only" },
              ]}
              onChange={(kind) => setD({ ...d, kind })}
            />
            <Select label="Language" value={d.lang} options={LANGS} onChange={(lang) => setD({ ...d, lang })} />
          </div>
          <Select
            label="Category — which part of a bot this is"
            value={d.category}
            options={CATEGORIES.map((c) => ({ value: c.id, label: `${c.label} — ${c.question}` }))}
            onChange={(category: FeatureCategory) => setD({ ...d, category })}
          />
          <div className="grid grid-cols-2">
            <Select
              label="Steal value"
              value={String(d.rating)}
              options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} of 5` }))}
              onChange={(v) => setD({ ...d, rating: Number(v) })}
            />
            <Select
              label="Work to adopt"
              value={String(d.complexity)}
              options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} of 5` }))}
              onChange={(v) => setD({ ...d, complexity: Number(v) })}
            />
          </div>
          <div className="grid grid-cols-2">
            <Select
              label="Safe to adopt?"
              value={d.risk}
              options={(["safe", "caution", "hazard"] as const).map((r) => ({ value: r, label: RISK_LABEL[r] }))}
              onChange={(risk: FeatureRisk) => setD({ ...d, risk })}
            />
            <Select
              label="Proven?"
              value={d.proven}
              options={(["live", "tested", "unproven"] as const).map((p) => ({ value: p, label: PROVEN_LABEL[p] }))}
              onChange={(proven: Proven) => setD({ ...d, proven })}
            />
          </div>
          <Field
            label="The written spec"
            value={d.spec}
            onChange={(spec) => setD({ ...d, spec })}
            rows={8}
            placeholder="The long version — what you would hand a build agent."
          />
          <div className="px-3 py-1.5">
            <span className="mb-1 block text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
              The code
            </span>
            <CodeEditor
              value={d.code}
              lang={d.lang}
              onChange={(code) => setD({ ...d, code })}
              placeholder="The smallest version that actually works on a live server — stop levels and error codes included."
            />
          </div>
        </div>
        <EditBar
          onSave={() => {
            onSave(d);
            setEdit(false);
          }}
          onCancel={() => setEdit(false)}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PaneHead
        kind={feature.kind === "code" ? "Feature · code" : "Feature · spec"}
        title={feature.title}
        drafted={drafted}
        own={own}
        onDraft={onDraft}
        onEdit={start}
        onDelete={onDelete}
      />
      <div className="min-h-0 flex-1 overflow-auto">
        <Row label="Overview">{feature.summary}</Row>
        <div className="border-b border-line-soft px-3 py-2">
          <div className="eaw-metrics">
            <Figure label="Steal value">
              <span className="flex items-center gap-1.5">
                <RankDots
                  value={feature.rating}
                  onChange={(rating) => rating !== undefined && onSave({ ...feature, rating })}
                  hue={categoryDef(feature.category).hue}
                  what={feature.title || "this feature"}
                  allowClear={false}
                />
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">{feature.rating}/5</span>
              </span>
            </Figure>
            <Figure label="Work to adopt">
              <span className="flex items-center gap-1.5">
                <Steps n={feature.complexity} />
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">{feature.complexity}/5</span>
              </span>
            </Figure>
            <Figure label="Safe to adopt">
              <Chip hue={RISK_HUE[feature.risk]} solid={feature.risk === "hazard"}>
                {RISK_LABEL[feature.risk]}
              </Chip>
            </Figure>
            <Figure label="Proven">
              <span className="font-mono text-[10.5px] uppercase tracking-wide text-ink-muted">
                {PROVEN_LABEL[feature.proven]}
              </span>
            </Figure>
            <Figure label="Category">
              <span className="flex items-center gap-1.5">
                <CatIcon icon={categoryDef(feature.category).icon} hue={categoryDef(feature.category).hue} size={16} />
                <span className="text-[11.5px]" style={{ color: hues(categoryDef(feature.category).hue).text }}>
                  {categoryDef(feature.category).label}
                </span>
              </span>
            </Figure>
            <Figure label="Form">
              <span className="font-mono text-[10.5px] uppercase tracking-wide text-ink-muted">
                {feature.kind === "code" ? "Code" : "Spec only"}
              </span>
            </Figure>
          </div>
        </div>
        <Row label="Tags">
          <Tags tags={feature.tags} />
        </Row>
        {feature.takenFrom && <Row label="Taken from">{feature.takenFrom}</Row>}
        {feature.spec.trim() && (
          <Row label="The spec">
            <Prose text={feature.spec} />
          </Row>
        )}
        {feature.code.trim() ? (
          <div className="px-3 py-2">
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
                The code
              </span>
              <span className="ml-auto">
                <CopyButton text={feature.code} label="Copy code" />
              </span>
            </div>
            <CodeBlock code={feature.code} lang={feature.lang} maxHeight={1_000_000} />
          </div>
        ) : (
          <div className="px-3 py-3 text-[12px] leading-relaxed text-ink-faint">
            No code on this one — it is a written spec. Hand it to a build agent rather than a compiler.
          </div>
        )}
      </div>
    </div>
  );
}

// --- bot --------------------------------------------------------------------

export function BotRecord({
  bot,
  features,
  drafted,
  own,
  onDraft,
  onSave,
  onDelete,
  onOpenFeature,
}: {
  bot: Bot;
  features: Feature[];
  drafted: boolean;
  own: boolean;
  onDraft: () => void;
  onSave: (b: Bot) => void;
  onDelete: () => void;
  onOpenFeature: (id: string) => void;
}) {
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState<"record" | "source">("record");
  const [d, setD] = useState<Bot>(bot);
  const fileInput = useRef<HTMLInputElement | null>(null);

  if (!edit && d.id !== bot.id) setD(bot);

  const family = familyFor(bot.strategy);
  const taken = bot.featureIds
    .map((id) => features.find((f) => f.id === id))
    .filter((x): x is Feature => Boolean(x));

  const saveSources = (sources: SourceFile[]) => onSave({ ...bot, sources });

  /** Read a dropped/chosen file into a new source entry. Text only. */
  const ingest = async (file: File) => {
    const text = await file.text();
    const lang: Lang = file.name.endsWith(".mq5")
      ? "mql5"
      : file.name.endsWith(".py")
        ? "python"
        : file.name.endsWith(".mq4")
          ? "mql4"
          : "text";
    saveSources([
      {
        id: uid("src"),
        name: file.name,
        lang,
        code: text,
        note: `Loaded ${new Date().toISOString().slice(0, 10)}`,
        updatedAt: Date.now(),
      },
      ...bot.sources,
    ]);
  };

  if (edit) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PaneHead kind="Bot · editing" title={d.name || "Untitled bot"} />
        <div className="min-h-0 flex-1 overflow-auto pb-2">
          <Field label="Name" value={d.name} onChange={(name) => setD({ ...d, name })} />
          <div className="grid grid-cols-2">
            <Select
              label="Platform"
              value={d.platform}
              options={(Object.keys(PLATFORM_LABEL) as (keyof typeof PLATFORM_LABEL)[]).map((k) => ({
                value: k,
                label: PLATFORM_LABEL[k],
              }))}
              onChange={(platform) => setD({ ...d, platform })}
            />
            <Select
              label="Status"
              value={d.status}
              options={(Object.keys(BOT_STATUS_LABEL) as (keyof typeof BOT_STATUS_LABEL)[]).map((k) => ({
                value: k,
                label: BOT_STATUS_LABEL[k],
              }))}
              onChange={(status) => setD({ ...d, status })}
            />
          </div>
          <Select
            label="Strategy family (how it fails)"
            value={d.strategy}
            options={STRATEGY_FAMILIES.map((f) => ({ value: f.id, label: f.label }))}
            onChange={(strategy) => setD({ ...d, strategy })}
          />
          <Field label="Where it came from" value={d.origin} onChange={(origin) => setD({ ...d, origin })} rows={2} />
          <Field label="What it does" value={d.how} onChange={(how) => setD({ ...d, how })} rows={4} />
          <Field
            label="How it fails"
            value={d.weakness}
            onChange={(weakness) => setD({ ...d, weakness })}
            rows={4}
            placeholder="Left empty, this bot has not been understood yet."
          />
          <Field label="Requires" value={d.requires} onChange={(requires) => setD({ ...d, requires })} rows={2} />
          <Field
            label="Measured"
            value={d.measured}
            onChange={(measured) => setD({ ...d, measured })}
            rows={3}
            placeholder="Verbatim, with the conditions attached. A profit factor with no model quality is not a fact."
          />
          <Field
            label="Compiled file (path or link)"
            value={d.binaryPath}
            onChange={(binaryPath) => setD({ ...d, binaryPath })}
            mono
          />
          <Field
            label="Tags (comma separated)"
            value={d.tags.join(", ")}
            onChange={(v) => setD({ ...d, tags: v.split(",").map((t) => t.trim()).filter(Boolean) })}
            mono
          />
          <Field label="Notes" value={d.notes} onChange={(notes) => setD({ ...d, notes })} rows={4} />
        </div>
        <EditBar
          onSave={() => {
            onSave(d);
            setEdit(false);
          }}
          onCancel={() => setEdit(false)}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PaneHead
        kind={`Bot · ${PLATFORM_LABEL[bot.platform]}`}
        title={bot.name}
        drafted={drafted}
        own={own}
        onDraft={onDraft}
        onEdit={() => {
          setD(bot);
          setEdit(true);
        }}
        onDelete={onDelete}
      />

      <div className="flex shrink-0 gap-1 border-b border-line bg-panel px-2 py-1">
        {(["record", "source"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-wide transition ${
              tab === t ? "bg-elevated text-ink" : "text-ink-faint hover:text-ink"
            }`}
          >
            {t === "record" ? "Record" : `Source (${bot.sources.length})`}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "record" ? (
          <>
            <div className="flex items-center gap-3 border-b border-line-soft px-3 py-2">
              <Star
                on={bot.favorite === true}
                onToggle={() => onSave({ ...bot, favorite: !bot.favorite })}
                what={bot.name || "this bot"}
                size={17}
              />
              <span className="text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
                My rank
              </span>
              <RankDots
                value={bot.rating}
                onChange={(rating) => onSave({ ...bot, rating })}
                what={bot.name || "this bot"}
              />
              <span className="font-mono text-[11px] tabular-nums text-ink-faint">
                {bot.rating === undefined ? "unrated" : `${bot.rating}/5`}
              </span>
            </div>

            <Row label="Status">
              <span className="flex flex-wrap items-center gap-1.5">
                <Chip hue={220}>{BOT_STATUS_LABEL[bot.status]}</Chip>
                <Chip hue={190}>{STRATEGY_LABEL[bot.strategy]}</Chip>
                <Chip hue={BAND_HUE[bandFrom(bot.sourceRisk, bot.measuredRisk)]} solid>
                  {BAND_LABEL[bandFrom(bot.sourceRisk, bot.measuredRisk)]} risk
                </Chip>
              </span>
            </Row>

            {/* The numbers first. This is what a person opens a bot record to
                see, and burying it under prose is why most tool UIs get read
                once and then abandoned for a spreadsheet. */}
            <div className="border-b border-line-soft px-3 py-2">
              <div className="mb-1.5 text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
                Measured
              </div>
              {bot.metrics ? (
                <>
                  <div className="eaw-metrics">
                    <Figure label="Max drawdown"><DrawdownCell pct={bot.metrics.maxDrawdownPct} /></Figure>
                    <Figure label="Profit factor"><PfCell pf={bot.metrics.profitFactor} /></Figure>
                    <Figure label="Win rate"><NumCell n={bot.metrics.winRatePct} digits={1} suffix="%" /></Figure>
                    <Figure label="Trades"><NumCell n={bot.metrics.trades} /></Figure>
                    <Figure label="Net profit"><NumCell n={bot.metrics.netProfit} digits={2} /></Figure>
                    <Figure label="Recovery factor"><NumCell n={bot.metrics.recoveryFactor} digits={2} /></Figure>
                    <Figure label="Worst losing run"><NumCell n={bot.metrics.maxConsecutiveLosses} /></Figure>
                    <Figure label="Days under water"><NumCell n={bot.metrics.maxDrawdownDays} /></Figure>
                    <Figure label="Peak naked">
                      {bot.metrics.maxNakedLots === undefined ? <Dash /> : (
                        <span className="font-mono text-[11px] tabular-nums text-amber-400">
                          {bot.metrics.maxNakedLots.toFixed(2)} lots
                          {bot.metrics.maxNakedMultiple !== undefined
                            ? ` · ${bot.metrics.maxNakedMultiple.toFixed(0)}×`
                            : ""}
                        </span>
                      )}
                    </Figure>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
                    {bot.metrics.symbol} {bot.metrics.period} · modelling: {bot.metrics.modelQuality ?? "unknown"}.
                    A profit factor from a 25%-quality run and one from real ticks are not the same kind
                    of fact.
                  </p>
                </>
              ) : (
                <p className="text-[12px] leading-relaxed text-ink-muted">
                  Nothing measured.
                  <span className="mt-0.5 block text-ink-faint">
                    Run it in the Strategy Tester and drop the saved .htm report into Intake — the real
                    numbers land here, including peak unhedged exposure, which no MetaTrader report prints.
                  </span>
                </p>
              )}
            </div>

            {bot.tells && bot.tells.length > 0 && (
              <div className="border-b border-line-soft px-3 py-2">
                <div className="mb-1.5 flex items-center gap-2">
                  <span className="text-[10.5px] font-medium uppercase tracking-wide text-ink-muted">
                    Risk tells, from the source
                  </span>
                  <Meter
                    value={(bot.sourceRisk ?? 0) / 100}
                    hue={BAND_HUE[bandFrom(bot.sourceRisk, undefined)]}
                    width={54}
                  />
                  <span className="font-mono text-[11px] tabular-nums text-ink-faint">
                    {bot.sourceRisk ?? 0}/100
                  </span>
                </div>
                <ul className="space-y-1.5">
                  {bot.tells.map((t) => (
                    <li key={t.label} className="rounded border border-line bg-canvas p-2">
                      <div className="flex items-center gap-2">
                        <Chip hue={t.weight >= 25 ? 2 : t.weight >= 12 ? 24 : 50} solid>+{t.weight}</Chip>
                        <span className="text-[12px] font-medium text-ink">{t.label}</span>
                      </div>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">{t.why}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Row label="What it does">
              <Prose text={bot.how} />
            </Row>
            <Row label="How it fails">
              {bot.weakness ? (
                <Prose text={bot.weakness} />
              ) : (
                <span className="text-amber-400">
                  Not stated. A bot with no known failure mode has not been understood yet — and the
                  family it is in fails like this: {family.dies}
                </span>
              )}
            </Row>
            <Row label="Requires">{bot.requires || "—"}</Row>
            <Row label="Measured">{bot.measured || <span className="text-ink-faint">Never tested here.</span>}</Row>
            <Row label="Compiled file">
              <span className="break-all font-mono text-[11px] text-ink-muted">{bot.binaryPath || "—"}</span>
            </Row>
            <Row label="Tags">
              <Tags tags={bot.tags} />
            </Row>
            {taken.length > 0 && (
              <Row label="Features taken out of it">
                <ul className="space-y-1">
                  {taken.map((f) => (
                    <li key={f.id}>
                      <button
                        onClick={() => onOpenFeature(f.id)}
                        className="text-left text-brand underline-offset-2 hover:underline"
                      >
                        {f.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </Row>
            )}
            {bot.notes && (
              <Row label="Notes">
                <Prose text={bot.notes} />
              </Row>
            )}
          </>
        ) : (
          <div className="p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <input
                ref={fileInput}
                type="file"
                accept=".mq4,.mq5,.mqh,.py,.txt,.md,.set"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void ingest(f);
                  e.target.value = "";
                }}
              />
              <button
                onClick={() => fileInput.current?.click()}
                className="rounded border border-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:border-ink-faint hover:text-ink"
              >
                Load a file
              </button>
              <button
                onClick={() =>
                  saveSources([
                    {
                      id: uid("src"),
                      name: `${bot.name.replace(/\s+/g, "")}.mq4`,
                      lang: "mql4",
                      code: "",
                      note: "",
                      updatedAt: Date.now(),
                    },
                    ...bot.sources,
                  ])
                }
                className="rounded border border-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:border-ink-faint hover:text-ink"
              >
                + Blank file
              </button>
              <span className="text-[11px] text-ink-faint">
                Text is kept and synced. The compiled .ex4 stays on disk.
              </span>
            </div>

            {bot.sources.length === 0 ? (
              <p className="rounded-md border border-dashed border-line px-3 py-10 text-center text-[12px] leading-relaxed text-ink-muted">
                No source here yet.
                <span className="mt-1 block text-ink-faint">
                  Load the .mq4 straight off disk and it is kept, searchable and on your phone.
                </span>
              </p>
            ) : (
              <div className="space-y-3">
                {bot.sources.map((s) => (
                  <SourceCard
                    key={s.id}
                    file={s}
                    onSave={(next) => saveSources(bot.sources.map((x) => (x.id === next.id ? next : x)))}
                    onDelete={() => saveSources(bot.sources.filter((x) => x.id !== s.id))}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SourceCard({
  file,
  onSave,
  onDelete,
}: {
  file: SourceFile;
  onSave: (f: SourceFile) => void;
  onDelete: () => void;
}) {
  const [edit, setEdit] = useState(file.code === "");
  const [d, setD] = useState<SourceFile>(file);

  return (
    <div className="rounded-md border border-line">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-2 py-1.5">
        {edit ? (
          <input
            value={d.name}
            onChange={(e) => setD({ ...d, name: e.target.value })}
            className="min-w-0 flex-1 rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink outline-none focus:border-brand"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink">{file.name}</span>
        )}
        <span className="font-mono text-[10px] tabular-nums text-ink-faint">
          {(file.code.length / 1024).toFixed(1)}KB
        </span>
        {edit ? (
          <>
            <button
              onClick={() => {
                onSave({ ...d, updatedAt: Date.now() });
                setEdit(false);
              }}
              className="rounded bg-brand px-2 py-0.5 text-[11px] font-medium text-white transition hover:bg-brand-2"
            >
              Save
            </button>
            <button
              onClick={() => {
                setD(file);
                setEdit(false);
              }}
              className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-faint transition hover:text-ink"
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <CopyButton text={file.code} />
            <button
              onClick={() => {
                setD(file);
                setEdit(true);
              }}
              className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-faint transition hover:border-ink-faint hover:text-ink"
            >
              Edit
            </button>
            <button
              onClick={onDelete}
              aria-label={`Delete ${file.name}`}
              className="rounded px-1 font-mono text-[12px] text-ink-faint transition hover:text-red-400"
            >
              ×
            </button>
          </>
        )}
      </div>

      {edit ? (
        <div className="space-y-2 p-2">
          <input
            value={d.note}
            onChange={(e) => setD({ ...d, note: e.target.value })}
            placeholder="What changed in this version, in one line."
            className="w-full rounded border border-line bg-canvas px-2 py-1 text-[12px] text-ink outline-none placeholder:text-ink-faint focus:border-brand"
          />
          <CodeEditor value={d.code} lang={d.lang} onChange={(code) => setD({ ...d, code })} rows={22} />
        </div>
      ) : (
        <>
          {file.note && <div className="border-b border-line-soft px-2 py-1 text-[11.5px] text-ink-muted">{file.note}</div>}
          <div className="p-2">
            <CodeBlock code={file.code} lang={file.lang} title={file.name} maxHeight={520} />
          </div>
        </>
      )}
    </div>
  );
}

// --- idea -------------------------------------------------------------------

export function IdeaRecord({
  idea,
  drafted,
  own,
  onDraft,
  onSave,
  onDelete,
}: {
  idea: Idea;
  drafted: boolean;
  own: boolean;
  onDraft: () => void;
  onSave: (i: Idea) => void;
  onDelete: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const [d, setD] = useState<Idea>(idea);

  if (!edit && d.id !== idea.id) setD(idea);

  if (edit) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PaneHead kind="Idea · editing" title={d.title || "Untitled idea"} />
        <div className="min-h-0 flex-1 overflow-auto pb-2">
          <Field label="Title" value={d.title} onChange={(title) => setD({ ...d, title })} />
          <Select
            label="Stage"
            value={d.stage}
            options={(Object.keys(IDEA_STAGE_LABEL) as (keyof typeof IDEA_STAGE_LABEL)[]).map((k) => ({
              value: k,
              label: IDEA_STAGE_LABEL[k],
            }))}
            onChange={(stage) => setD({ ...d, stage })}
          />
          <Field label="The idea" value={d.body} onChange={(body) => setD({ ...d, body })} rows={14} />
          <Field
            label="Tags (comma separated)"
            value={d.tags.join(", ")}
            onChange={(v) => setD({ ...d, tags: v.split(",").map((t) => t.trim()).filter(Boolean) })}
            mono
          />
        </div>
        <EditBar
          onSave={() => {
            onSave(d);
            setEdit(false);
          }}
          onCancel={() => setEdit(false)}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PaneHead
        kind={`Idea · ${IDEA_STAGE_LABEL[idea.stage]}`}
        title={idea.title}
        drafted={drafted}
        own={own}
        onDraft={onDraft}
        onEdit={() => {
          setD(idea);
          setEdit(true);
        }}
        onDelete={onDelete}
      />
      <div className="min-h-0 flex-1 overflow-auto">
        <Row label="Stage">{IDEA_STAGE_LABEL[idea.stage]}</Row>
        <Row label="The idea">
          <Prose text={idea.body} />
        </Row>
        <Row label="Tags">
          <Tags tags={idea.tags} />
        </Row>
      </div>
    </div>
  );
}

// --- strategy family (reference, not owner data) ----------------------------

export function StrategyRecord({
  family,
  bots,
  onOpenBot,
}: {
  family: StrategyFamily;
  bots: Bot[];
  onOpenBot: (id: string) => void;
}) {
  const mine = bots.filter((b) => b.strategy === family.id);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PaneHead kind="Strategy family" title={family.label} />
      <div className="min-h-0 flex-1 overflow-auto">
        <Row label="The shape of it">{family.shape}</Row>
        <Row label="How it earns">
          <Prose text={family.earns} />
        </Row>
        <Row label="How it dies">
          <span className="text-red-400">
            <Prose text={family.dies} />
          </span>
        </Row>
        <Row label="The tell">
          <Prose text={family.tell} />
        </Row>
        <Row label="What to steal from it">
          <span className="text-green-400">
            <Prose text={family.steal} />
          </span>
        </Row>
        <Row label={`Yours in this family (${mine.length})`}>
          {mine.length === 0 ? (
            <span className="text-ink-faint">None filed here.</span>
          ) : (
            <ul className="space-y-1">
              {mine.map((b) => (
                <li key={b.id}>
                  <button
                    onClick={() => onOpenBot(b.id)}
                    className="text-left text-brand underline-offset-2 hover:underline"
                  >
                    {b.name}
                  </button>
                  <span className="ml-2 font-mono text-[10.5px] text-ink-faint">
                    {BOT_STATUS_LABEL[b.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Row>
      </div>
    </div>
  );
}

export function EmptyPane({ hint }: { hint: string }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <p className="max-w-[26ch] text-center text-[12px] leading-relaxed text-ink-faint">{hint}</p>
    </div>
  );
}
