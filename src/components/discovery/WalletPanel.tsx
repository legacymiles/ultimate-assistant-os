"use client";

// ---------------------------------------------------------------------------
// The rewards wallet.
//
// What this is: your card numbers, encrypted, so you can pull one up at a till
// without carrying the plastic — plus the official sign-up and log-in links
// for each programme.
//
// What this is NOT, said on the screen and not only here: it does not log in
// to Sheetz or Kroger for you, and it never will, because none of them publish
// a way for an app to read your balance. Any points figure is one you typed,
// shown with the date you typed it. There is no password field anywhere on
// this screen, and the server refuses a request that contains one.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { ShineBorder } from "@/components/magicui/shine-border";
import { get, post, type WalletResponse } from "@/lib/discovery/client";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import type { RewardsProvider } from "@/lib/discovery/types";
import { Empty, Icon, Note, Reveal, Sheet } from "./parts";

const CATEGORY_LABEL: Record<string, string> = {
  fuel: "Fuel",
  grocery: "Grocery",
  restaurant: "Restaurants",
  retail: "Retail",
  pharmacy: "Pharmacy",
  other: "Other",
};

export function WalletPanel({ d }: { d: Discovery }) {
  const [data, setData] = useState<WalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [adding, setAdding] = useState<RewardsProvider | null>(null);
  const [memberNumber, setMemberNumber] = useState("");
  const [label, setLabel] = useState("");
  const [points, setPoints] = useState("");
  const [revealed, setRevealed] = useState<{ id: string; number: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setProblem("");
    try {
      setData(await get<WalletResponse>("/api/discovery/wallet"));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't open your wallet.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    if (!adding) return;
    setSaving(true);
    setProblem("");
    try {
      const res = await post<{ message: string }>("/api/discovery/wallet", {
        action: "add",
        providerId: adding.id,
        memberNumber,
        label: label || adding.name,
        ...(points.trim() ? { points: Number(points) } : {}),
      });
      d.setFlash(res.message);
      setAdding(null);
      setMemberNumber("");
      setLabel("");
      setPoints("");
      await load();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That card didn't save.");
    } finally {
      setSaving(false);
    }
  };

  const reveal = async (id: string) => {
    setProblem("");
    try {
      const res = await post<{ memberNumber: string }>("/api/discovery/wallet", { action: "reveal", id });
      setRevealed({ id, number: res.memberNumber });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't unlock that number.");
    }
  };

  const remove = async (id: string) => {
    setProblem("");
    try {
      await post("/api/discovery/wallet", { action: "remove", id });
      await load();
      d.setFlash("Card removed.");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't remove that card.");
    }
  };

  if (problem && !data) {
    return (
      <Empty
        title="Your wallet needs an account"
        body={problem}
        action={
          <a className="dsc-btn" href="/login?next=/apps/discovery">
            Sign in with Google
          </a>
        }
      />
    );
  }

  const byProvider = new Map((data?.providers ?? []).map((p) => [p.id, p]));

  return (
    <div className="flex flex-col gap-5">
      <Reveal>
        <section className="dsc-glass relative overflow-hidden p-5 sm:p-7" data-standout="wallet-header">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-accent)" }}>
            Rewards wallet
          </p>
          <h2 className="dsc-h1 mt-2">Your cards, encrypted</h2>
          <p className="dsc-lede mt-3">{data?.syncNote}</p>
          {/* A lit edge only when the encryption is actually on. It is the one
              claim on this screen somebody is trusting with a number, so it is
              shown rather than asserted — no key, no glow, and the warning
              note below says why. */}
          {data?.encryption?.on ? (
            <ShineBorder
              dataComponent="magicui/shine-border"
              borderWidth={1.5}
              duration={16}
              shineColor={["hsl(150 80% 55%)", "hsl(178 90% 60%)"]}
              className="rounded-[26px]"
            />
          ) : null}
        </section>
      </Reveal>

      {data?.encryption && !data.encryption.on ? <Note tone="warn">{data.encryption.note}</Note> : null}
      {problem ? <Note tone="bad">{problem}</Note> : null}
      {/* Stated plainly, where somebody about to type one will read it. */}
      {data?.passwordNote ? <Note>{data.passwordNote}</Note> : null}

      {loading && !data ? <div className="dsc-glass dsc-empty">Opening…</div> : null}

      {data && data.memberships.length > 0 ? (
        <div className="dsc-glass overflow-x-auto">
          <table className="dsc-table">
            <thead>
              <tr>
                <th>Card</th>
                <th>Number</th>
                <th>Points</th>
                <th>Programme</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.memberships.map((m) => {
                const provider = byProvider.get(m.providerId);
                return (
                  <tr key={m.id}>
                    <td className="font-bold">{m.label}</td>
                    <td className="tabular-nums">
                      {revealed?.id === m.id ? (
                        <span style={{ color: "var(--dsc-accent)" }}>{revealed.number}</span>
                      ) : (
                        <span style={{ color: "var(--dsc-dim)" }}>•••• {m.hint}</span>
                      )}
                    </td>
                    <td>
                      {typeof m.points === "number" ? (
                        <>
                          <span className="font-bold tabular-nums">{m.points.toLocaleString()}</span>
                          <span className="block text-[11.5px]" style={{ color: "var(--dsc-dim)" }}>
                            {m.pointsNote}
                          </span>
                        </>
                      ) : (
                        <span style={{ color: "var(--dsc-dim)" }}>Not tracked</span>
                      )}
                    </td>
                    <td>
                      <span className="block text-[13px]">{provider?.name ?? m.providerId}</span>
                      <span className="text-[11.5px]" style={{ color: "var(--dsc-dim)" }}>
                        {provider?.integrationNote ?? "Manual"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap">
                      <div className="flex gap-1.5">
                        <button className="dsc-chip" onClick={() => (revealed?.id === m.id ? setRevealed(null) : void reveal(m.id))}>
                          {revealed?.id === m.id ? "Hide" : "Show number"}
                        </button>
                        {provider?.loginUrl ? (
                          <a className="dsc-chip" href={provider.loginUrl} target="_blank" rel="noreferrer noopener">
                            Their site
                          </a>
                        ) : null}
                        <button className="dsc-chip" onClick={() => void remove(m.id)} aria-label={`Remove ${m.label}`}>
                          <Icon name="close" size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : data ? (
        <Empty
          title="No cards yet"
          body="Pick a programme below and add the number from the back of the card. It's encrypted on the server — only you can pull it back up."
        />
      ) : null}

      <section className="flex flex-col gap-3">
        <h3 className="dsc-h2">Programmes you can add</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(data?.providers ?? []).map((p, i) => (
            <Reveal key={p.id} delay={Math.min(i * 35, 180)}>
              <article className="dsc-card flex h-full flex-col p-5" style={{ ["--dsc-hue" as string]: "186" }}>
                <p className="text-[11.5px] font-bold uppercase tracking-[0.1em]" style={{ color: "var(--dsc-dim)" }}>
                  {CATEGORY_LABEL[p.category] ?? p.category}
                </p>
                <h4 className="mt-1 text-[18px] font-bold tracking-[-0.02em]">{p.name}</h4>
                <p className="mt-2 text-[13px] leading-relaxed" style={{ color: "var(--dsc-dim)" }}>
                  {p.integrationNote}
                </p>
                {p.hasBirthdayReward ? (
                  <p className="mt-2 text-[12.5px] font-semibold" style={{ color: "var(--dsc-warn)" }}>
                    Has a birthday reward
                  </p>
                ) : null}
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <button className="dsc-chip" onClick={() => setAdding(p)}>
                    <Icon name="plus" size={14} />
                    Add my card
                  </button>
                  {p.signupUrl ? (
                    <a className="dsc-chip" href={p.signupUrl} target="_blank" rel="noreferrer noopener">
                      Join
                    </a>
                  ) : null}
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {adding ? (
        <Sheet title={`Add your ${adding.name} card`} onClose={() => setAdding(null)}>
          <Note>
            The number off the card only. Never a password, and never a bank or credit card — the server checks and
            refuses both.
          </Note>
          <label className="mt-4 flex flex-col gap-1.5">
            <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
              Member or card number
            </span>
            <input
              className="dsc-input"
              value={memberNumber}
              onChange={(e) => setMemberNumber(e.target.value)}
              placeholder="From the back of the card"
              autoComplete="off"
              autoFocus
            />
          </label>
          <label className="mt-3 flex flex-col gap-1.5">
            <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
              What to call it (optional)
            </span>
            <input className="dsc-input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={adding.name} />
          </label>
          <label className="mt-3 flex flex-col gap-1.5">
            <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
              Points balance (optional — yours to type, we can&apos;t read it)
            </span>
            <input
              className="dsc-input"
              type="number"
              inputMode="numeric"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
              placeholder="e.g. 1240"
            />
          </label>
          <button className="dsc-btn mt-5 w-full" onClick={() => void add()} disabled={saving || !memberNumber.trim()}>
            {saving ? "Encrypting…" : "Save the card"}
          </button>
          {adding.loginUrl ? (
            <p className="mt-3 text-center text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
              To check your real balance,{" "}
              <a href={adding.loginUrl} target="_blank" rel="noreferrer noopener" style={{ color: "var(--dsc-accent)" }}>
                sign in on {adding.name}&apos;s own site
              </a>
              .
            </p>
          ) : null}
        </Sheet>
      ) : null}
    </div>
  );
}
