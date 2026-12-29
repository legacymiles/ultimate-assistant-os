"use client";

// ---------------------------------------------------------------------------
// Analyze — paste a listing (approved mockup: design/pages/screens/analyzer.html).
// Any link or listing text goes to the analyze route; the reader (AI, or the
// pattern reader when the AI is off) returns only what the words state. The
// reading glass brackets each fact where it is written and numbers it to match
// its slot; then the right math runs — the 70% rule, rent cash flow and the
// below-market percent for a house, the flip numbers for a thing.
// ---------------------------------------------------------------------------

import { useMemo, useRef, useState } from "react";
import type { Listing } from "@/lib/money-deals/analyze";
import { categoryById, dealCategoryById } from "@/lib/money-deals/categories";
import { parseAmount, roiText } from "@/lib/money-deals/flipSheet";
import { splitPaste } from "@/lib/money-deals/flipText";
import { belowMarketPct, itemFlip, maxOffer70, rental, usd } from "@/lib/money-deals/math";
import { soldChecks } from "@/lib/money-deals/resale";
import { hostOf, openUrl } from "@/lib/money-deals/sources";
import { resaleOf } from "@/lib/money-deals/spreadLots";
import { reportCaught } from "@/lib/site-errors/client";
import { post, useScout, type Draft } from "../scout";
import { AnalyzerReader } from "./AnalyzerReader";
import { Digits } from "./DealFlipDigits";
import { DealsScanMenu } from "./DealsScanMenu";
import { useResales } from "./DealsScanResale";
import "./Analyzer.css";

type Phase = "empty" | "reading" | "result" | "error";
export interface ReadResult {
  listing: Listing;
  page?: { title: string | null; words: number };
  note?: string;
  url: string | null;
  text: string;
}

const COPY_FROM = /^(zillow \(for sale\)|redfin|realtor\.com|craigslist for sale \(all\)|facebook marketplace search|offerup|govdeals)$/i;

export function badgeOf(l: Listing): string {
  return categoryById(l.category)?.badge ?? dealCategoryById(l.category)?.label.toUpperCase() ?? l.category.toUpperCase();
}

export function Analyzer() {
  const s = useScout();
  const res = useResales("analyzer");
  const [paste, setPaste] = useState("");
  const [phase, setPhase] = useState<Phase>("empty");
  const [result, setResult] = useState<ReadResult | null>(null);
  const [pendingInput, setPendingInput] = useState<{ url: string | null; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inputErr, setInputErr] = useState<string | null>(null);
  const [repairs, setRepairs] = useState("");
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const read = async (raw = paste) => {
    const input = splitPaste(raw);
    if (!input.url && input.text.length < 12) {
      setInputErr(input.text ? "That is too short to read — paste the whole listing, or its link." : "Paste a link or the listing’s own words first.");
      box.current?.focus();
      return;
    }
    setInputErr(null);
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setPendingInput(input);
    setPhase("reading");
    setError(null);
    try {
      const out = await post<{ listing: Listing; page?: { title: string | null; words: number }; note?: string }>(
        "analyze",
        { url: input.url ?? undefined, text: input.text || undefined },
        ctl.signal,
      );
      if (ctl.signal.aborted) return;
      setResult({ ...out, url: input.url, text: input.text });
      setRepairs("");
      setPhase("result");
    } catch (err) {
      if (ctl.signal.aborted) return;
      reportCaught(err, "deal-scout/analyzer/read");
      setError(err instanceof Error && err.message ? err.message : "The reader did not answer. Try again in a minute.");
      setPhase("error");
    }
  };

  const stop = () => {
    abort.current?.abort();
    setPhase(result ? "result" : "empty");
    s.say("Stopped reading — nothing was saved.");
  };

  const clear = () => {
    abort.current?.abort();
    setPaste("");
    setResult(null);
    setPhase("empty");
    setError(null);
    setInputErr(null);
    box.current?.focus();
  };

  const copyFrom = useMemo(() => {
    const terms = { zip: s.place?.zip ?? s.zip ?? undefined, city: s.place?.city, state: s.place?.state, stateName: s.place?.stateName, county: s.place?.county, q: "" };
    return s.sources
      .filter((x) => COPY_FROM.test(x.name) && !x.paused)
      .map((x) => ({ kind: "link" as const, id: x.id, label: x.name, hint: x.app === "property" ? "houses — copy a listing’s text or link" : "things — copy a listing’s text or link", href: openUrl(x, terms).href }));
  }, [s.sources, s.place, s.zip]);

  const l = result?.listing ?? null;
  const thingRead = l && l.kind === "thing" ? res.readOf(l.title) : undefined;

  const draftOf = (L: Listing, r: ReadResult): Draft => {
    const resale = L.kind === "thing" ? resaleOf(thingRead) ?? L.value : L.value;
    const fromRead = L.kind === "thing" && resaleOf(thingRead) != null;
    return {
      kind: L.kind,
      title: L.title,
      category: L.category,
      url: r.url,
      address: L.address,
      zip: L.zip,
      price: L.price ?? 0,
      value: resale,
      valueSource: fromRead ? (thingRead?.typed ? "Sold price you typed" : "AI estimate") : L.valueSource ?? (L.value ? "Stated in the listing" : null),
      rent: L.rent,
      beds: L.beds,
      baths: L.baths,
      sqft: L.sqft,
      sourceName: r.url ? hostOf(r.url) : "Pasted listing",
      image: null,
      origin: L.reader === "ai" ? "Read by AI from the listing" : "Read by the pattern reader from the listing",
      flags: L.flags,
      extra: {
        year: L.year,
        priceUnknown: L.price == null ? 1 : null,
        resaleLow: thingRead?.resale?.low ?? null,
        resaleHigh: thingRead?.resale?.high ?? null,
        resaleWhy: thingRead?.resale?.why ?? null,
      },
    };
  };

  const status =
    phase === "reading"
      ? pendingInput?.url
        ? `Opening ${hostOf(pendingInput.url)} and reading it…`
        : `Reading ${pendingInput?.text.length.toLocaleString("en-US") ?? 0} characters…`
      : phase === "result" && l
        ? `Read by the ${l.reader === "ai" ? "AI reader" : "pattern reader"}${result?.page ? ` · ${result.page.words.toLocaleString("en-US")} words from the page` : ""} · ${l.flags.length ? `${l.flags.length} to check` : "nothing flagged"}.`
        : "Reads only what the words plainly say — a number the listing does not give stays empty, never estimated.";

  return (
    <div className="dan">
      <div className="dan-main">
        {/* 01 — the reading slit */}
        <section className="dan-slit glass brk" aria-label="Paste a listing">
          <div className="phead">
            <h2>
              <i>01</i>Paste a listing
            </h2>
            <span className={`mono dan-state${phase === "reading" ? " live" : ""}`} aria-live="polite">
              {phase === "empty" ? "Waiting" : phase === "reading" ? "Reading" : phase === "error" ? "Did not read" : "Read"}
            </span>
          </div>
          <div className="dan-intake">
            <label className="mono" htmlFor="dan-paste">
              A link, or the listing’s own words — Zillow, Redfin, Craigslist, Marketplace, an auction page
            </label>
            <textarea
              id="dan-paste"
              ref={box}
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              placeholder="Paste a link or the whole listing here…"
              aria-invalid={inputErr ? true : undefined}
              aria-describedby={inputErr ? "dan-paste-err" : undefined}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void read();
                }
              }}
            />
            {inputErr && (
              <p id="dan-paste-err" className="dan-err">
                {inputErr}
              </p>
            )}
            <div className="dan-row">
              {phase === "reading" ? (
                <button type="button" className="btn" onClick={stop}>
                  Stop reading
                </button>
              ) : (
                <button type="button" className="btn primary" onClick={() => void read()}>
                  Read this listing
                </button>
              )}
              {copyFrom.length > 0 && <DealsScanMenu align="right" label="Copy from a site" items={copyFrom} />}
              <button type="button" className="btn" onClick={clear}>
                Clear
              </button>
            </div>
          </div>

          <AnalyzerReader phase={phase} result={result} pending={pendingInput} error={error} onRetry={() => void read()} onPasteText={() => box.current?.focus()} />

          <div className="dan-status">
            <span>{status}</span>
            {result?.note && phase === "result" && <span className="dan-amber">{result.note}</span>}
          </div>
        </section>

        {/* 02 — what it says */}
        <aside className="dan-out glass brk" aria-label="What the listing says" aria-live="polite">
          <div className="phead">
            <h2>
              <i>02</i>What it says
            </h2>
            <span className="mono">{l ? (l.kind === "property" ? "A house" : "A thing to flip") : phase === "reading" ? "Reading…" : "Waiting"}</span>
          </div>
          <AnalyzerSlots l={phase === "result" ? l : null} />

          <div className="phead dan-sep">
            <h2>
              <i>03</i>Check before you buy
            </h2>
            {l && phase === "result" && l.flags.length > 0 && (
              <span className="mono dan-amber">
                {l.flags.length} flag{l.flags.length > 1 ? "s" : ""}
              </span>
            )}
          </div>
          <ul className="dan-flags">
            {l && phase === "result" ? (
              l.flags.length ? (
                l.flags.map((f, i) => (
                  <li key={`${i}-${f}`}>
                    <span className="mono dan-amber">F{i + 1}</span>
                    {f}
                  </li>
                ))
              ) : (
                <li className="none">No warning words found — still inspect it before you buy.</li>
              )
            ) : (
              <li className="none">{phase === "reading" ? "Reading…" : "Flags show here — nothing read yet."}</li>
            )}
          </ul>

          {l && result && phase === "result" ? (
            l.kind === "property" ? (
              <AnalyzerPropertyVerdict l={l} repairs={repairs} setRepairs={setRepairs} onSave={() => s.saveDeal(draftOf(l, result))} onOpen={() => s.openDraft(draftOf(l, result))} url={result.url} />
            ) : (
              <AnalyzerThingVerdict l={l} res={res} onSave={() => s.saveDeal(draftOf(l, result))} onOpen={() => s.openDraft(draftOf(l, result))} url={result.url} />
            )
          ) : (
            <p className="dan-waiting">Nothing is filled until the listing says it. A number the page does not give stays empty — it is never estimated.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

function AnalyzerSlots({ l }: { l: Listing | null }) {
  const below = l?.price && l.value ? belowMarketPct(l.price, l.value) : 0;
  const size = l ? [l.beds ? `${l.beds} bd` : "", l.baths ? `${l.baths} ba` : "", l.sqft ? `${l.sqft.toLocaleString("en-US")} sqft` : ""].filter(Boolean).join(" · ") : "";
  const slots: { k: string; v: string | null; small?: string | null; big?: boolean }[] = [
    { k: "Sale type", v: l ? badgeOf(l) : null },
    { k: "Price", v: l?.price ? usd(l.price) : null, big: true },
    { k: "Stated value", v: l?.value ? usd(l.value) : null, small: l?.value ? `${l.valueSource ?? "as stated"}${below ? ` · ${below}% below` : ""}` : null },
    { k: "Year", v: l?.year ? String(l.year) : null },
    { k: "Rent", v: l?.rent ? `${usd(l.rent)}/mo` : null },
    { k: "Size", v: size || null },
    { k: "Address", v: l?.address ?? (l?.zip ? `zip ${l.zip}` : null), small: l?.address && l.zip ? `zip ${l.zip}` : null },
  ];
  return (
    <ol className="dan-slots">
      {slots.map((x, i) => (
        <li key={x.k} className={`dan-slot${x.v ? " got" : ""}${x.big ? " big" : ""}`}>
          <span className="n">0{i + 1}</span>
          <span className="k">{x.k}</span>
          <span className="v">
            {x.v ? x.big ? <Digits value={x.v} animateFirst /> : x.v : l ? "not stated" : "—"}
            {x.small && <small>{x.small}</small>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function AnalyzerPropertyVerdict({
  l,
  repairs,
  setRepairs,
  onSave,
  onOpen,
  url,
}: {
  l: Listing;
  repairs: string;
  setRepairs: (v: string) => void;
  onSave: () => void;
  onOpen: () => void;
  url: string | null;
}) {
  const rep = Math.max(0, parseAmount(repairs) ?? 0);
  const repBad = repairs.trim() !== "" && parseAmount(repairs) == null;
  const below = l.price && l.value ? belowMarketPct(l.price, l.value) : 0;
  const mo = l.value ? maxOffer70(l.value, rep) : null;
  const r = l.price && l.rent ? rental({ price: l.price, rent: l.rent }) : null;
  const good = (mo != null && l.price != null && l.price <= mo) || r?.verdict === "strong";
  const head = !l.price ? "No price stated" : good ? "Worth a closer look" : !l.value && !l.rent ? "Needs a value or a rent" : "Thin — check the numbers";
  return (
    <>
      <div className="dan-verdict">
        <div className="vh">
          <span className="mono">Verdict</span>
          <b className={good ? "good" : "warn"}>{head}</b>
        </div>
        <p>
          {below ? `${below}% under its stated value. ` : ""}
          {r ? `At 25% down, rent ${r.cashFlowMonth >= 0 ? "covers every cost with" : "falls short by"} ${usd(Math.abs(r.cashFlowMonth))}/mo${r.cashFlowMonth >= 0 ? " left" : ""}. ` : ""}
          {!l.value ? "No value is stated, so the 70% rule waits for one — open the deal sheet to add comps. " : ""}
          {l.flags.length ? `Check the ${l.flags.length} flag${l.flags.length > 1 ? "s" : ""} first.` : ""}
        </p>
        <div className="dan-calc">
          <div>
            <span className="mono">70% max offer</span>
            <b className="num">{mo != null ? usd(mo) : "—"}</b>
          </div>
          <div>
            <span className="mono">Cash flow</span>
            <b className="num">{r ? `${usd(r.cashFlowMonth)}/mo` : "—"}</b>
          </div>
          <div>
            <span className="mono">Cash-on-cash</span>
            <b className="num">{r ? `${r.cashOnCashPct}%` : "—"}</b>
          </div>
        </div>
        {l.value != null && (
          <div className="dan-rep">
            <label htmlFor="dan-rep">Repairs for the 70% rule</label>
            <span aria-hidden="true">$</span>
            <input id="dan-rep" inputMode="numeric" value={repairs} placeholder="0" onChange={(e) => setRepairs(e.target.value)} aria-invalid={repBad || undefined} />
            <span>
              headroom <b className="num">{mo != null && l.price ? usd(mo - l.price) : "—"}</b>
            </span>
            {repBad && <span className="dan-err">Type a number, like 15000.</span>}
          </div>
        )}
      </div>
      <div className="dan-acts">
        <button type="button" className="btn primary" onClick={onSave}>
          Add to my pipeline
        </button>
        <div className="two">
          <button type="button" className="btn" onClick={onOpen}>
            Open in the deal sheet
          </button>
          {url ? (
            <a className="btn" href={url} target="_blank" rel="noopener noreferrer">
              Open the listing
            </a>
          ) : (
            <a className="btn" href={`https://www.google.com/search?q=${encodeURIComponent(`${l.address ?? l.title} ${l.zip ?? ""} property records`)}`} target="_blank" rel="noopener noreferrer">
              Look up the records
            </a>
          )}
        </div>
      </div>
    </>
  );
}

function AnalyzerThingVerdict({ l, res, onSave, onOpen, url }: { l: Listing; res: ReturnType<typeof useResales>; onSave: () => void; onOpen: () => void; url: string | null }) {
  const read = res.readOf(l.title);
  const estimated = resaleOf(read);
  const resale = estimated ?? l.value;
  const m = resale && l.price != null ? itemFlip({ ask: l.price, resale }) : null;
  const scam = l.flags.some((f) => /scam|wire|gift card|zelle/i.test(f));
  const pending = res.isPending(l.title);
  const err = res.errorOf(l.title);
  const checks = read?.checks?.length ? read.checks : soldChecks(l.title);
  const head = scam ? "Do not pay this way" : m ? `Grade ${m.grade} — ${m.profit > 0 ? `${usd(m.profit)} on paper` : "loses money"}` : "Find the resale first";
  return (
    <>
      <div className="dan-verdict">
        <div className="vh">
          <span className="mono">Verdict</span>
          <b className={scam || !m || m.profit <= 0 ? "warn" : "good"}>{head}</b>
        </div>
        <p>
          {scam ? "This seller asks for a payment that cannot be taken back. Meet in person, see it work, pay on pickup. " : ""}
          {l.price ? `Asking ${usd(l.price)}. ` : "No price is stated. "}
          {read?.resale
            ? `AI estimate ${usd(read.resale.low)} – ${usd(read.resale.high)}, typical ${usd(read.resale.typical)}: ${read.resale.why} `
            : read?.typed
              ? `Using the sold price you found, ${usd(read.typed)}. `
              : l.value
                ? `The listing states a value of ${usd(l.value)} — a stated value, not a sold price. `
                : read?.why
                  ? `${read.why} `
                  : `No sold price is stated, so the flip math waits for one — check what the same ${l.year ? `${l.year} ` : ""}thing really sold for. `}
          {m ? `Local cash sale, before premium, tax and transport.` : ""}
        </p>
        {err && (
          <p className="dan-err" role="alert">
            {err}
          </p>
        )}
        <div className="dan-calc">
          <div>
            <span className="mono">Asking</span>
            <b className="num">{l.price ? usd(l.price) : "—"}</b>
          </div>
          <div>
            <span className="mono">Sells for</span>
            <b className="num">{resale ? usd(resale) : "needs comps"}</b>
          </div>
          <div>
            <span className="mono">{m ? `ROI · grade` : "Grade"}</span>
            <b className="num">{m ? `${roiText(m.roiPct)} · ${m.grade}` : "—"}</b>
          </div>
        </div>
        <div className="dan-rep">
          {!read?.resale && (
            <button type="button" className="btn" onClick={() => void res.estimate(l.title, [l.year, l.category, l.flags.join(" ")].filter(Boolean).join(" · "))} disabled={pending} aria-busy={pending || undefined}>
              {pending ? "Estimating…" : err ? "Try the estimate again" : "Estimate resale"}
            </button>
          )}
          {checks.map((c) => (
            <a key={c.url} className="dan-check" href={c.url} target="_blank" rel="noopener noreferrer">
              {c.name} ↗
            </a>
          ))}
        </div>
      </div>
      <div className="dan-acts">
        <button type="button" className="btn primary" onClick={onOpen}>
          Open in the flip sheet
        </button>
        <div className="two">
          <button type="button" className="btn" onClick={onSave}>
            {scam ? "Watch it anyway" : "Add to my pipeline"}
          </button>
          {url ? (
            <a className="btn" href={url} target="_blank" rel="noopener noreferrer">
              Open the listing
            </a>
          ) : (
            <DealsScanMenu up align="right" className="dan-comps" label="Check sold comps" items={checks.map((c) => ({ kind: "link" as const, id: c.url, label: c.name, hint: "sold prices, not asking", href: c.url }))} />
          )}
        </div>
      </div>
    </>
  );
}
