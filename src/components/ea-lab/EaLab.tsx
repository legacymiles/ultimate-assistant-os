"use client";

// ---------------------------------------------------------------------------
// EA Lab — the bench where an Expert Advisor stops being a claim.
//
// Five sections, all named on a rail that is always visible: the Sheet (the
// thing the owner used to keep in Google Sheets, with the passwords sealed on
// this machine instead of typed in column E), the Bench, Accounts, Forward
// tests, and Today's two picks. Nothing is behind a menu, because the old
// version hid forward testing and the scout behind nothing at all — they did
// not exist, and a feature nobody can see may as well not.
//
// The password rule the whole design is built around: a secret is typed once,
// into a box that posts to 127.0.0.1, and the hub has no route that could
// receive one. See src/lib/ea-lab/accounts.ts.
// ---------------------------------------------------------------------------

import { useCallback, useMemo, useRef, useState } from "react";

import "./ea-lab.css";
import type { DragEvent } from "react";
import {
  scan, queueTest, upload, saveAccount, deleteAccount, armAccount, verifyAccount,
  startForward, stopForward,
} from "@/lib/ea-lab/client";
import type { EaView, Health } from "@/lib/ea-lab/client";
import type { StrategyClass } from "@/lib/ea-lab/types";
import type { TradingAccount } from "@/lib/ea-lab/accounts";
import { sortAccounts, totals, canForwardTest } from "@/lib/ea-lab/accounts";
import {
  accountsSheet, botsSheet, type BotFacts,
} from "@/lib/ea-lab/sheet";
import {
  paperStatus, clearedForReal, claimVsResult, DEFAULT_PAPER_POLICY,
  type PaperRun, type PaperStatus, type ClaimComparison,
} from "@/lib/ea-lab/live";
import type { Pick as ScoutPick } from "@/lib/ea-lab/scout";
import { useLab, qualityWords } from "./useLab";
import { Rail, type Section } from "./Rail";
import { Stats, type Stat } from "./Stats";
import { Pipeline } from "./Pipeline";
import { SheetView } from "./SheetView";
import { Scout } from "./Scout";
import { Forward } from "./Forward";
import { AccountForm, AccountActions, emptyDraft, draftOf, type Draft } from "./Accounts";
import {
  Banner, Sidebar, Table, Skeleton, BridgeDown, RigPicker, Empty,
  STRATEGY_LABEL, type SortKey,
} from "./Bench";
import { DetailPanel } from "./DetailPanel";

const asPaperRun = (t: {
  eaId: string; accountId: string; startedAt: number;
  status: "running" | "stopped" | "failed"; returnPct?: number; lastSeen: number | null;
}): PaperRun => ({
  eaId: t.eaId,
  accountId: t.accountId,
  startedAt: t.startedAt,
  status: t.status === "running" ? "running" : t.status === "failed" ? "failed" : "stopped",
  returnPct: t.returnPct,
  stoppedAt: t.status === "running" ? undefined : t.lastSeen ?? undefined,
});

/**
 * @param embedded Mounted inside a shell (Trading Studio's Lab section, or the
 *   Dashboard widget sheet) rather than on its own. The runner readout and its
 *   buttons stay either way — those are the instrument, not the identity, and
 *   a bench that will not say whether its runner is up is no use inside a
 *   shell either.
 * @param hideTitle Only for a shell that prints "EA Lab" in its OWN chrome —
 *   the widget sheet does. Trading Studio does not: its tab strip is a label,
 *   not a heading, so suppressing the title there left the whole page without
 *   an h1 and took away the first element of the look the owner picked.
 */
export function EaLab({ embedded = false, hideTitle = false }: { embedded?: boolean; hideTitle?: boolean } = {}) {
  const lab = useLab();
  const { views, hp, down, accounts: accountList, states, samples, forward, scout, refresh, tz } = lab;

  // Opens on the picks, not the sheet: an empty spreadsheet is a worse first
  // screen than two recommendations with their reasons, and the scout is the
  // only part of this app that tells the owner what to do next.
  const [section, setSection] = useState<Section>("scout");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<StrategyClass | "all">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("score");
  const [notice, setNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showTerminals, setShowTerminals] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  // ----- derived ------------------------------------------------------------

  const paperRuns = useMemo(() => forward.map(asPaperRun), [forward]);
  const paper = useMemo(() => {
    const m = new Map<string, PaperStatus>();
    for (const v of views ?? []) m.set(v.ea.id, paperStatus(paperRuns, v.ea.id, DEFAULT_PAPER_POLICY, Date.now()));
    return m;
  }, [views, paperRuns]);

  // What a Telegram group said against what the bench measured. Only EAs that
  // arrived with a claim have one; the rest stay silent rather than guess.
  const claims = useMemo(() => {
    const m = new Map<string, ClaimComparison>();
    for (const v of views ?? []) {
      const claimed = v.ea.claimedReturnPct ?? null;
      if (claimed === null || claimed === undefined) continue;
      const run = v.runs.find((r) => r.sample === "out-of-sample") ?? v.runs[0];
      // No MetaTrader report prints a percent, so it is derived from the one
      // figure that is always there: net profit against the starting deposit.
      const measured = run && run.deposit > 0 ? (run.metrics.netProfit / run.deposit) * 100 : null;
      m.set(v.ea.id, claimVsResult(claimed, measured));
    }
    return m;
  }, [views]);

  const counts = useMemo(() => {
    const c = new Map<StrategyClass | "all", number>();
    c.set("all", views?.length ?? 0);
    for (const v of views ?? []) {
      const k = v.classification?.strategy ?? "unknown";
      c.set(k, (c.get(k) ?? 0) + 1);
    }
    return c;
  }, [views]);

  const rows = useMemo(() => {
    let r = views ?? [];
    if (filter !== "all") r = r.filter((v) => (v.classification?.strategy ?? "unknown") === filter);
    if (query.trim()) {
      const q = query.toLowerCase();
      r = r.filter((v) => v.ea.name.toLowerCase().includes(q));
    }
    const best = (v: EaView) => v.runs[0];
    return [...r].sort((a, b) => {
      switch (sort) {
        case "name": return a.ea.name.localeCompare(b.ea.name);
        case "dd": return (best(b)?.metrics.maxDrawdownPct ?? -1) - (best(a)?.metrics.maxDrawdownPct ?? -1);
        case "naked": return (best(b)?.exposure.maxNakedLots ?? -1) - (best(a)?.exposure.maxNakedLots ?? -1);
        case "trades": return (best(b)?.metrics.trades ?? -1) - (best(a)?.metrics.trades ?? -1);
        case "risk": return (best(b)?.exposure.riskScore ?? -1) - (best(a)?.exposure.riskScore ?? -1);
        default:
          if (a.rating.score === null && b.rating.score === null) return a.ea.name.localeCompare(b.ea.name);
          if (a.rating.score === null) return 1;
          if (b.rating.score === null) return -1;
          return b.rating.score - a.rating.score;
      }
    });
  }, [views, filter, query, sort]);

  const current = (views ?? []).find((v) => v.ea.id === selected) ?? null;

  const accountSheet = useMemo(
    () => accountsSheet(accountList, states, Date.now(), samples, tz),
    [accountList, states, samples, tz],
  );

  const botSheet = useMemo(() => {
    const facts = (views ?? []).map((v): BotFacts => {
      const run = v.runs.find((r) => r.sample === "out-of-sample") ?? v.runs[0];
      const live = forward.find((f) => f.eaId === v.ea.id && f.status === "running");
      const naked = run?.exposure.maxNakedLots ?? null;
      const base = run?.exposure.baseLot ?? 0;
      return {
        id: v.ea.id,
        name: v.ea.name,
        platform: v.ea.platform,
        strategy: v.classification ? STRATEGY_LABEL[v.classification.strategy] : null,
        score: v.rating.score,
        blocked: v.rating.blocked,
        maxDrawdownPct: run?.metrics.maxDrawdownPct ?? null,
        profitFactor: run?.metrics.profitFactor ?? null,
        maxNakedLots: naked,
        nakedMultiple: naked !== null && base > 0 ? naked / base : null,
        riskScore: run?.exposure.riskScore ?? null,
        trades: run?.metrics.trades ?? null,
        quality: run ? qualityWords(run.modelQuality) : null,
        forward: live && live.returnPct !== undefined
          ? { days: live.days ?? 0, returnPct: live.returnPct, accountLabel: live.accountLabel }
          : null,
        lastRun: run?.ranAt ?? null,
      };
    });
    return botsSheet(facts, Date.now());
  }, [views, forward]);

  const stats = useMemo<Stat[]>(() => {
    const t = totals(accountList, states);
    // Equity is summed per currency on purpose; the tile shows the biggest
    // book and says how many others there are rather than adding USD to EUR.
    const currencies = Object.entries(t.equity).sort((a, b) => b[1] - a[1]);
    const main = currencies[0] ? { currency: currencies[0][0], equity: currencies[0][1] } : null;
    const reporting = [...states.keys()].filter((id) => accountList.some((a) => a.id === id)).length;
    const rated = (views ?? []).filter((v) => v.rating.score !== null);
    const best = rated.reduce<number | null>((m, v) => Math.max(m ?? 0, v.rating.score ?? 0), null);
    const liveNow = forward.filter((f) => f.status === "running").length;
    const passed = [...paper.values()].filter((p) => p.verdict === "passed").length;
    return [
      {
        key: "equity",
        label: "Equity across accounts",
        value: main ? main.equity : null,
        prefix: main ? `${main.currency === "USD" ? "$" : ""}` : "",
        decimals: 2,
        detail: main
          ? `${reporting} account${reporting === 1 ? "" : "s"} reporting${currencies.length > 1 ? `, plus ${currencies.length - 1} other currency` : ""}${t.stale ? ` · ${t.stale} stale` : ""}`
          : "Add one under Accounts — the password stays on this computer",
        empty: "no readings",
      },
      {
        key: "tested",
        label: "Bots rated",
        value: views === null ? null : rated.length,
        detail: views === null
          ? "Reading the library…"
          : rated.length === 0
            ? `None of the ${views.length} in the library has been measured yet${(hp?.waiting ?? 0) > 0 ? ` · ${hp?.waiting} waiting in the inbox` : ""}`
            : `of ${views.length} in the library${(hp?.waiting ?? 0) > 0 ? ` · ${hp?.waiting} waiting in the inbox` : ""}`,
        empty: "—",
      },
      {
        key: "best",
        label: "Best rating",
        value: best,
        detail: best === null
          ? "Drop an EA on this page, or in the inbox folder, to get one"
          : "Out-of-sample, after the naked-exposure penalty",
        tone: best === null ? undefined : best >= 60 ? "good" : best >= 40 ? "warn" : "bad",
        empty: "none yet",
      },
      {
        key: "live",
        label: "On a live feed",
        value: liveNow,
        detail: passed > 0
          ? `${passed} cleared for real money`
          : "A bot clears paper trading first — start one under Forward tests",
        tone: liveNow > 0 ? "good" : undefined,
      },
    ];
  }, [accountList, states, views, forward, paper, hp]);

  // The line behind the wall: the equity readings of the account holding the
  // most, newest last. Real readings only — Sparkline draws nothing under two.
  const spark = useMemo(() => {
    let best: { id: string; equity: number } | null = null;
    for (const [id, st] of states) {
      const eq = st.equity;
      if (typeof eq === "number" && (!best || eq > best.equity)) best = { id, equity: eq };
    }
    if (!best) return [];
    return (samples.get(best.id) ?? []).map((x) => x.equity);
  }, [states, samples]);

  const pipeline = useMemo(() => [
    { label: "Drop folder", active: (hp?.waiting ?? 0) > 0 },
    { label: "Terminal", active: (hp?.queue ?? 0) > 0 },
    { label: "Report", active: (views ?? []).some((v) => v.runs.length > 0) },
    { label: "Rated", active: (views ?? []).some((v) => v.rating.score !== null) },
    { label: "Forward test", active: forward.some((f) => f.status === "running") },
  ], [hp, views, forward]);

  // ----- actions ------------------------------------------------------------

  const say = (tone: "ok" | "bad", text: string) => setNotice({ tone, text });
  const fail = (e: unknown) => say("bad", e instanceof Error ? e.message : String(e));

  const uploadFiles = async (files: FileList | File[]) => {
    const list = [...files];
    if (!list.length) return;
    setBusy(true);
    const done: string[] = [];
    let queued = 0;
    const missing = new Set<string>();
    let source = false;
    try {
      for (const f of list) {
        const out = await upload(f);
        done.push(f.name);
        queued += out.queued.length;
        if (out.ea?.kind === "source") source = true;
        if (out.rigReady === false && out.ea) missing.add(out.ea.platform.toUpperCase());
        setSelected(out.id);
      }
      const names = done.length === 1 ? done[0] : `${done.length} files`;
      if (missing.size) {
        const which = [...missing].join(" and ");
        setSection("bench");
        setShowTerminals(true);
        say("bad", `${names} uploaded, but no ${which} test terminal is chosen yet. Pick one below and test it from the record on the right.`);
      } else {
        setSection("bench");
        say("ok", queued > 0
          ? `${names} uploaded and queued. ${source ? "It is compiled first, then backtested. " : ""}Results fill in here when the tester finishes.`
          : `${names} uploaded.`);
      }
      await refresh();
    } catch (e) {
      say("bad", `Upload failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  // Drag a file anywhere over the lab. The depth counter stops the overlay
  // flickering as the pointer crosses child elements.
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const dropProps = down ? {} : {
    onDragEnter: (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth.current++; setDragging(true); },
    onDragOver: (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); },
    onDragLeave: () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      uploadFiles(e.dataTransfer.files);
    },
  };

  const runScan = async () => {
    setBusy(true);
    try { await scan(); await refresh(); } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const testEa = useCallback(async (eaId: string, sample: "in-sample" | "out-of-sample") => {
    setBusy(true);
    const now = Date.now();
    const year = 365 * 86_400_000;
    // The split that makes the rating mean anything: the older two thirds to
    // fit on, the newest third held back and never used for tuning.
    const range = sample === "in-sample"
      ? { from: now - year, to: now - year / 3 }
      : { from: now - year / 3, to: now };
    try {
      await queueTest({ eaId, sample, model: "every-tick", symbol: "XAUUSD", timeframe: "H1", ...range });
      await refresh();
    } catch (e) { fail(e); } finally { setBusy(false); }
  }, [refresh]);

  const saveDraft = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await saveAccount({
        id: draft.id,
        label: draft.label,
        platform: draft.platform,
        broker: draft.broker,
        server: draft.server,
        login: draft.login,
        kind: draft.kind,
        currency: draft.currency,
        notes: draft.notes,
        // Left out entirely when blank, so editing a label never asks for it again.
        ...(draft.password ? { password: draft.password } : {}),
      });
      setDraft(null);
      say("ok", draft.id ? "Account updated." : "Account saved. Its password stays on this computer.");
      await refresh();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const removeAccount = async (a: TradingAccount) => {
    setBusy(true);
    try { await deleteAccount(a.id); say("ok", `${a.label} removed, password and all.`); await refresh(); }
    catch (e) { fail(e); } finally { setBusy(false); }
  };

  const toggleArm = async (a: TradingAccount, on: boolean) => {
    setBusy(true);
    try {
      await armAccount(a.id, on);
      say("ok", on
        ? `${a.label} is armed for an hour. A rated, paper-passed bot can be started on it until then.`
        : `${a.label} disarmed.`);
      await refresh();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const checkSignIn = async (a: TradingAccount) => {
    setChecking(a.id);
    try {
      const out = await verifyAccount(a.id);
      say(out.ok ? "ok" : "bad", out.ok
        ? `Signed in to ${a.label}. Balance and equity are on the sheet.`
        : out.error ?? "The terminal did not report back.");
      await refresh();
    } catch (e) { fail(e); } finally { setChecking(null); }
  };

  /** Pick an account for a forward test, and say plainly why one cannot be used. */
  const beginForward = async (eaId: string) => {
    const view = (views ?? []).find((v) => v.ea.id === eaId);
    const rated = view?.rating.score !== null && view?.rating.score !== undefined;
    const cleared = clearedForReal(paper.get(eaId) ?? paperStatus([], eaId, DEFAULT_PAPER_POLICY, Date.now()));
    const checked = sortAccounts(accountList)
      .map((a) => ({ a, verdict: canForwardTest(a, { rated, paper: cleared }) }));
    const ok = checked.find((c) => c.verdict.ok);
    if (!ok) {
      const why = checked.map((c) => `${c.a.label}: ${c.verdict.ok ? "" : c.verdict.reason}`).join(" · ");
      setSection("accounts");
      say("bad", accountList.length === 0
        ? "No account to forward test on yet. Add a demo account below — that is what they are for."
        : `No account can take this bot right now. ${why}`);
      return;
    }
    setBusy(true);
    try {
      await startForward({ accountId: ok.a.id, eaId });
      setSection("forward");
      say("ok", `${view?.ea.name ?? "The bot"} is now running on ${ok.a.label}. It reports every half minute.`);
      await refresh();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const haltForward = async (id: string) => {
    setBusy(true);
    try { await stopForward(id); say("ok", "Stopped, and the terminal is free again."); await refresh(); }
    catch (e) { fail(e); } finally { setBusy(false); }
  };

  const actOnPick = (p: ScoutPick) => {
    if (p.action === "forward-test") void beginForward(p.candidate.id);
    else void testEa(p.candidate.id, p.candidate.tested ? "out-of-sample" : "in-sample");
  };

  // ----- render -------------------------------------------------------------

  const noRig = !down && hp !== null && !hp.rigs.mt4.present && !hp.rigs.mt5.present;
  const needsRig = noRig || (!down && showTerminals);
  const failure = hp?.lastFailure;

  return (
    <div data-ea-lab className="relative flex h-[100dvh] flex-col overflow-hidden" {...dropProps}>

      <input
        ref={fileInput}
        type="file"
        accept=".ex4,.ex5,.mq4,.mq5"
        multiple
        className="hidden"
        onChange={(e) => e.target.files && uploadFiles(e.target.files)}
      />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <LabHeader
          hideTitle={hideTitle}
          hp={hp}
          down={down}
          busy={busy}
          onScan={runScan}
          onUpload={() => fileInput.current?.click()}
          onTerminals={() => { setSection("bench"); setShowTerminals((v) => !v); }}
        />

        {notice && <Banner tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Banner>}
        {!notice && failure && !noRig && (
          <Banner tone="bad">
            Last test failed, <span className="font-medium text-ink">{failure.name}</span>: {failure.error}
          </Banner>
        )}

        <Stats stats={stats} spark={spark} />
        <Pipeline legs={pipeline} />
        <Rail
          current={section}
          counts={{
            sheet: accountList.length,
            bench: views?.length ?? 0,
            accounts: accountList.length,
            forward: forward.filter((f) => f.status === "running").length,
            scout: scout?.picks.length ?? 0,
          }}
          onPick={setSection}
        />

        {dragging && (
          <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-[22px] border-2 border-dashed border-[var(--ea-violet)] bg-[#141034]/85 backdrop-blur-sm">
            <div className="text-center">
              <p className="text-[17px] font-semibold text-ink">Drop to upload and test</p>
              <p className="mt-1 font-mono text-[15px] text-ink-muted">.ex4 · .ex5 tested · .mq4 · .mq5 compiled, then tested</p>
            </div>
          </div>
        )}

        {down ? (
          <div className="min-h-0 flex-1 overflow-auto"><BridgeDown /></div>
        ) : section === "bench" ? (
          <div className="flex min-h-0 flex-1 border-t border-line">
            <Sidebar counts={counts} filter={filter} onFilter={setFilter} inbox={hp?.inbox} waiting={hp?.waiting ?? 0} />
            <main className="flex min-w-0 flex-1 flex-col border-x border-line">
              <div className="flex shrink-0 items-center gap-2 border-b border-line bg-white/[0.03] px-3 py-2">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter by name"
                  className="min-w-0 flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[15px] text-ink outline-none placeholder:text-ink-faint focus:border-brand"
                />
                <span className="shrink-0 font-mono text-[15px] tabular-nums text-ink-faint">{rows.length}</span>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                {needsRig && (
                  <RigPicker
                    machine={hp?.machine}
                    onChosen={() => refresh()}
                    onClose={noRig ? undefined : () => setShowTerminals(false)}
                  />
                )}
                {views === null ? <Skeleton /> : rows.length === 0 ? (
                  <Empty inbox={hp?.inbox} hasAny={(views?.length ?? 0) > 0} onUpload={() => fileInput.current?.click()} />
                ) : (
                  <Table rows={rows} selected={selected} onSelect={setSelected} sort={sort} onSort={setSort} />
                )}
              </div>
            </main>
            <aside className="hidden w-[380px] shrink-0 overflow-auto bg-white/[0.03] lg:block">
              <DetailPanel view={current} busy={busy} onTest={testEa} />
            </aside>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-4 pb-4">
            {section === "sheet" && (
              <>
                <SheetView
                  sheet={accountSheet}
                  empty="No trading accounts yet. Add one under Accounts — the password is sealed on this computer and never reaches the website."
                />
                <SheetView
                  sheet={botSheet}
                  selected={selected}
                  onSelect={(id) => { setSelected(id); setSection("bench"); }}
                  empty="Nothing measured yet. Drop an EA anywhere on this page."
                />
              </>
            )}

            {section === "accounts" && (
              <div className="min-h-0 flex-1 space-y-4 overflow-auto pb-2">
                {draft ? (
                  <AccountForm draft={draft} onChange={setDraft} onSave={saveDraft} onCancel={() => setDraft(null)} busy={busy} />
                ) : (
                  <button
                    onClick={() => setDraft(emptyDraft())}
                    className="ea-key rounded-[13px] px-5 py-3 text-[15px] font-semibold transition"
                  >
                    Add a trading account
                  </button>
                )}

                {accountList.length === 0 && !draft && (
                  <div className="ea-glass rounded-[20px] p-8 text-center">
                    <p className="text-[15px] font-medium text-ink">No accounts yet.</p>
                    <p className="mx-auto mt-2 max-w-prose text-[15px] leading-relaxed text-ink-muted">
                      This replaces the spreadsheet of logins. The difference: the password is sealed on this computer
                      with a key only this machine holds, and the website has no route that could ever receive one.
                      Add a demo account first — forward tests run there freely.
                    </p>
                  </div>
                )}

                {sortAccounts(accountList).map((a) => {
                  const s = states.get(a.id);
                  return (
                    <article key={a.id} className="ea-glass rounded-[20px] p-[22px]">
                      <div className="flex flex-wrap items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className="flex items-center gap-2 text-[16px] font-semibold tracking-tight text-ink">
                            {a.label}
                            <span className="rounded-md bg-white/[0.07] px-1.5 font-mono text-[15px] uppercase text-ink-muted">
                              {a.kind}
                            </span>
                          </h3>
                          <div className="mt-1 font-mono text-[15px] text-ink-faint">
                            {a.platform.toUpperCase()} · {a.login} · {a.server}
                            {a.broker ? ` · ${a.broker}` : ""}
                          </div>
                          {a.notes && <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{a.notes}</p>}
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-[20px] font-semibold tabular-nums text-ink">
                            {s ? `${s.equity.toFixed(2)} ${a.currency}` : "—"}
                          </div>
                          <div className="mt-0.5 text-[15px] text-ink-faint">
                            {s?.error ? s.error : s ? "equity, last reading" : "not signed in yet"}
                          </div>
                        </div>
                      </div>
                      <div className="mt-4">
                        <AccountActions
                          account={a}
                          busy={busy}
                          checking={checking === a.id}
                          onEdit={() => setDraft(draftOf(a))}
                          onVerify={() => checkSignIn(a)}
                          onArm={(on) => toggleArm(a, on)}
                          onDelete={() => removeAccount(a)}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {section === "forward" && (
              <Forward tests={forward} paper={paper} onStop={haltForward} busy={busy} />
            )}

            {section === "scout" && (
              <Scout scout={scout} claims={claims} onAct={actOnPick} busy={busy} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ----- header ---------------------------------------------------------------

function LabHeader({ hp, down, busy, hideTitle, onScan, onUpload, onTerminals }: {
  hp: Health | null; down: boolean; busy: boolean; hideTitle?: boolean;
  onScan: () => void; onUpload: () => void; onTerminals: () => void;
}) {
  const noRig = hp !== null && !hp.rigs.mt4.present && !hp.rigs.mt5.present;
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 px-4 pb-4 pt-5">
      {!hideTitle && (
        <div className="min-w-0">
          <h1 className="ea-title text-[34px] font-[680] leading-[0.95] tracking-[-0.04em] sm:text-[46px]">EA Lab</h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            Where an Expert Advisor stops being a claim.
          </p>
        </div>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2.5">
        {/* A dot never carries the meaning alone: every state says why, in words. */}
        <span className="ea-glass flex min-h-[46px] items-center gap-2 rounded-[11px] px-3.5 text-[15px]">
          <span
            className={`h-[8px] w-[8px] rounded-full ${down ? "bg-rose-400 shadow-[0_0_10px_#fb7185]" : hp?.queue ? "bg-[var(--ea-amber)] shadow-[0_0_10px_var(--ea-amber)]" : "bg-[var(--ea-lime)] shadow-[0_0_10px_var(--ea-lime)]"}`}
            aria-hidden
          />
          <span className={down ? "text-rose-300" : "text-ink-muted"}>
            {down ? "runner not running"
              : noRig ? "no test terminal"
              : hp?.queue ? `testing · ${hp.queue} queued` : "idle"}
          </span>
          {!down && hp?.machine && <span className="hidden text-ink-faint sm:inline">on {hp.machine}</span>}
        </span>
        {hp && !down && (
          <button
            onClick={onTerminals}
            title="Choose the MT4 and MT5 installs used for testing"
            className="ea-glass hidden min-h-[46px] items-center gap-2.5 rounded-[11px] px-3.5 text-[15px] text-ink-muted transition hover:text-ink md:flex"
          >
            {(["mt4", "mt5"] as const).map((p) => (
              <span key={p} className="flex items-center gap-1.5">
                <span className={`h-[7px] w-[7px] rounded-full ${hp.rigs[p].present ? "bg-[var(--ea-lime)] shadow-[0_0_8px_var(--ea-lime)]" : "bg-ink-faint"}`} aria-hidden />
                {p.toUpperCase()}
                <span className="sr-only">{hp.rigs[p].present ? " ready" : " not set"}</span>
              </span>
            ))}
          </button>
        )}
        <button
          onClick={onScan}
          disabled={busy || down}
          className="ea-glass min-h-[46px] rounded-[11px] px-4 text-[15px] text-ink-muted transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          Scan drop folder
        </button>
        <button
          onClick={onUpload}
          disabled={busy || down}
          data-primary
          className="ea-key min-h-[56px] rounded-[13px] px-6 text-[16px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Working…" : "Upload EA"}
        </button>
      </div>
    </header>
  );
}
