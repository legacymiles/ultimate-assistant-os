"use client";

// Shop Ingredients: pick what you already have, get one combined list of the
// rest, edit it, add anything else, then copy it, print it or send it to a
// grocery service. Works on one recipe or several at once — the same
// ingredient across recipes becomes one line (2 cups + 1 cup of milk = 3 cups).
//
// Nothing here invents prices or products. The list goes to Instacart as names
// and quantities; Instacart's own page matches products, shows prices and
// takes the order.

import { useEffect, useMemo, useState } from "react";
import type { Recipe } from "@/lib/cook-connect/types";
import {
  consolidate, isCommonStaple, isNeverBought, parseAmount, scaleIngredient, toProviderMeasurements, unitKey,
  type LineAmount, type ShoppingLine,
} from "@/lib/cook-connect/grocery/ingredients";
import { scopedKey } from "@/lib/sync/identity";
import { BasketIcon, CheckIcon, CloseIcon } from "../icons";
import { Spinner, cx } from "../ui";

export interface ShopPick { recipe: Recipe; servings: number }

/** Ingredients this person said they usually have, per device. Optional, never required. */
const STAPLES_KEY = "cook-connect:staples:v1";

function readStaples(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(scopedKey(STAPLES_KEY)) || "[]") as string[]); } catch { return new Set(); }
}
function writeStaples(keys: Set<string>) {
  try { localStorage.setItem(scopedKey(STAPLES_KEY), JSON.stringify([...keys])); } catch { /* private mode */ }
}

interface Row extends ShoppingLine { manual?: boolean; edited?: string }

/** "2 cups" typed by hand → one measurement a provider understands; anything else → one each. */
function amountsFromText(text: string): LineAmount[] {
  const m = text.trim().match(/^([\d\s./½¼¾⅓⅔⅛-]+)\s*(.*)$/);
  const q = m ? parseAmount(m[1]) : null;
  const unit = m ? unitKey(m[2]) : null;
  return [{ quantity: q, unit: q !== null ? (unit ?? "each") : null, rawUnit: m?.[2] ?? text, dimension: null }];
}

export function ShopSheet({ picks, onClose }: { picks: ShopPick[]; onClose: () => void }) {
  const lines = useMemo(() => consolidate(picks.flatMap(({ recipe, servings }) =>
    recipe.ingredients.map((ingredient) => ({
      ingredient: scaleIngredient(ingredient, recipe.servings || servings, servings),
      recipeId: recipe.id,
      recipeTitle: recipe.title,
    })),
  )).filter((l) => !isNeverBought(l.key)), [picks]);

  const [step, setStep] = useState<"have" | "list">("have");
  const [have, setHave] = useState<Set<string>>(new Set());
  const [remember, setRemember] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [extra, setExtra] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);

  // Pre-tick only what this person told us they usually have.
  useEffect(() => {
    const saved = readStaples();
    setHave(new Set(lines.filter((l) => saved.has(l.key)).map((l) => l.key)));
    setRemember(saved.size > 0);
  }, [lines]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  // Staples first, so the usual suspects are the first things to tick.
  const ordered = useMemo(
    () => [...lines].sort((a, b) => Number(isCommonStaple(b.key)) - Number(isCommonStaple(a.key)) || a.name.localeCompare(b.name)),
    [lines],
  );

  const toggle = (key: string) => setHave((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const toList = () => {
    if (remember) {
      const saved = readStaples();
      for (const l of lines) if (have.has(l.key)) saved.add(l.key); else saved.delete(l.key);
      writeStaples(saved);
    }
    setRows(lines.filter((l) => !have.has(l.key)));
    setStep("list");
  };

  const addExtra = () => {
    const name = extra.trim();
    if (!name) return;
    setRows((prev) => [...prev, {
      key: `manual:${name.toLowerCase()}:${prev.length}`, name, amounts: [], display: "",
      recipeIds: [], recipeTitles: [], manual: true,
    }]);
    setExtra("");
  };

  const asText = () => rows
    .map((r) => `• ${(r.edited ?? r.display) ? `${r.edited ?? r.display} ` : ""}${r.name}`)
    .join("\n");

  const title = picks.length === 1 ? `Ingredients for ${picks[0].recipe.title}` : `Ingredients for ${picks.length} recipes`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${title}\n\n${asText()}`);
      setMessage({ tone: "ok", text: "Copied — paste it into your notes or a message." });
    } catch {
      setMessage({ tone: "warn", text: "Your browser wouldn't let the page copy. Select the list and copy it by hand." });
    }
  };

  const print = () => {
    const w = window.open("", "_blank", "width=640,height=800");
    if (!w) { setMessage({ tone: "warn", text: "A pop-up blocker stopped the print window." }); return; }
    const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
    w.document.write(`<!doctype html><title>${esc(title)}</title><body style="font:15px/1.6 Georgia,serif;padding:32px;color:#221a14">
      <h1 style="font-size:22px">${esc(title)}</h1><ul style="list-style:none;padding:0">${rows.map((r) =>
        `<li style="border-bottom:1px solid #e6dccd;padding:6px 0">☐ <b>${esc(r.edited ?? r.display)}</b> ${esc(r.name)}</li>`).join("")}</ul></body>`);
    w.document.close();
    w.focus();
    w.print();
  };

  const sendToStore = async () => {
    setSending(true);
    setMessage(null);
    try {
      const items = rows.map((r) => {
        const amounts = r.edited !== undefined ? amountsFromText(r.edited) : r.amounts;
        return { name: r.name, display: r.edited ?? r.display, measurements: toProviderMeasurements({ ...r, amounts }) };
      });
      const res = await fetch("/api/cook-connect/grocery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "instacart", title, items }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && typeof json.url === "string") {
        window.open(json.url, "_blank", "noopener");
        setMessage({ tone: "ok", text: "Opened Instacart in a new tab. Pick your store there, check the matches and substitutions, and check out." });
      } else {
        setMessage({ tone: "warn", text: json.error || "Instacart couldn't take this list just now. Copy or print it instead." });
      }
    } catch {
      setMessage({ tone: "warn", text: "Couldn't reach the server. Copy or print the list instead." });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="cd-sheet-wrap" role="dialog" aria-modal="true" aria-label="Shop ingredients">
      <button type="button" aria-label="Close" className="cd-sheet-backdrop" onClick={onClose} />
      <div className="cd-sheet">
        <header className="cd-sheet-head">
          <div>
            <p className="cd-eyebrow">{step === "have" ? "Step 1 of 2 · What's in your kitchen" : "Step 2 of 2 · Your shopping list"}</p>
            <h2 className="cd-sheet-title">{step === "have" ? "Which of these do you already have?" : title}</h2>
            {picks.length > 1 && step === "have" && (
              <p className="cd-sheet-sub">{picks.map((p) => p.recipe.title).join(" · ")}</p>
            )}
          </div>
          <button type="button" className="cd-icon-btn" onClick={onClose} aria-label="Close"><CloseIcon size={18} /></button>
        </header>

        {step === "have" ? (
          <>
            <ul className="cd-have-list">
              {ordered.map((l) => {
                const on = have.has(l.key);
                return (
                  <li key={l.key}>
                    <button type="button" className={cx("cd-have", on && "is-on")} aria-pressed={on} onClick={() => toggle(l.key)}>
                      <span className="cd-check" aria-hidden="true">{on && <CheckIcon size={14} />}</span>
                      <span className="cd-have-name">{l.name}</span>
                      <span className="cd-have-amt">{l.display}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <footer className="cd-sheet-foot">
              <label className="cd-remember">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Remember what I usually have
              </label>
              <button type="button" className="cd-btn cd-btn-primary" onClick={toList}>
                Make my list · {lines.length - have.size} to buy
              </button>
            </footer>
          </>
        ) : (
          <>
            {rows.length === 0 ? (
              <p className="cd-sheet-empty">You have everything. Nothing to buy — happy cooking.</p>
            ) : (
              <ul className="cd-list">
                {rows.map((r, i) => (
                  <li key={r.key} className="cd-list-row">
                    <input
                      className="cd-qty"
                      value={r.edited ?? r.display}
                      placeholder="qty"
                      aria-label={`Amount of ${r.name}`}
                      onChange={(e) => setRows((prev) => prev.map((x, j) => (j === i ? { ...x, edited: e.target.value } : x)))}
                    />
                    <span className="cd-list-name">
                      {r.name}
                      {r.recipeTitles.length > 1 && <small>for {r.recipeTitles.join(", ")}</small>}
                      {r.manual && <small>added by you</small>}
                    </span>
                    <button
                      type="button"
                      className="cd-icon-btn"
                      aria-label={`Remove ${r.name}`}
                      onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <CloseIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form className="cd-add" onSubmit={(e) => { e.preventDefault(); addExtra(); }}>
              <input
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                placeholder="Add anything else — paper towels, coffee, bananas"
                aria-label="Add another item"
              />
              <button type="submit" className="cd-btn cd-btn-ghost" disabled={!extra.trim()}>Add</button>
            </form>
            {message && <p className={cx("cd-msg", message.tone === "warn" && "is-warn")} role="status">{message.text}</p>}
            <footer className="cd-sheet-foot">
              <button type="button" className="cd-btn cd-btn-ghost" onClick={() => setStep("have")}>Back</button>
              <span className="cd-foot-spacer" />
              <button type="button" className="cd-btn cd-btn-ghost" onClick={() => void copy()} disabled={!rows.length}>Copy</button>
              <button type="button" className="cd-btn cd-btn-ghost" onClick={print} disabled={!rows.length}>Print</button>
              <button type="button" className="cd-btn cd-btn-primary" onClick={() => void sendToStore()} disabled={!rows.length || sending}>
                {sending ? <Spinner size={14} /> : <BasketIcon size={16} />}
                Shop on Instacart
              </button>
            </footer>
            <p className="cd-fine">Prices, stock and substitutions come from the store at checkout — Cook Connect never guesses them.</p>
          </>
        )}
      </div>
    </div>
  );
}
