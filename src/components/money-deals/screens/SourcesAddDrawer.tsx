"use client";

// "Add a source": the owner's own site, checked by checkSource (its plain-word
// problems shown next to the field they are about), with a search link whose
// placeholders are explained and filled live from the current place, plus a
// test link that opens exactly what Deal Scout will open.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  kindLabel,
  kindsFor,
  templateParts,
} from "@/lib/money-deals/sourcelist";
import {
  checkSource,
  fillSearchUrl,
  newSourceId,
  type SearchTerms,
  type Source,
  type SourceApp,
} from "@/lib/money-deals/sources";

const PLACEHOLDERS: { key: keyof SearchTerms; what: string }[] = [
  { key: "zip", what: "the zip" },
  { key: "q", what: "the word you look for" },
  { key: "city", what: "the city" },
  { key: "state", what: "two-letter state" },
  { key: "stateName", what: "the state's full name" },
  { key: "county", what: "the county" },
];

const SCOPES: { id: Source["scope"]; label: string }[] = [
  { id: "national", label: "Whole country" },
  { id: "state", label: "One state" },
  { id: "county", label: "One county" },
  { id: "city", label: "One city" },
  { id: "zip", label: "Near a zip" },
];

type Field = "name" | "url" | "searchUrl";

function fieldOf(problem: string): Field {
  if (/search link/i.test(problem)) return "searchUrl";
  if (/address/i.test(problem)) return "url";
  return "name";
}

/** The filled-in link, its values resolving digit by digit (off under reduced motion). */
function useResolveStep(key: string): number {
  const [step, setStep] = useState(8);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStep(8);
      return;
    }
    setStep(0);
    let n = 0;
    const iv = window.setInterval(() => {
      n++;
      setStep(n);
      if (n >= 8) window.clearInterval(iv);
    }, 45);
    return () => window.clearInterval(iv);
  }, [key]);
  return step;
}

export function SourcesAddDrawer({
  existing,
  terms,
  placeLabel,
  startApp,
  startKind,
  onSave,
  onClose,
}: {
  existing: Source[];
  terms: SearchTerms;
  placeLabel: string;
  startApp: SourceApp;
  startKind: string | null;
  onSave: (s: Source) => void;
  onClose: () => void;
}) {
  const [app, setApp] = useState<SourceApp>(startApp);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState(() =>
    startKind && kindsFor(startApp).includes(startKind)
      ? startKind
      : startApp === "property"
        ? "auction"
        : "gov-surplus",
  );
  const [scope, setScope] = useState<Source["scope"]>("county");
  const [searchUrl, setSearchUrl] = useState("");
  const [needsAccount, setNeedsAccount] = useState(false);
  const [why, setWhy] = useState("");
  const [tried, setTried] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const tplRef = useRef<HTMLInputElement>(null);
  const back = useRef<Element | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    back.current = document.activeElement;
    const t = window.setTimeout(() => nameRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      if (back.current instanceof HTMLElement) back.current.focus();
    };
  }, []);

  const kinds = useMemo(() => kindsFor(app), [app]);
  const draft: Partial<Source> = {
    app,
    name: name.trim(),
    url: url.trim(),
    searchUrl: searchUrl.trim() || null,
  };
  const problems = checkSource(draft, existing);
  const byField = (f: Field) =>
    tried ? problems.filter((p) => fieldOf(p) === f) : [];
  const tpl = searchUrl.trim();
  const parts = useMemo(
    () => (tpl ? templateParts(tpl, terms) : []),
    [tpl, terms],
  );
  const hasPh = parts.some((p) => "key" in p);
  const missing = parts
    .filter(
      (p): p is { key: keyof SearchTerms; value: null } =>
        "key" in p && p.value == null,
    )
    .map((p) => p.key);
  const filled = tpl && hasPh ? fillSearchUrl(tpl, terms) : null;
  const step = useResolveStep(tpl);

  const insert = (ph: string) => {
    const el = tplRef.current;
    const at = el?.selectionStart ?? searchUrl.length;
    const end = el?.selectionEnd ?? at;
    const next = searchUrl.slice(0, at) + ph + searchUrl.slice(end);
    setSearchUrl(next);
    window.requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + ph.length, at + ph.length);
    });
  };

  const save = () => {
    setTried(true);
    if (problems.length) {
      const first = fieldOf(problems[0]);
      document.getElementById(`sr-add-${first}`)?.focus();
      return;
    }
    const today = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    onSave({
      id: newSourceId(name),
      app,
      name: name.trim(),
      url: url.trim(),
      category: kind,
      scope,
      reach: `${SCOPES.find((x) => x.id === scope)?.label.toLowerCase() ?? scope} · added by you`,
      searchUrl: tpl || null,
      needsAccount,
      api: null,
      why: why.trim() || `Added by you on ${today}.`,
      origin: "owner",
    });
  };

  const scramble = (v: string) =>
    step >= 8
      ? v
      : v
          .split("")
          .map((ch, i) =>
            i / v.length < step / 8
              ? ch
              : String.fromCharCode(48 + Math.floor(Math.random() * 10)),
          )
          .join("");

  const errs = (f: Field) =>
    byField(f).map((p) => (
      <p className="sr-ferr" key={p}>
        {p}
      </p>
    ));

  return (
    <>
      <div className="sr-scrim" onClick={onClose} aria-hidden="true" />
      <aside
        className="sr-drawer glass brk"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sr-add-title"
        data-component="drawer"
      >
        <div className="phead">
          <h2 id="sr-add-title">
            <i>+</i>Add a source
          </h2>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <form
          className="sr-body"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
              e.preventDefault();
              save();
            }
          }}
        >
          <div>
            <span className="mono lbl" id="sr-add-app">
              For which app
            </span>
            <div
              className="sr-tg"
              role="group"
              aria-labelledby="sr-add-app"
              data-component="toggle-group"
            >
              {(["property", "deals"] as SourceApp[]).map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={app === a}
                  onClick={() => {
                    setApp(a);
                    if (!kindsFor(a).includes(kind))
                      setKind(a === "property" ? "auction" : "gov-surplus");
                  }}
                >
                  {a === "property" ? "Property" : "Deals"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mono" htmlFor="sr-add-name">
              Name
            </label>
            <div className="sr-inp" data-bad={byField("name").length > 0}>
              <input
                id="sr-add-name"
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Cleveland city surplus auctions"
                autoComplete="off"
                aria-invalid={byField("name").length > 0}
              />
            </div>
            {errs("name")}
          </div>
          <div>
            <label className="mono" htmlFor="sr-add-url">
              Address (the home page)
            </label>
            <div className="sr-inp" data-bad={byField("url").length > 0}>
              <input
                id="sr-add-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://"
                inputMode="url"
                autoComplete="off"
                aria-invalid={byField("url").length > 0}
              />
            </div>
            {errs("url")}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)",
              gap: 10,
            }}
          >
            <div>
              <label className="mono" htmlFor="sr-add-kind">
                Kind
              </label>
              <div className="sr-inp">
                <select
                  id="sr-add-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                >
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      {kindLabel(k)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mono" htmlFor="sr-add-scope">
                Reaches
              </label>
              <div className="sr-inp">
                <select
                  id="sr-add-scope"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as Source["scope"])}
                >
                  {SCOPES.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div>
            <label className="mono" htmlFor="sr-add-searchUrl">
              Search link (optional)
            </label>
            <div className="sr-inp" data-bad={byField("searchUrl").length > 0}>
              <input
                id="sr-add-searchUrl"
                ref={tplRef}
                value={searchUrl}
                onChange={(e) => setSearchUrl(e.target.value)}
                placeholder="https://site.com/search?zip={zip}"
                inputMode="url"
                autoComplete="off"
                aria-invalid={byField("searchUrl").length > 0}
                aria-describedby="sr-add-phs"
              />
            </div>
            {errs("searchUrl")}
            <div
              className="sr-chips"
              role="group"
              aria-label="Put a placeholder in the search link"
            >
              {PLACEHOLDERS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => insert(`{${p.key}}`)}
                >
                  {`{${p.key}}`}
                </button>
              ))}
            </div>
            <div className="sr-phs" id="sr-add-phs">
              {PLACEHOLDERS.map((p) => (
                <span key={p.key} style={{ display: "contents" }}>
                  <code>{`{${p.key}}`}</code>
                  <span>
                    {p.what} — now{" "}
                    <em>
                      {terms[p.key]
                        ? String(terms[p.key])
                        : p.key === "q"
                          ? "nothing typed (Look for, on the left)"
                          : "not known yet"}
                    </em>
                  </span>
                </span>
              ))}
            </div>
            <p className="sr-note" style={{ marginTop: 8 }}>
              Search the site once yourself, copy the address of the results
              page, and swap the zip or word in it for a placeholder. A link
              that needs a value nobody typed opens the home page instead —
              never a link with <code>{"{q}"}</code> left in it.
            </p>
          </div>
          <div className="sr-resolve" aria-live="polite">
            <span className="mono">
              <span>Opens for {placeLabel}</span>
              <span>
                {!tpl
                  ? "Home page"
                  : !hasPh
                    ? "Needs a placeholder"
                    : missing.length
                      ? "Opens home page"
                      : "Opens searched"}
              </span>
            </span>
            <output>
              {!tpl ? (
                <span style={{ color: "var(--ink-2)" }}>
                  {url.trim()
                    ? url.trim()
                    : "No search link — the home page opens."}
                </span>
              ) : (
                parts.map((p, i) =>
                  "text" in p ? (
                    <span key={i}>{p.text}</span>
                  ) : p.value == null ? (
                    <span key={i} className="ph">{`{${p.key}}`}</span>
                  ) : (
                    <mark key={i}>{scramble(p.value)}</mark>
                  ),
                )
              )}
            </output>
            {filled ? (
              <a href={filled} target="_blank" rel="noopener noreferrer">
                Test the link — open it searched ↗
              </a>
            ) : tpl && hasPh && missing.length ? (
              <p className="sr-note warn" style={{ marginTop: 6 }}>
                Nothing to fill {missing.map((m) => `{${m}}`).join(", ")} with
                yet
                {missing.includes("q")
                  ? " — type a word under Look for to test it"
                  : " — set a zip first"}
                .
              </p>
            ) : null}
          </div>
          <div>
            <button
              type="button"
              className="sr-sw"
              role="switch"
              aria-checked={needsAccount}
              onClick={() => setNeedsAccount((x) => !x)}
            >
              <span>Needs an account to bid or see listings</span>
              <span className="t" />
            </button>
          </div>
          <div>
            <label className="mono" htmlFor="sr-add-why">
              Why it has deals (optional)
            </label>
            <div className="sr-inp">
              <textarea
                id="sr-add-why"
                value={why}
                onChange={(e) => setWhy(e.target.value)}
                placeholder="e.g. The city posts its surplus trucks here two weeks before the auction."
              />
            </div>
          </div>
          {tried && problems.length > 0 && (
            <ul className="sr-errs" aria-live="polite">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </form>
        <div className="sr-foot">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={save}>
            Save source
          </button>
        </div>
      </aside>
    </>
  );
}
