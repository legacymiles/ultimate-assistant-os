"use client";

// Card versions: Reverse Engineer proposes, the owner validates and puts a
// version live, and can roll back to any earlier live version or the card file.

import { useState } from "react";
import { Wand2 } from "lucide-react";
import { Chip, Empty, Panel, when } from "../ui";
import type { Brain, CardSummary, CardVersionRow } from "./useBrain";
import { CARD_STATUS_LABEL } from "@/lib/studio/cardVersions";

async function act(body: Record<string, unknown>): Promise<string | null> {
  const r = await fetch("/api/studio/card-versions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string; notice?: string };
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j.notice ?? null;
}

export function CardVersionsPanel({ brain }: { brain: Brain }) {
  const [card, setCard] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    setNote(null);
    try {
      const n = await act(body);
      setNote({ ok: true, text: n ?? done });
      await brain.reload();
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "That did not work." });
    } finally {
      setBusy(false);
    }
  };

  const rows = [...brain.cards].sort((a, b) => latest(b).localeCompare(latest(a)));

  return (
    <Panel title="Card versions" meta="Reverse Engineer proposes · you put it live · roll back any time">
      <div className="grid" style={{ gap: 12 }}>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <select className="in" aria-label="Studio card to improve" value={card} onChange={(e) => setCard(e.target.value)} style={{ minWidth: 240 }}>
            <option value="">Pick a Video Studio card…</option>
            {brain.catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button type="button" className="btn" disabled={!card || busy} onClick={() => void run({ action: "learn", card }, "Wrote what it learned into a new experimental version.")}>
            <Wand2 size={13} /> Write what it learned into this card
          </button>
          <span className="muted" style={{ fontSize: 12 }}>Lands as experimental. Nothing reaches Studio runs until you put it live.</span>
        </div>
        {note ? <div className={`notice ${note.ok ? "cyan" : "bad"}`}>{note.text}</div> : null}
        {rows.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Studio card</th>
                  <th>Version</th>
                  <th>Status</th>
                  <th>Checks</th>
                  <th className="hide-sm">What changed</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.flatMap((c) =>
                  [...c.versions].reverse().slice(0, 4).map((v, i) => (
                    <tr key={`${c.cardId}:${v.version}`}>
                      <td>{i === 0 ? <><b>{c.name}</b><br /><span className="mono muted" style={{ fontSize: 11 }}>{c.cardId}</span></> : null}</td>
                      <td className="mono">v{v.version}</td>
                      <td><StatusChip v={v} live={c.live} /></td>
                      <td className="mono" style={{ color: v.lint.ok ? "var(--good)" : "var(--bad)", fontSize: 12 }} title={v.lint.checks.filter((x) => !x.ok).map((x) => `${x.name}: ${x.note ?? ""}`).join("\n")}>
                        {v.lint.checks.filter((x) => x.ok).length}/{v.lint.checks.length} pass
                      </td>
                      <td className="hide-sm dim" style={{ maxWidth: 340 }}>{v.note}<br /><span className="muted mono" style={{ fontSize: 11 }}>{v.source} · {when(v.createdAt)}</span></td>
                      <td style={{ whiteSpace: "nowrap" }}><Actions c={c} v={v} busy={busy} run={run} /></td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No card has a proposed version yet.">Pick a card above and write what Reverse Engineer has learned into it, or let a finished recreation teach it first.</Empty>
        )}
      </div>
    </Panel>
  );
}

const latest = (c: CardSummary) => c.versions.reduce((m, v) => (v.createdAt > m ? v.createdAt : m), "");

function StatusChip({ v, live }: { v: CardVersionRow; live: number }) {
  if (v.status === "production") return <Chip tone="good">{live === v.version ? "Production · live" : "Production"}</Chip>;
  return <Chip tone={v.status === "validated" ? "amber" : undefined}>{CARD_STATUS_LABEL[v.status]}</Chip>;
}

function Actions({ c, v, busy, run }: { c: CardSummary; v: CardVersionRow; busy: boolean; run: (body: Record<string, unknown>, done: string) => Promise<void> }) {
  if (v.status === "experimental") {
    return (
      <button type="button" className="btn sm" disabled={busy || !v.lint.ok} title={v.lint.ok ? "" : "Fails a check — fix it before validating"} onClick={() => void run({ action: "status", card: c.cardId, version: v.version, status: "validated" }, `v${v.version} validated.`)}>
        Validate
      </button>
    );
  }
  if (v.status === "validated") {
    return (
      <button type="button" className="btn primary sm" disabled={busy} onClick={() => void run({ action: "status", card: c.cardId, version: v.version, status: "production" }, `v${v.version} is live: Studio runs of ${c.name} read it now.`)}>
        Put live
      </button>
    );
  }
  if (c.live === v.version) {
    const prev = [...c.versions].reverse().find((x) => x.status === "production" && x.version < v.version);
    return (
      <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void run({ action: "rollback", card: c.cardId, to: prev?.version ?? 0 }, prev ? `Rolled back to v${prev.version}.` : "Rolled back to the card file.")}>
        Roll back to {prev ? `v${prev.version}` : "card file"}
      </button>
    );
  }
  return (
    <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void run({ action: "rollback", card: c.cardId, to: v.version }, `v${v.version} is live again.`)}>
      Make live again
    </button>
  );
}
