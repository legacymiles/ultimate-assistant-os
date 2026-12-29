"use client";

// ---------------------------------------------------------------------------
// Deal dossier (approved mockup: deal-dossier.html) — one locked target, read
// in full. The subject plate (Tranchi facts), the value altimeter, the offer
// calculator (70% rule, BRRRR, rental), the risk check in plain words, and the
// steps for this kind of deal with the sources to look in.
//
// Shows the saved deal the scout is focused on, or the not-yet-saved draft
// (a read listing). Editing a saved deal's price, value or rent saves it.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { DEAL_STAGES, updateDeal, type Deal } from "@/lib/money-deals/board";
import { categoryById } from "@/lib/money-deals/categories";
import {
  riskLines,
  rentalOf,
  startInputs,
  type CalcInputs,
} from "@/lib/money-deals/dossier";
import {
  rentFor,
  type FairRent,
  type FloodRead,
  type ZipPlace,
} from "@/lib/money-deals/feeds";
import { belowMarketPct, usd } from "@/lib/money-deals/math";
import { geocodeQuery, groupSources } from "@/lib/money-deals/scan";
import { reportCaught } from "@/lib/site-errors/client";
import { feed, useScout, type Draft } from "../scout";
import { DealDossierAltimeter } from "./DealDossierAltimeter";
import { DealDossierCalc } from "./DealDossierCalc";
import { DealDossierPlan } from "./DealDossierPlan";
import { PropertyScanCount } from "./PropertyScanCount";
import "./DealDossier.css";

type Subject =
  | (Deal & { saved: true })
  | (Draft & { saved: false; id?: undefined; stage?: undefined });

type RentState =
  | { status: "idle" | "loading" }
  | { status: "ready"; fr: FairRent }
  | { status: "unready"; why: string }
  | { status: "nocounty" }
  | { status: "error"; error: string };

type FloodState =
  | { status: "idle" | "loading" | "noplace" }
  | { status: "ready"; flood: FloodRead }
  | { status: "error"; error: string };

/** The calculator's numbers per saved deal, so saving a draft or leaving and coming back keeps them. */
const calcMemory = new Map<string, CalcInputs>();

const HUD_LINK =
  "https://www.huduser.gov/portal/datasets/fmr/smallarea/index.html";
const FEMA_LINK = "https://msc.fema.gov/portal/home";
const KEY_LINK = "/apps/jarvis#connections/deal-rents";

export function DealDossier() {
  const s = useScout();
  const saved = s.focusId
    ? s.board.deals.find((d) => d.id === s.focusId)
    : undefined;
  const subject: Subject | null = saved
    ? { ...saved, saved: true }
    : s.draft && !s.focusId
      ? { ...s.draft, saved: false }
      : null;

  if (!subject) {
    return (
      <div className="dos-emptywrap">
        <section className="dos-empty glass brk" aria-label="No deal open">
          <span className="mono">
            {s.focusId
              ? "That deal is not on your board any more"
              : "No deal open"}
          </span>
          <h1>Lock onto a deal first.</h1>
          <p>
            Scan a zip and open a target, or paste any listing link into the
            analyzer — the dossier runs the offer math on it.
          </p>
          <div className="dos-acts">
            <button
              type="button"
              className="btn primary"
              onClick={() => s.go("property")}
            >
              Scan a zip
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => s.go("analyzer")}
            >
              Analyze a listing
            </button>
            {s.board.deals.length > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => s.go("pipeline")}
              >
                Open my pipeline
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }
  // A new subject starts the calculator over.
  return (
    <DossierBody
      key={subject.saved ? subject.id : `draft:${subject.url ?? subject.title}`}
      subject={subject}
    />
  );
}

function DossierBody({ subject }: { subject: Subject }) {
  const s = useScout();
  const cat = categoryById(subject.category);
  const [v, setV] = useState<CalcInputs>(
    () =>
      (subject.saved ? calcMemory.get(subject.id) : undefined) ??
      startInputs(subject),
  );
  // Repairs, rate and the rest are not fields on a deal: keep them while the app is open.
  useEffect(() => {
    if (subject.saved) calcMemory.set(subject.id, v);
  }, [subject.saved, subject.id, v]);
  const [arvMine, setArvMine] = useState(false);
  const [rentMine, setRentMine] = useState(false);
  const [rent, setRent] = useState<RentState>({ status: "idle" });
  const [flood, setFlood] = useState<FloodState>({ status: "idle" });
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(
    typeof subject.lat === "number" && typeof subject.lng === "number"
      ? { lat: subject.lat, lng: subject.lng }
      : null,
  );
  const [dzPlace, setDzPlace] = useState<ZipPlace | null>(null);
  const [done, setDone] = useState<boolean[]>([]);
  const [showSources, setShowSources] = useState(false);
  const [retry, setRetry] = useState(0);

  const dzip = subject.zip ?? s.place?.zip ?? null;
  const area = s.place && s.place.zip === dzip ? s.place : dzPlace;

  // A saved deal placed on the map after it opened (saveDeal geocodes in the background).
  useEffect(() => {
    if (
      !point &&
      typeof subject.lat === "number" &&
      typeof subject.lng === "number"
    )
      setPoint({ lat: subject.lat, lng: subject.lng });
  }, [subject.lat, subject.lng, point]);

  // The deal's own zip, when it is not the one the scan is on (for its county and HUD rent).
  useEffect(() => {
    if (!dzip || (s.place && s.place.zip === dzip)) return;
    let live = true;
    feed<{ place: ZipPlace }>({ kind: "place", zip: dzip })
      .then((r) => live && setDzPlace(r.place))
      .catch((err) => {
        reportCaught(err, "deal-scout/dossier/place");
        if (live)
          setRent({
            status: "error",
            error:
              err instanceof Error
                ? err.message
                : "The zip lookup did not answer.",
          });
      });
    return () => {
      live = false;
    };
  }, [dzip, s.place, retry]);

  // HUD fair market rent for the zip.
  useEffect(() => {
    if (!dzip || !area) return;
    if (!area.countyFips) {
      setRent({ status: "nocounty" });
      return;
    }
    let live = true;
    setRent({ status: "loading" });
    feed<{ ready?: boolean; why?: string; rent?: FairRent }>({
      kind: "rent",
      zip: dzip,
      countyFips: area.countyFips,
    })
      .then((r) => {
        if (!live) return;
        if (r.rent) setRent({ status: "ready", fr: r.rent });
        else
          setRent({
            status: "unready",
            why: r.why ?? "HUD rents need a free HUD key.",
          });
      })
      .catch((err) => {
        reportCaught(err, "deal-scout/dossier/rent");
        if (live)
          setRent({
            status: "error",
            error:
              err instanceof Error
                ? err.message
                : "HUD's rent service did not answer.",
          });
      });
    return () => {
      live = false;
    };
  }, [dzip, area, retry]);

  const hudRent =
    rent.status === "ready" ? rentFor(rent.fr, subject.beds ?? 2) : null;
  // With no rent from the listing, HUD's figure fills it in (the owner can still type their own).
  useEffect(() => {
    if (hudRent && !subject.rent && !rentMine && v.rent === 0)
      setV((x) => ({ ...x, rent: hudRent }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hudRent]);

  // A draft with an address but no map point: place it, for the flood check.
  useEffect(() => {
    if (point || !subject.address) {
      if (!point) setFlood({ status: "noplace" });
      return;
    }
    let live = true;
    feed<{ lat?: number; lng?: number; found?: boolean }>({
      kind: "geocode",
      q: geocodeQuery(subject.address, subject.zip),
    })
      .then((g) => {
        if (!live) return;
        if (typeof g.lat === "number" && typeof g.lng === "number") {
          const at = { lat: g.lat, lng: g.lng };
          setPoint(at);
          // A saved deal keeps its point, so it locks onto the scan table.
          if (subject.saved) s.change((b) => updateDeal(b, subject.id, at));
        } else setFlood({ status: "noplace" });
      })
      .catch((err) => {
        reportCaught(err, "deal-scout/dossier/geocode");
        if (live)
          setFlood({
            status: "error",
            error:
              err instanceof Error
                ? err.message
                : "The map lookup did not answer.",
          });
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject.address, subject.zip, retry]);

  // FEMA flood zone at the point.
  useEffect(() => {
    if (!point) return;
    let live = true;
    setFlood({ status: "loading" });
    feed<{ flood: FloodRead }>({
      kind: "flood",
      lat: String(point.lat),
      lng: String(point.lng),
    })
      .then((r) => live && setFlood({ status: "ready", flood: r.flood }))
      .catch((err) => {
        reportCaught(err, "deal-scout/dossier/flood");
        if (live)
          setFlood({
            status: "error",
            error:
              err instanceof Error
                ? err.message
                : "FEMA's flood map did not answer.",
          });
      });
    return () => {
      live = false;
    };
  }, [point, retry]);

  // --- editing -----------------------------------------------------------------------
  const setInput = (k: keyof CalcInputs, n: number) => {
    setV((x) => ({ ...x, [k]: n }));
    if (k === "arv") setArvMine(true);
    if (k === "rent") setRentMine(true);
    if (subject.saved && (k === "price" || k === "arv" || k === "rent")) {
      const patch: Partial<Deal> =
        k === "price"
          ? { price: n }
          : k === "arv"
            ? { value: n || null, valueSource: n ? "your estimate" : null }
            : { rent: n || null };
      s.change((b) => updateDeal(b, subject.id, patch));
    }
  };

  // --- what the screen says ------------------------------------------------------------
  const value = v.arv > 0 ? v.arv : null;
  const valueSource = arvMine
    ? "your estimate"
    : (subject.valueSource ?? (value ? "from the listing" : null));
  const pct = value ? belowMarketPct(v.price, value) : 0;
  const rentSource = rentMine
    ? "your number"
    : subject.rent
      ? subject.saved
        ? "saved on the deal"
        : "from the listing"
      : hudRent && v.rent === hudRent && rent.status === "ready"
        ? `HUD fair market rent · ${rent.fr.level === "zip" ? "this zip" : "the area"}${rent.fr.year ? ` · ${rent.fr.year}` : ""}${subject.beds ? "" : " · 2-bed figure"}`
        : v.rent
          ? "your number"
          : "type the rent";
  const rn = rentalOf(v);
  const flags = subject.saved ? [] : (subject.flags ?? []);
  const risks = riskLines(
    subject.category,
    flags,
    flood.status === "ready" ? flood.flood : null,
  );
  const steps = cat?.steps ?? [];
  const doneN = steps.filter((_, i) => done[i]).length;

  const sources = useMemo(() => {
    const groups = groupSources(
      s.sources.filter((x) => x.category === subject.category),
      area
        ? {
            zip: area.zip,
            city: area.city,
            state: area.state,
            stateName: area.stateName,
            county: area.county,
          }
        : { zip: dzip ?? undefined },
    );
    return groups[0]?.links ?? [];
  }, [s.sources, subject.category, area, dzip]);

  const home = [
    subject.beds != null ? `${subject.beds} bd` : null,
    subject.baths != null ? `${subject.baths} ba` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const where = [
    area ? `${area.city}, ${area.state}` : null,
    dzip,
    area?.county ? `${area.county} County` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const stageLabel = subject.saved
    ? DEAL_STAGES.find((x) => x.id === subject.stage)?.label
    : null;

  const add = () => {
    if (subject.saved) {
      s.go("pipeline");
      return;
    }
    const id = s.saveDeal({
      ...subject,
      price: v.price,
      value,
      valueSource,
      rent: v.rent || null,
      lat: point?.lat ?? null,
      lng: point?.lng ?? null,
    });
    // The dossier now shows the saved deal, so further edits are kept.
    calcMemory.set(id, v);
    s.go("dossier", id);
  };

  return (
    <div className="dos-cq">
      <div className="dos">
        {/* SUBJECT PLATE */}
        <section className="dos-subj glass brk" aria-label="The property">
          <div className="phead">
            <h2>
              <i>01</i>Target
            </h2>
            <button
              type="button"
              className="dos-back"
              onClick={() => s.go("property")}
            >
              ← Back to the scan
            </button>
          </div>
          <div className="dos-body">
            <div className="dos-kindrow">
              <span className="dos-lockb">
                {cat?.badge ??
                  subject.category.replace(/-/g, " ").toUpperCase()}
              </span>
              <span className="mono dos-origin">
                {subject.saved
                  ? `Saved · ${stageLabel ?? subject.stage}`
                  : (subject.origin ?? "Not saved yet")}
              </span>
            </div>
            <h1>
              {subject.address ?? subject.title}
              <small>
                {[where, subject.sourceName].filter(Boolean).join(" · ") ||
                  "Place not known yet"}
              </small>
            </h1>
            <div className="dos-below">
              <b>
                {pct ? <PropertyScanCount to={pct} ms={900} /> : "—"}
                <sup>%</sup>
              </b>
              <p>
                BELOW MARKET
                <span>
                  {value && v.price
                    ? `asking ${usd(v.price)} against an estimated ${usd(value)}`
                    : value
                      ? `no asking price yet · estimated ${usd(value)}`
                      : "add the after-repair value in the offer math to see how far below"}
                </span>
              </p>
            </div>
            <div className="dos-facts">
              <div>
                <span className="mono">Price</span>
                <b className="num">{v.price ? usd(v.price) : "—"}</b>
                <em>
                  {v.price
                    ? cat
                      ? `${cat.label.toLowerCase()} asking`
                      : "asking"
                    : "not in the listing — type it"}
                </em>
              </div>
              <div>
                <span className="mono">Est. value</span>
                <b className="num">{value ? usd(value) : "—"}</b>
                <em>{valueSource ?? "not known — type the ARV"}</em>
              </div>
              <div>
                <span className="mono">Home</span>
                <b>{home || "—"}</b>
                <em>
                  {subject.sqft
                    ? `${subject.sqft.toLocaleString("en-US")} sqft`
                    : "size not in the listing"}
                </em>
              </div>
              <div>
                <span className="mono">Est. rent</span>
                <b className="num">{v.rent ? `${usd(v.rent)}/mo` : "—"}</b>
                <em>{rentSource}</em>
              </div>
              <div className="wide">
                <span className="mono">Cash flow · your numbers</span>
                <b className={`num${rn.cashFlowMonth >= 0 ? " cy" : " neg"}`}>
                  {v.rent
                    ? `${rn.cashFlowMonth >= 0 ? "+" : "−"}${usd(Math.abs(rn.cashFlowMonth))}/mo`
                    : "—"}
                </b>
                <em>
                  {v.rent
                    ? `rental calculator, ${usd(v.price + v.repairs)} all-in, ${v.down}% down at ${v.rate}%`
                    : "needs a rent — type it or add the free HUD key"}
                </em>
              </div>
            </div>
            <DealDossierRent
              rent={rent}
              hudRent={hudRent}
              applyHud={() => hudRent && setInput("rent", hudRent)}
              current={v.rent}
              retry={() =>
                rent.status === "nocounty" && area === s.place && dzip
                  ? void s.setZip(dzip)
                  : setRetry((n) => n + 1)
              }
            />
            <DealDossierPlan
              beds={subject.beds}
              baths={subject.baths}
              sqft={subject.sqft}
            />
          </div>
        </section>

        <DealDossierAltimeter v={v} />

        <DealDossierCalc
          v={v}
          onSet={setInput}
          labels={{
            price: subject.sourceName ?? "asking",
            arv: valueSource ?? "from 3+ sold comps",
            rent: rentSource,
          }}
        >
          <div className="dos-riskbox">
            <div className="dos-rk">
              <span className="mono">Risk check — in plain words</span>
              {risks.length ? (
                <ul>
                  {risks.map((r) => (
                    <li key={r.text} data-from={r.from}>
                      {r.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="dos-note">
                  No known risks for this kind of deal — still get a title
                  search before you pay.
                </p>
              )}
              <p className="dos-note dos-flood">
                {flood.status === "loading" ? (
                  "Reading FEMA's flood map…"
                ) : flood.status === "noplace" ? (
                  "Flood check needs the address on the map — it runs once the deal has one."
                ) : flood.status === "error" ? (
                  <>
                    {flood.error}{" "}
                    <button
                      type="button"
                      className="dos-link"
                      onClick={() => setRetry((n) => n + 1)}
                    >
                      Try again
                    </button>
                  </>
                ) : null}
              </p>
            </div>
            {cat && (
              <div className="dos-meters">
                {(
                  [
                    ["Risk", cat.risk],
                    ["Capital", cat.capital],
                    ["Skill", cat.skill],
                  ] as const
                ).map(([l, n]) => (
                  <div className="dos-meter" key={l}>
                    <span className="mono">{l}</span>
                    <span className="dos-pips" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <i key={i} className={i <= n ? "on" : undefined} />
                      ))}
                    </span>
                    <span>{n} of 5</span>
                  </div>
                ))}
                <div className="dos-meter">
                  <span className="mono">Money in</span>
                  <span>
                    {cat.monthsToMoney[0]}–{cat.monthsToMoney[1]} months
                  </span>
                  <span />
                </div>
                <div className="dos-meter">
                  <span className="mono">Bank loan</span>
                  <span>
                    {cat.financeable ? "Usually possible" : "Usually not"}
                  </span>
                  <span />
                </div>
              </div>
            )}
          </div>
          <div className="dos-acts">
            <button type="button" className="btn primary" onClick={add}>
              {subject.saved
                ? `In my pipeline · ${stageLabel ?? subject.stage} →`
                : "Add to my pipeline"}
            </button>
            {subject.url && (
              <a
                className="btn"
                href={subject.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open the listing ↗
              </a>
            )}
            <button
              type="button"
              className="btn"
              aria-expanded={showSources}
              aria-controls="dos-srcs"
              onClick={() => setShowSources((x) => !x)}
              data-component="drawer"
            >
              {cat ? `${cat.badge.toLowerCase()} sources` : "Sources"} for{" "}
              {dzip ?? "this zip"} {showSources ? "▴" : "▾"}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => s.go("property")}
            >
              Back to scan
            </button>
          </div>
          {showSources && (
            <div className="dos-srcs" id="dos-srcs">
              {sources.length ? (
                <ul>
                  {sources.map((l) => (
                    <li key={l.source.id}>
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span>{l.source.name}</span>
                        <span>
                          {l.searched
                            ? `opens on ${dzip ?? "the zip"} ↗`
                            : "front page ↗"}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="dos-note">
                  No live source is filed under this kind of deal.{" "}
                  <button
                    type="button"
                    className="dos-link"
                    onClick={() => s.go("sources")}
                  >
                    Add one in Sources
                  </button>
                </p>
              )}
            </div>
          )}
        </DealDossierCalc>

        {/* STRIP: steps + where the numbers come from */}
        <section className="dos-strip glass brk" aria-label="Before you bid">
          <div className="dos-track">
            <div className="hd">
              <h2 className="mono">
                <span>04</span>&nbsp;&nbsp;Before you bid — tap a step when it
                is done
              </h2>
              <span className="mono">
                {doneN} of {steps.length} done
              </span>
            </div>
            {steps.length ? (
              <ol>
                {steps.map((t, i) => (
                  <li key={i} data-done={!!done[i]}>
                    <button
                      type="button"
                      aria-pressed={!!done[i]}
                      onClick={() => {
                        const next = steps.map((_, j) =>
                          j === i ? !done[j] : !!done[j],
                        );
                        setDone(next);
                        if (next.every(Boolean))
                          s.say(
                            `All ${steps.length} steps done — ready to bid.`,
                          );
                      }}
                    >
                      <span className="n">{i + 1}</span>
                      <span className="t">{t}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="dos-note">
                No playbook for this kind of deal.{" "}
                <button
                  type="button"
                  className="dos-link"
                  onClick={() => s.go("strategies")}
                >
                  See every strategy
                </button>
              </p>
            )}
          </div>
          <div className="dos-links">
            <span className="mono">Where these numbers come from</span>
            {subject.url && (
              <a href={subject.url} target="_blank" rel="noopener noreferrer">
                <span>{subject.sourceName ?? "The listing"}</span>
                <span>listing ↗</span>
              </a>
            )}
            {rent.status === "ready" ? (
              <a href={HUD_LINK} target="_blank" rel="noopener noreferrer">
                <span>
                  HUD Small Area FMR {rent.fr.area ? `· ${rent.fr.area}` : ""}
                </span>
                <span>rent ↗</span>
              </a>
            ) : (
              <a href={KEY_LINK}>
                <span>Add the free HUD key for rents</span>
                <span>set up →</span>
              </a>
            )}
            {flood.status === "ready" && (
              <a href={FEMA_LINK} target="_blank" rel="noopener noreferrer">
                <span>FEMA flood map · zone {flood.flood.zone ?? "none"}</span>
                <span>flood ↗</span>
              </a>
            )}
            <button
              type="button"
              className="dos-linkrow"
              onClick={() => s.go("strategies")}
            >
              <span>{cat ? `${cat.label} playbook` : "Every strategy"}</span>
              <span>open →</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function DealDossierRent({
  rent,
  hudRent,
  current,
  applyHud,
  retry,
}: {
  rent: RentState;
  hudRent: number | null;
  current: number;
  applyHud: () => void;
  retry: () => void;
}) {
  if (rent.status === "ready" && hudRent && current !== hudRent) {
    return (
      <p className="dos-rentnote">
        HUD fair market rent here is <b className="num">{usd(hudRent)}/mo</b>.{" "}
        <button type="button" className="dos-link" onClick={applyHud}>
          Use HUD rent
        </button>
      </p>
    );
  }
  if (rent.status === "unready") {
    return (
      <p className="dos-rentnote">
        Type the rent in the offer math — or{" "}
        <a href={KEY_LINK}>add the free HUD key</a> and fair market rents fill
        in by themselves.
      </p>
    );
  }
  if (rent.status === "nocounty") {
    return (
      <p className="dos-rentnote">
        The county for this zip is not known, so HUD rent cannot be read — type
        the rent.{" "}
        <button type="button" className="dos-link" onClick={retry}>
          Try again
        </button>
      </p>
    );
  }
  if (rent.status === "error") {
    return (
      <p className="dos-rentnote" role="alert">
        {rent.error}{" "}
        <button type="button" className="dos-link" onClick={retry}>
          Try again
        </button>
      </p>
    );
  }
  return null;
}
