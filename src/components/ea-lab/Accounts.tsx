"use client";

// Adding and editing a trading account.
//
// The password box is the only place in this app a secret is typed, and it
// goes straight to the runner on 127.0.0.1 — never to the hub, which has no
// route that could receive one. The form says so, where it is being typed,
// rather than in a help page nobody opens.

import { useState } from "react";
import type { TradingAccount, AccountKind, Platform } from "@/lib/ea-lab/accounts";
import { guessKind } from "@/lib/ea-lab/accounts";

export interface Draft {
  id?: string;
  label: string;
  platform: Platform;
  broker: string;
  server: string;
  login: string;
  kind: AccountKind;
  currency: string;
  notes: string;
  password: string;
}

export const emptyDraft = (): Draft => ({
  label: "", platform: "mt4", broker: "", server: "", login: "",
  kind: "real", currency: "USD", notes: "", password: "",
});

export const draftOf = (a: TradingAccount): Draft => ({
  id: a.id, label: a.label, platform: a.platform, broker: a.broker, server: a.server,
  login: a.login, kind: a.kind, currency: a.currency, notes: a.notes, password: "",
});

const KIND_NOTE: Record<AccountKind, string> = {
  demo: "Practice money. Forward tests run here freely — this is what demo accounts are for.",
  real: "Real money. A bot needs an out-of-sample result, a passed paper trade, and a deliberate arm before it can touch this.",
  prop: "A funded or challenge account. The bench will never forward test on it: its rules are invisible here and breaking one costs the account.",
};

const field = "w-full rounded-lg border border-line bg-black/30 px-3 py-2 text-[13.5px] text-ink outline-none placeholder:text-ink-faint focus:border-brand";
const label = "block text-[12px] font-medium text-ink-muted";

export function AccountForm({ draft, onChange, onSave, onCancel, busy }: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => onChange({ ...draft, [k]: v });
  const editing = !!draft.id;

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSave(); }}
      className="rounded-2xl border border-line bg-panel/70 p-5 backdrop-blur-xl"
    >
      <h3 className="text-[15.5px] font-semibold text-ink">{editing ? "Edit account" : "Add an account"}</h3>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="acct-label">What you call it</label>
          <input id="acct-label" className={`${field} mt-1`} value={draft.label} placeholder="coin 3 god"
            onChange={(e) => set("label", e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="acct-platform">Platform</label>
          <select id="acct-platform" className={`${field} mt-1`} value={draft.platform}
            onChange={(e) => set("platform", e.target.value as Platform)}>
            <option value="mt4">MetaTrader 4</option>
            <option value="mt5">MetaTrader 5</option>
          </select>
        </div>
        <div>
          <label className={label} htmlFor="acct-broker">Broker</label>
          <input id="acct-broker" className={`${field} mt-1`} value={draft.broker} placeholder="Coinexx"
            onChange={(e) => {
              const broker = e.target.value;
              onChange({ ...draft, broker, kind: draft.id ? draft.kind : guessKind(draft.server, broker) });
            }} />
        </div>
        <div>
          <label className={label} htmlFor="acct-server">Server</label>
          <input id="acct-server" className={`${field} mt-1`} value={draft.server} placeholder="Coinexx-Live" required
            onChange={(e) => {
              const server = e.target.value;
              onChange({ ...draft, server, kind: draft.id ? draft.kind : guessKind(server, draft.broker) });
            }} />
          <p className="mt-1 text-[12px] text-ink-faint">Exactly as the broker writes it, or the terminal will not find it.</p>
        </div>
        <div>
          <label className={label} htmlFor="acct-login">Account number</label>
          <input id="acct-login" className={`${field} mt-1`} value={draft.login} inputMode="numeric" required
            onChange={(e) => set("login", e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="acct-currency">Currency</label>
          <input id="acct-currency" className={`${field} mt-1`} value={draft.currency}
            onChange={(e) => set("currency", e.target.value.toUpperCase())} />
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className={label}>What kind of money is behind it</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {(["demo", "real", "prop"] as const).map((k) => (
            <button key={k} type="button" onClick={() => set("kind", k)}
              className={`rounded-lg border px-3.5 py-2 text-[13.5px] capitalize transition ${
                draft.kind === k ? "border-brand/50 bg-brand/15 text-ink" : "border-line text-ink-muted hover:text-ink"
              }`}>
              {k}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">{KIND_NOTE[draft.kind]}</p>
      </fieldset>

      <div className="mt-4">
        <label className={label} htmlFor="acct-password">
          Password {editing && <span className="font-normal text-ink-faint">— leave empty to keep the saved one</span>}
        </label>
        <input id="acct-password" type="password" autoComplete="off" className={`${field} mt-1`}
          value={draft.password} onChange={(e) => set("password", e.target.value)} />
        <p className="mt-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.07] px-3 py-2 text-[12.5px] leading-relaxed text-ink-muted">
          This goes to the EA Lab runner on this PC and stops there. It is encrypted on disk, and the website has no
          route that can receive it — the account record it syncs has no password field at all.
        </p>
      </div>

      <div className="mt-4">
        <label className={label} htmlFor="acct-notes">Notes</label>
        <input id="acct-notes" className={`${field} mt-1`} value={draft.notes}
          onChange={(e) => set("notes", e.target.value)} />
      </div>

      <div className="mt-5 flex gap-2.5">
        <button type="submit" disabled={busy}
          className="rounded-xl bg-brand px-4 py-2.5 text-[13.5px] font-medium text-white transition hover:bg-brand-2 disabled:opacity-40">
          {busy ? "Saving…" : editing ? "Save changes" : "Add account"}
        </button>
        <button type="button" onClick={onCancel}
          className="rounded-xl border border-line px-4 py-2.5 text-[13.5px] text-ink-muted transition hover:bg-white/[0.07] hover:text-ink">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function AccountActions({ account, onEdit, onVerify, onArm, onDelete, busy, checking }: {
  account: TradingAccount;
  onEdit: () => void;
  onVerify: () => void;
  onArm: (on: boolean) => void;
  onDelete: () => void;
  busy?: boolean;
  checking?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const armed = !!account.armedUntil && account.armedUntil > Date.now();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button onClick={onEdit} className="rounded-lg border border-line px-3 py-1.5 text-[13px] text-ink-muted transition hover:bg-white/[0.07] hover:text-ink">
        Edit
      </button>
      <button onClick={onVerify} disabled={busy || !account.hasPassword}
        title={account.hasPassword ? "Start a terminal, sign in, and prove it worked" : "No password saved"}
        className="rounded-lg border border-line px-3 py-1.5 text-[13px] text-ink-muted transition hover:bg-white/[0.07] hover:text-ink disabled:opacity-40">
        {checking ? "Checking sign-in…" : "Check sign-in"}
      </button>
      {account.kind === "real" && (
        <button onClick={() => onArm(!armed)} disabled={busy}
          className={`rounded-lg border px-3 py-1.5 text-[13px] transition ${
            armed ? "border-amber-500/45 bg-amber-500/15 text-amber-300" : "border-line text-ink-muted hover:bg-white/[0.07] hover:text-ink"
          }`}>
          {armed ? "Armed — disarm" : "Arm for an hour"}
        </button>
      )}
      {confirming ? (
        <span className="flex items-center gap-2 text-[13px] text-ink-muted">
          Delete {account.label}?
          <button onClick={onDelete} className="rounded-lg border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-rose-300">Yes, delete</button>
          <button onClick={() => setConfirming(false)} className="rounded-lg border border-line px-3 py-1.5">Keep it</button>
        </span>
      ) : (
        <button onClick={() => setConfirming(true)} className="rounded-lg border border-line px-3 py-1.5 text-[13px] text-ink-faint transition hover:text-rose-300">
          Delete
        </button>
      )}
    </div>
  );
}
