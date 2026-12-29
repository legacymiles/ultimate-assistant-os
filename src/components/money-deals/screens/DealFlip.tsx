"use client";

// ---------------------------------------------------------------------------
// The one-item flip sheet (approved mockup: design/pages/screens/deal-flip.html).
// Opens on a saved deal (board.deals by focusId) or on a draft from the flip
// finder / the analyzer. Bid, resale, buyer's premium, sales tax, transport,
// repairs, days and the sell channel all feed math.ts itemFlip: the cost rail,
// profit, ROI, profit per day, grade and the max bid for a target return.
// Nothing is assumed: the premium, tax and transport start at 0 for the owner
// to fill from the lot's own terms; a resale is an AI estimate (labelled, with
// its range and sold-listing links) or a price the owner typed.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { DEAL_STAGES, dealKey, updateDeal, type Deal } from "@/lib/money-deals/board";
import { dealCategoryById } from "@/lib/money-deals/categories";
import { TARGETS, flipOf, flipVerdict, parseAmount, roiText, type FlipNumbers } from "@/lib/money-deals/flipSheet";
import { SELL_CHANNELS, usd } from "@/lib/money-deals/math";
import { soldChecks } from "@/lib/money-deals/resale";
import { whenText } from "@/lib/money-deals/spreadLots";
import { useScout, type Draft } from "../scout";
import { DealFlipBlueprint } from "./DealFlipBlueprint";
import { DealFlipDial } from "./DealFlipDial";
import { Digits } from "./DealFlipDigits";
import { DealFlipRail } from "./DealFlipRail";
import { DealsScanMenu } from "./DealsScanMenu";
import { useResales } from "./DealsScanResale";
import "./DealFlip.css";

type Item = (Deal & { origin?: string; extra?: Draft["extra"] }) | Draft;
type FieldId = "ask" | "resale" | "premiumPct" | "taxPct" | "transport" | "repairs" | "days";

const FIELDS: { id: FieldId; label: string; unit: "$" | "%" | "d"; step: number }[] = [
  { id: "ask", label: "Bid / price", unit: "$", step: 250 },
  { id: "resale", label: "Sells around", unit: "$", step: 500 },
  { id: "premiumPct", label: "Buyer’s premium", unit: "%", step: 1 },
  { id: "taxPct", label: "Sales tax", unit: "%", step: 0.5 },
  { id: "transport", label: "Transport", unit: "$", step: 50 },
  { id: "repairs", label: "Repairs", unit: "$", step: 100 },
  { id: "days", label: "Days tied up", unit: "d", step: 5 },
];

const fmt = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "" : Number(n.toFixed(2)).toLocaleString("en-US"));

export function DealFlip() {
  const s = useScout();
  const saved = s.focusId ? s.board.deals.find((d) => d.id === s.focusId) ?? null : null;
  const item: Item | null = saved ?? (s.focusId ? null : s.draft);

  if (!item) return <DealFlipEmpty missing={!!s.focusId} />;
  if (item.kind === "property") {
    return (
      <div className="dfl">
        <section className="dfl-empty glass brk">
          <p className="k">Flip sheet</p>
          <h1>{item.title} is a property.</h1>
          <p>Property deals open in their dossier, with the rent and offer math for houses.</p>
          <div className="dfl-empty-acts">
            <button type="button" className="btn primary" onClick={() => (saved ? s.go("dossier", saved.id) : s.openDraft(item as Draft))}>
              Open the deal dossier
            </button>
            <button type="button" className="btn" onClick={() => s.go("deals")}>
              Back to the lot feed
            </button>
          </div>
        </section>
      </div>
    );
  }
  return <DealFlipSheet key={saved?.id ?? dealKey(item)} item={item} saved={saved} />;
}

function DealFlipEmpty({ missing }: { missing: boolean }) {
  const s = useScout();
  const things = s.board.deals.filter((d) => d.kind === "thing").slice(0, 6);
  return (
    <div className="dfl">
      <section className="dfl-empty glass brk" aria-label="No lot open">
        <p className="k">Flip sheet</p>
        <h1>{missing ? "That deal is no longer on your board." : "No lot is open."}</h1>
        <p>Pick a lot in the Deals feed, or paste a listing in Analyze — its flip sheet opens here with the bid, the resale and every cost between them.</p>
        <div className="dfl-empty-acts">
          <button type="button" className="btn primary" onClick={() => s.go("deals")}>
            Find a lot to flip
          </button>
          <button type="button" className="btn" onClick={() => s.go("analyzer")}>
            Paste a listing
          </button>
        </div>
        {things.length > 0 && (
          <div className="dfl-recent">
            <p className="k">Or open one from your pipeline</p>
            <ul>
              {things.map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => s.go("flip", d.id)}>
                    <span>{d.title}</span>
                    <span className="num">
                      {usd(d.price)}
                      {d.value ? ` → ${usd(d.value)}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

function DealFlipSheet({ item, saved }: { item: Item; saved: Deal | null }) {
  const s = useScout();
  const res = useResales("deal-flip");
  const read = res.readOf(item.title);
  const extra = ("extra" in item ? item.extra : undefined) ?? {};
  const priceUnknown = !saved && extra.priceUnknown === 1;

  const start = (): Record<FieldId, string> => ({
    ask: priceUnknown ? "" : fmt(item.price),
    resale: fmt(item.value ?? read?.typed ?? read?.resale?.typical ?? null),
    premiumPct: "0",
    taxPct: "0",
    transport: "0",
    repairs: "0",
    days: "30",
  });
  const [vals, setVals] = useState<Record<FieldId, string>>(start);
  const [from, setFrom] = useState<"item" | "ai" | "typed">(item.value ? "item" : read?.typed ? "typed" : read?.resale ? "ai" : "typed");
  const [channelId, setChannelId] = useState(SELL_CHANNELS[0].id);
  const [ti, setTi] = useState(1);
  const channel = SELL_CHANNELS.find((c) => c.id === channelId) ?? SELL_CHANNELS[0];
  const target = TARGETS[ti];

  const n: FlipNumbers = useMemo(() => {
    const v = (id: FieldId, dflt = 0) => Math.max(0, parseAmount(vals[id]) ?? dflt);
    return { ask: v("ask"), resale: v("resale"), premiumPct: v("premiumPct"), taxPct: v("taxPct"), transport: v("transport"), repairs: v("repairs"), days: Math.max(1, v("days", 30)) };
  }, [vals]);
  const bad = (id: FieldId) => vals[id].trim() !== "" && parseAmount(vals[id]) == null;
  const known = n.resale > 0;
  const m = flipOf(n, channel, target);

  const set = (id: FieldId, v: string) => {
    setVals((x) => ({ ...x, [id]: v }));
    if (id === "resale") setFrom("typed");
  };
  const bump = (id: FieldId, d: number) => {
    const cur = parseAmount(vals[id]) ?? 0;
    set(id, fmt(Math.max(id === "days" ? 1 : 0, cur + d)));
  };

  const cat = dealCategoryById(item.category)?.label ?? item.category;
  const origin = "origin" in item ? item.origin : undefined;
  const valueSource = !known ? null : from === "ai" ? "AI estimate" : from === "item" ? item.valueSource ?? "From the listing" : "Sold price you typed";
  const estimate = read?.resale;
  const checks = read?.checks?.length ? read.checks : soldChecks(item.title);
  const pending = res.isPending(item.title);
  const estErr = res.errorOf(item.title);

  const askEstimate = async () => {
    const got = await res.estimate(item.title, [item.sourceName, cat, extra.where, extra.agency].filter(Boolean).join(" · "));
    if (got?.resale && !known) {
      setVals((x) => ({ ...x, resale: fmt(got.resale!.typical) }));
      setFrom("ai");
    }
  };
  const applyEstimate = () => {
    if (!estimate) return;
    setVals((x) => ({ ...x, resale: fmt(estimate.typical) }));
    setFrom("ai");
  };

  const reset = () => {
    setVals(start());
    setFrom(item.value ? "item" : read?.resale ? "ai" : "typed");
    s.say(`Back to the lot: ${priceUnknown ? "price not stated" : `bid ${usd(item.price)}`}${item.value ? `, sells around ${usd(item.value)}` : ""}.`);
  };

  const save = () => {
    if (bad("ask") || bad("resale")) {
      s.say("Fix the numbers marked in red first.", { tone: "warn" });
      return;
    }
    if (saved) {
      const undo = s.change((b) => updateDeal(b, saved.id, { price: n.ask, value: known ? n.resale : null, valueSource }));
      s.say(`Saved the numbers on ${saved.title}.`, { action: { label: "Undo", run: undo } });
      return;
    }
    s.saveDeal({ ...(item as Draft), price: n.ask, value: known ? n.resale : null, valueSource });
  };

  const stage = saved ? DEAL_STAGES.find((x) => x.id === saved.stage)?.label : null;
  const facts: [string, string][] = [
    ["Lot", typeof extra.ref === "string" ? extra.ref : item.sourceName ?? "—"],
    ["Where", (typeof extra.where === "string" && extra.where) || item.zip || "—"],
    ...(typeof extra.ends === "string"
      ? [[extra.endsLabel === "posted" ? "Posted" : "Ends", `${whenText({ ends: extra.ends, endsLabel: extra.endsLabel === "posted" ? "posted" : "ends" })}${typeof extra.bidders === "number" ? ` · ${extra.bidders} bidder${extra.bidders === 1 ? "" : "s"}` : ""}`] as [string, string]]
      : []),
    ...(origin ? [["From", origin] as [string, string]] : []),
    ...(stage ? [["Pipeline", stage] as [string, string]] : []),
  ];

  return (
    <div className="dfl">
      <div className="dfl-main">
        {/* HERO */}
        <section className="dfl-hero glass brk" aria-label="The lot">
          <div className="dfl-id">
            <span className="kind">
              {cat}
              {item.sourceName ? ` · ${item.sourceName}` : ""}
            </span>
            <h1>{item.title}</h1>
            <dl>
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <button type="button" className="dfl-back" onClick={() => s.go(saved ? "pipeline" : "deals")}>
              ← {saved ? "Back to the pipeline" : "Back to the lot feed"}
            </button>
          </div>
          <DealFlipBlueprint title={item.title} image={item.image} ask={priceUnknown && !vals.ask ? null : n.ask} resale={known ? n.resale : null} />
        </section>

        {/* 01 THE COST RAIL */}
        <section className="dfl-rail glass brk" aria-label="Where the money goes" data-standout="cost-rail">
          <div className="phead">
            <h2>
              <i>01</i>
              {known ? `Where the ${usd(n.resale)} goes` : "What it costs you"}
            </h2>
            <span className="mono">
              {channel.label}
              {channel.pct ? ` · ${channel.pct}% fee` : " · no fee"}
            </span>
          </div>
          <DealFlipRail n={n} channel={channel} />
        </section>

        {/* BENCH */}
        <div className="dfl-bench">
          <section className="dfl-inputs glass brk" aria-label="The numbers">
            <div className="phead">
              <h2>
                <i>02</i>The numbers
              </h2>
              <button type="button" className="btn dfl-small" onClick={reset}>
                Reset to the lot
              </button>
            </div>
            <div className="dfl-ins">
              {FIELDS.map((f) => (
                <div key={f.id} className="dfl-num">
                  <label htmlFor={`dfl-${f.id}`}>{f.label}</label>
                  <div className="f" data-bad={bad(f.id) || undefined}>
                    {f.unit === "$" && <span>$</span>}
                    <input
                      id={`dfl-${f.id}`}
                      inputMode="decimal"
                      value={vals[f.id]}
                      placeholder={f.id === "resale" ? "sold price" : f.id === "ask" && priceUnknown ? "your bid" : "0"}
                      onChange={(e) => set(f.id, e.target.value)}
                      aria-invalid={bad(f.id) || undefined}
                      aria-describedby={bad(f.id) ? `dfl-${f.id}-err` : undefined}
                    />
                    {f.unit !== "$" && <span className="u">{f.unit}</span>}
                    <button type="button" aria-label={`Less ${f.label}`} onClick={() => bump(f.id, -f.step)}>
                      −
                    </button>
                    <button type="button" aria-label={`More ${f.label}`} onClick={() => bump(f.id, f.step)}>
                      +
                    </button>
                  </div>
                  {bad(f.id) && (
                    <p className="dfl-err" id={`dfl-${f.id}-err`}>
                      Type a number, like 1500.
                    </p>
                  )}
                </div>
              ))}
            </div>
            <div className="dfl-resale" aria-live="polite">
              <div className="dfl-resale-h">
                <span className="mono">Resale in use</span>
                <span className="mono dfl-amber">{known ? valueSource : "none yet"}</span>
              </div>
              {estimate ? (
                <p>
                  <span className="mono dfl-amber">AI estimate</span> <b className="num">{usd(estimate.low)} – {usd(estimate.high)}</b>, typical {usd(estimate.typical)}. {estimate.why}
                  {from !== "ai" && (
                    <>
                      {" "}
                      <button type="button" className="dfl-link" onClick={applyEstimate}>
                        Use {usd(estimate.typical)}
                      </button>
                    </>
                  )}
                </p>
              ) : read?.why ? (
                <p>{read.why}</p>
              ) : (
                <p>Type what the same thing really sold for, or ask for an AI estimate — then check it against sold listings before you bid.</p>
              )}
              {estErr && (
                <p className="dfl-err" role="alert">
                  {estErr}
                </p>
              )}
              <div className="dfl-resale-acts">
                {!estimate && (
                  <button type="button" className="btn" onClick={() => void askEstimate()} disabled={pending} aria-busy={pending || undefined}>
                    {pending ? "Estimating…" : estErr ? "Try the estimate again" : "Estimate resale"}
                  </button>
                )}
                {checks.map((c) => (
                  <a key={c.url} className="dfl-check" href={c.url} target="_blank" rel="noopener noreferrer">
                    {c.name} ↗
                  </a>
                ))}
              </div>
            </div>
          </section>

          <section className="dfl-chan glass brk" aria-label="Sell channel">
            <div className="phead">
              <h2>
                <i>03</i>How you sell it
              </h2>
              <span className="mono">published fees</span>
            </div>
            <ul className="dfl-chans" role="radiogroup" aria-label="Sell channel" data-component="toggle-group">
              {SELL_CHANNELS.map((c) => {
                const p = flipOf(n, c, target);
                const on = c.id === channel.id;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on ? 0 : -1}
                      onClick={() => setChannelId(c.id)}
                      onKeyDown={(e) => {
                        const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
                        if (!d) return;
                        e.preventDefault();
                        const i = (SELL_CHANNELS.findIndex((x) => x.id === channel.id) + d + SELL_CHANNELS.length) % SELL_CHANNELS.length;
                        setChannelId(SELL_CHANNELS[i].id);
                        const list = e.currentTarget.closest("ul");
                        window.requestAnimationFrame(() => list?.querySelectorAll<HTMLButtonElement>("[role=radio]")[i]?.focus());
                      }}
                    >
                      <span className="rad" aria-hidden="true" />
                      <span className="nm">{c.label}</span>
                      <span className="fee">{c.pct ? `${c.pct}%${c.flat ? ` + $${c.flat.toFixed(2)}` : ""}` : "NO FEE"}</span>
                      <span className="pf num">{known ? usd(p.profit) : "—"}</span>
                      <span className="nt">{c.note}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        {/* 04 SHEET */}
        <aside className="dfl-sheet glass brk" aria-label="Flip result">
          <div className="phead">
            <h2>
              <i>04</i>Flip sheet
            </h2>
            <span className={`mono${m.grade === "A" && known ? " dfl-cyan" : ""}`}>{known ? `Grade ${m.grade}` : "Needs a resale"}</span>
          </div>
          <div className="dfl-sh">
            <div className="dfl-hero-n" aria-live="polite">
              <span className="mono">Profit · {channel.label.toLowerCase()}</span>
              {known ? <Digits value={usd(m.profit)} animateFirst /> : <b className="dfl-wait">—</b>}
              <p>
                You put in <b className="num">{usd(m.cost)}</b>
                {known && m.fees ? (
                  <>
                    , pay <b className="num">{usd(m.fees)}</b> in fees,
                  </>
                ) : null}
                {known ? (
                  <>
                    {" "}
                    and get back <b className="num">{usd(n.resale)}</b>.
                  </>
                ) : (
                  ". Add what it sells for to see the profit."
                )}
              </p>
            </div>
            <div className="dfl-trio">
              <div>
                <span className="mono">ROI</span>
                <b className="num">{known ? roiText(m.roiPct) : "—"}</b>
              </div>
              <div>
                <span className="mono">Per day</span>
                <b className="num">{known ? usd(m.profitPerDay) : "—"}</b>
              </div>
              <div className={known && m.grade === "A" ? "gA" : undefined}>
                <span className="mono">Grade</span>
                <b>{known ? m.grade : "·"}</b>
              </div>
            </div>
            <div className="dfl-maxbid">
              <DealFlipDial index={ti} onChange={setTi} />
              <div>
                <p>
                  <span className="mono">Max bid</span>
                  {known ? <Digits value={usd(m.maxBid)} /> : <b>—</b>}
                  The most to bid and still make {target}% after the premium, tax, transport, repairs and fees.
                </p>
                <div className="dfl-steps">
                  <button type="button" aria-label="Lower target return" onClick={() => setTi((i) => Math.max(0, i - 1))}>
                    −
                  </button>
                  <button type="button" aria-label="Higher target return" onClick={() => setTi((i) => Math.min(TARGETS.length - 1, i + 1))}>
                    +
                  </button>
                </div>
              </div>
            </div>
            <p className="dfl-verdict">
              <span className="mono">Verdict</span>
              {flipVerdict(n, channel, target)}
            </p>
            <div className="dfl-acts">
              <button type="button" className="btn primary" onClick={save}>
                {saved ? "Save these numbers" : "Add to my pipeline"}
              </button>
              <div className="two">
                {item.url ? (
                  <a className="btn" href={item.url} target="_blank" rel="noopener noreferrer">
                    Open the listing{item.sourceName ? ` on ${item.sourceName}` : ""}
                  </a>
                ) : (
                  <button type="button" className="btn" onClick={() => s.go("analyzer")}>
                    Paste the listing
                  </button>
                )}
                <DealsScanMenu up align="right" className="dfl-comps" label="Check sold comps" items={checks.map((c) => ({ kind: "link" as const, id: c.url, label: c.name, hint: "sold prices, not asking", href: c.url }))} />
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
