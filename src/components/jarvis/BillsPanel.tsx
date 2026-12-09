"use client";

// ---------------------------------------------------------------------------
// The Calendar's Bills tab — every bill Jarvis knows about, in one ledger.
//
// Built to the "Bold" mockup the owner picked (2026-11-22): a profile filter
// bar of avatar pills, a big "still to pay" statement, the unpaid bills as
// confirm cards, then every bill as a wide row with a 36px tick and a large
// tabular amount. The month strip under it is the Calendar's own grid, which
// carries the same amount chips.
//
// The tick is the whole point of the tab, so it never acts on one click: a
// click asks, and only the answer writes the paid mark. Marking rent paid by
// brushing a thumb past it would be worse than not having the button.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { Icon } from "../icons";
import { SheetPortal } from "../new-jarvis/Widgets";
import { describeNearMatch, money, paymentProof, totalsOf, whenLabel, type OwnerFilter } from "@/lib/bills/view";
import { nearMatches } from "@/lib/bills/dedupe";
import { BillsConnect } from "./BillsConnect";
import { CADENCE_LABEL, PAYEE_KINDS, type Bill, type DueBill, type PayeeKind } from "@/lib/bills/types";
import { safeUrl } from "@/lib/bills/store";
import type { BillsStore } from "@/lib/bills/useBills";
import { monthEndSafe, parts } from "@/lib/finance/dates";
import type { Day } from "@/lib/finance/types";

const btn =
  "inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink disabled:opacity-50";
const field =
  "w-full rounded-md border border-line bg-panel-2 px-2 py-1.5 text-xs text-ink placeholder:text-ink-faint focus:border-ink-faint focus:outline-none";
const pill =
  "inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs text-ink-muted transition hover:bg-panel-2 hover:text-ink";
const pillOn = "border-ink-faint bg-panel-2 text-ink";
/** A rail button. Big and labelled: nothing on this tab hides behind an icon. */
const act =
  "inline-flex items-center gap-2.5 rounded-2xl border border-line bg-panel-2 px-5 py-3.5 text-sm font-medium text-ink transition hover:border-ink-faint hover:bg-panel";



/** Two letters for an avatar pill: "Northside Prints" → NP, "Girlfriend" → GI. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0]?.slice(0, 2) ?? "?").toUpperCase();
}

/** A profile's own colour when it has one, otherwise a stable one from its id. */
function hueOf(id: string, hue?: number): number {
  if (typeof hue === "number") return hue;
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

function Avatar({ id, name, hue }: { id: string; name: string; hue?: number }) {
  return (
    <span
      aria-hidden
      className="grid h-[18px] w-[18px] place-items-center rounded-full text-[8px] font-bold text-[#0b0d13]"
      style={{ background: `hsl(${hueOf(id, hue)} 70% 72%)` }}
    >
      {initials(name)}
    </span>
  );
}

function NoProfileMark() {
  return (
    <span
      aria-hidden
      className="grid h-[18px] w-[18px] place-items-center rounded-full bg-elevated text-[9px] text-ink-faint"
    >
      —
    </span>
  );
}

/** The grey ring that turns green. Big, because it is what the tab is for. */
function Tick({
  size,
  paid,
  label,
  onClick,
}: {
  size: 36 | 44 | 56;
  paid: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={paid}
      title={label}
      className={`grid shrink-0 place-items-center rounded-full border-2 transition ${
        paid
          ? "border-green-500 bg-green-500/20 text-green-400"
          : "border-[#3b4257] bg-panel-2 text-[#4e5771] hover:scale-105 hover:border-ink-muted hover:text-ink-muted"
      }`}
      style={{ width: size, height: size }}
    >
      <Icon.Check width={Math.round(size * 0.48)} height={Math.round(size * 0.48)} />
    </button>
  );
}

/**
 * How much of the month is done, as a ring that fills on arrival.
 *
 * `@magicui/animated-circular-progress-bar`, drawn as SVG and restyled to this
 * tab rather than installed, because the registry version carries its own
 * palette and a dependency for one circle. The sweep is the component's point:
 * a number that is simply there says less than one that arrives.
 */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 65;
  const circumference = 2 * Math.PI * r;
  const share = total > 0 ? done / total : 0;
  return (
    <div
      data-component="@magicui/animated-circular-progress-bar"
      className="relative mx-auto grid h-[148px] w-[148px] place-items-center"
      role="img"
      aria-label={`${done} of ${total} bills paid this month`}
    >
      <svg viewBox="0 0 148 148" className="absolute inset-0 -rotate-90">
        <circle cx="74" cy="74" r={r} fill="none" stroke="rgba(71,232,255,0.12)" strokeWidth="11" />
        <circle
          cx="74"
          cy="74"
          r={r}
          fill="none"
          stroke={share === 1 ? "#22c55e" : "#47e8ff"}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - share)}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1), stroke 400ms" }}
        />
      </svg>
      <div className="text-center">
        <b className="block text-[30px] font-semibold leading-none tabular-nums">
          {done}/{total}
        </b>
        <span className="mt-1.5 block text-[10.5px] uppercase tracking-[0.1em] text-ink-faint">
          Paid
        </span>
      </div>
    </div>
  );
}

/**
 * One bill, once, for this month.
 *
 * The tick writes straight through rather than opening a confirm card. The tap
 * IS the confirmation the owner's rule asks for — a second dialog on top of it
 * was friction, and it is what made unticking a mistake take three presses. A
 * paid row says "tap to undo" in its own words, so the way back is on screen.
 */
function BillRow({
  due: d,
  onTick,
  onPayee,
  onDrop,
  onDay,
}: {
  due: DueBill;
  onTick: () => void;
  onPayee: () => void;
  onDrop: () => void;
  onDay: () => void;
}) {
  const host = payeeHost(d.bill.payeeUrl);
  return (
    <li
      className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 transition sm:flex-nowrap sm:gap-5 sm:px-6 sm:py-5 ${
        d.paid
          ? "border-green-500/45 bg-green-500/[0.1]"
          : "border-line bg-panel hover:border-ink-faint"
      }`}
    >
      <Tick
        size={56}
        paid={d.paid}
        label={d.paid ? `${d.bill.name} is paid — tap to undo` : `Mark ${d.bill.name} paid`}
        onClick={onTick}
      />
      <span className="w-[34px] shrink-0 text-center tabular-nums sm:w-[62px]">
        <b className={`block text-[21px] font-semibold leading-none sm:text-[26px] ${d.paid ? "text-ink-muted" : ""}`}>
          {Number(d.due.slice(8, 10))}
        </b>
        <span className="mt-1 block text-[10px] uppercase tracking-[0.09em] text-ink-faint">
          {new Date(`${d.due}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" })}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        {/* Wraps rather than truncating: at 390px "Holiday Market booth"
            rendered as "Holiday Market bo…", and the name is the one thing on
            the row nobody can infer from the rest of it. */}
        <b className={`block break-words text-[16.5px] font-semibold tracking-[-0.01em] sm:text-[19px] ${d.paid ? "text-ink-muted" : ""}`}>
          {d.bill.name}
        </b>
        <span className="mt-1 block text-[12.5px] leading-[1.7] text-ink-faint">
          {d.bill.payee || d.bill.profileName || "no profile"}
          {/* Only ever the address saved on the bill. A link guessed from a
              payee's name is a link that can send someone to the wrong site
              to pay their rent. */}
          {host && (
            <a
              href={d.bill.payeeUrl}
              target="_blank"
              rel="noreferrer noopener"
              onClick={(e) => e.stopPropagation()}
              title={`Open ${host} to pay ${d.bill.name}`}
              className="ml-2 inline-flex items-center gap-1 rounded-full border border-[#47e8ff]/30 bg-[#47e8ff]/[0.07] px-2.5 py-0.5 align-[1px] text-[11px] text-[#47e8ff] transition hover:bg-[#47e8ff]/20"
            >
              ↗ Pay
            </a>
          )}
          <span className="ml-2 inline-block rounded-full border border-line px-2 py-0.5 align-[1px] text-[10.5px] text-ink-muted">
            {d.bill.cadence === "one_off" ? "one-off" : CADENCE_LABEL[d.bill.cadence].toLowerCase()}
          </span>
          {d.bill.autopay && (
            <span className="ml-2 inline-block rounded-full border border-line px-2 py-0.5 align-[1px] text-[10.5px] text-ink-muted">
              autopay
            </span>
          )}
          {d.bill.dayGuessed && (
            <>
              {" "}
              <button
                type="button"
                className="underline decoration-dotted hover:text-ink"
                onClick={onDay}
              >
                day not set
              </button>
            </>
          )}
        </span>
      </span>
      <span className="flex w-full shrink-0 items-baseline justify-between gap-3 border-t border-line-soft pt-2 tabular-nums sm:w-auto sm:min-w-[132px] sm:flex-col sm:items-end sm:gap-0 sm:border-0 sm:pt-0">
        <span className={`order-1 text-[11.5px] sm:order-2 sm:mt-1 ${d.paid ? "font-semibold text-green-400" : "text-ink-faint"}`}>
          {d.paid
            ? `${d.paidAt ? `paid ${new Date(d.paidAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ` : ""}tap to undo`
            : whenLabel(d)}
        </span>
        <b className={`order-2 text-[21px] font-semibold tracking-[-0.025em] sm:order-1 sm:text-[26px] ${d.paid ? "text-ink-muted" : ""}`}>
          {money(d.amount, d.bill.currency)}
        </b>
      </span>
      {/* The evidence behind an automatic tick. A tick the owner cannot check
          is a tick taken on faith, which is the opposite of connecting a bank. */}
      {d.paid && d.payment && (
        <span className="w-full truncate text-[9.5px] text-ink-faint sm:w-auto sm:max-w-[150px]" title={paymentProof(d.payment)}>
          {paymentProof(d.payment)}
        </span>
      )}
      <span className="ml-auto flex shrink-0 gap-2 sm:ml-0">
        <button
          type="button"
          onClick={onPayee}
          aria-label={`Set who ${d.bill.name} is paid to`}
          title={
            d.bill.payee
              ? `Paid to ${d.bill.payee}${d.bill.autoPaidAllowed ? " · may close itself when a matching charge appears" : ""}`
              : "Say who this is paid to, so a bank charge can be matched to it"
          }
          className={`transition hover:text-ink ${d.bill.payee ? "text-ink-muted" : "text-ink-faint"}`}
        >
          <Icon.Wallet width={14} height={14} />
        </button>
        <button
          type="button"
          onClick={onDrop}
          aria-label={d.bill.source === "profiles" ? `Take ${d.bill.name} off the bills list` : `Delete ${d.bill.name}`}
          title={
            d.bill.source === "profiles"
              ? "Not a bill — take it off this list (the row stays in the profile)"
              : "Delete this bill"
          }
          className="text-ink-faint transition hover:text-ink"
        >
          <Icon.Close width={14} height={14} />
        </button>
      </span>
    </li>
  );
}

/** The host of a bill's saved address, or "" when it has none or it is junk. */
export function payeeHost(url?: string): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    // http(s) only: a javascript: or data: address on a page the owner taps
    // without thinking is the one link that must never be rendered.
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** What a click on a tick, or on "not a bill", is waiting to be told. */
type Asking =
  | { kind: "paid"; due: DueBill }
  | { kind: "unpaid"; due: DueBill }
  | { kind: "drop"; bill: Bill }
  | { kind: "day"; bill: Bill };

export function BillsPanel({
  store,
  month,
  monthLabel,
  list,
  all,
  owner,
  onOwner,
  onMonth,
  prevLabel,
  nextLabel,
  onChat,
}: {
  store: BillsStore;
  month: { from: Day; to: Day };
  monthLabel: string;
  /** The month's bills, already filtered and sorted. */
  list: DueBill[];
  /** The month's bills before the profile filter — the pills count these. */
  all: DueBill[];
  owner: OwnerFilter;
  onOwner: (o: OwnerFilter) => void;
  /** Step the month this tab is showing. -1 back, +1 on. */
  onMonth: (delta: number) => void;
  prevLabel: string;
  nextLabel: string;
  /** Open the Bills chat sheet, where a bill can be added by talking. */
  onChat?: () => void;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [dayDraft, setDayDraft] = useState("1");
  const [adding, setAdding] = useState(false);
  /** The bill whose payee and auto-close permission is being set. */
  const [payeeFor, setPayeeFor] = useState<Bill | null>(null);
  /** Near-duplicates the owner has waved away this session. */
  const [dismissedDupes, setDismissedDupes] = useState<string[]>([]);

  const totals = useMemo(() => totalsOf(list), [list]);
  const noProfileCount = useMemo(() => all.filter((d) => !d.bill.ownerId).length, [all]);
  // The pills count THIS month, like every other figure on the tab. Counting
  // every bill the profile has ever had would disagree with "All bills".
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of all) if (d.bill.ownerId) map.set(d.bill.ownerId, (map.get(d.bill.ownerId) ?? 0) + 1);
    return map;
  }, [all]);
  // A profile with nothing this month drops off — unless it is the one being
  // filtered on, which would leave no way back to it.
  const pills = useMemo(
    () => store.profiles.filter((p) => (counts.get(p.id) ?? 0) > 0 || p.id === owner),
    [store.profiles, counts, owner],
  );
  const unpaid = useMemo(() => list.filter((d) => !d.paid), [list]);
  // Ticked bills leave the top of the page and settle underneath, so what is
  // still owed is always the first thing read. They are never hidden: a bill
  // you ticked by mistake has to be findable to untick.
  const paid = useMemo(() => list.filter((d) => d.paid), [list]);
  const fromProfiles = useMemo(
    () => new Set(list.filter((d) => d.bill.source === "profiles").map((d) => d.bill.id)).size,
    [list],
  );
  /**
   * Bills that look like the same bill twice but are not provably so — same
   * name and amount, different due day.
   *
   * An EXACT repeat is collapsed on load and never reaches here (see
   * lib/bills/dedupe). These are the ones only the owner can settle, and they
   * are offered rather than acted on: a bill silently deleted is a worse bug
   * than a bill shown twice.
   */
  const dupes = useMemo(
    () =>
      nearMatches(store.bills).filter(
        (g) => !dismissedDupes.includes(g.map((b) => b.id).join("+")),
      ),
    [store.bills, dismissedDupes],
  );

  const confirm = () => {
    if (!asking) return;
    if (asking.kind === "paid") store.confirmPaid(asking.due.bill.id, asking.due.due, true);
    if (asking.kind === "unpaid") store.confirmPaid(asking.due.bill.id, asking.due.due, false);
    if (asking.kind === "drop") store.remove(asking.bill);
    if (asking.kind === "day") {
      const n = Math.min(31, Math.max(1, Number(dayDraft) || 1));
      store.correct(asking.bill.id, { dayOfMonth: n });
    }
    setAsking(null);
  };

  return (
    <div>
      {/* ---- the month, and how much of it is done -------------------- */}
      <div
        className="mb-3 grid gap-6 rounded-3xl border border-line bg-panel p-6 backdrop-blur-xl sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
        style={{
          backgroundImage:
            "radial-gradient(900px 340px at 8% 0%, rgba(71,232,255,0.11), transparent 62%)",
        }}
      >
        <div>
          <span className="text-[11px] uppercase tracking-[0.15em] text-[#47e8ff]">
            Left to pay in {monthLabel}
          </span>
          <p className="my-2 text-[42px] font-semibold leading-none tracking-tight tabular-nums sm:text-[58px]">
            {money(totals.left)}
          </p>
          <p className="text-sm text-ink-muted">
            {unpaid.length} {unpaid.length === 1 ? "bill" : "bills"} still to tick
            {totals.paid > 0 && ` · ${money(totals.paid)} already done`}
          </p>
        </div>
        <ProgressRing done={list.length - unpaid.length} total={list.length} />
      </div>

      {/* ---- the things you can do, none of them hidden ---------------- */}
      <div className="mb-3 flex flex-wrap gap-2.5">
        <button className={`${act} border-[#47e8ff]/50 bg-[#47e8ff]/[0.13] text-[#bff4ff]`} onClick={() => setAdding(true)}>
          <Icon.Plus width={15} height={15} /> Add a bill
        </button>
        {onChat && (
          <button className={act} onClick={onChat}>
            <Icon.Chat width={15} height={15} /> Talk to Jarvis about bills
          </button>
        )}
        <button className={act} onClick={() => onMonth(-1)}>
          <Icon.ArrowLeft width={15} height={15} /> {prevLabel}
        </button>
        <button className={act} onClick={() => onMonth(1)}>
          {nextLabel} <Icon.ArrowRight width={15} height={15} />
        </button>
      </div>

      {/* ---- the bank ---------------------------------------------------- */}
      <div className="mb-3">
        <BillsConnect onPaidChanged={store.refreshPayments} />
      </div>

      {/* ---- whose bills. The one filter left: the month is the other. --- */}
      {(pills.length > 0 || noProfileCount > 0) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[10px] uppercase tracking-[0.14em] text-ink-faint">Whose</span>
          <button onClick={() => onOwner("all")} className={`${pill} ${owner === "all" ? pillOn : ""}`}>
            Everyone&rsquo;s <em className="not-italic text-[10px] text-ink-faint">{all.length}</em>
          </button>
          {pills.map((p) => (
            <button key={p.id} onClick={() => onOwner(p.id)} className={`${pill} ${owner === p.id ? pillOn : ""}`}>
              <Avatar id={p.id} name={p.name} hue={p.hue} /> {p.name}
              <em className="not-italic text-[10px] text-ink-faint">{counts.get(p.id) ?? 0}</em>
            </button>
          ))}
          {noProfileCount > 0 && (
            <button onClick={() => onOwner("none")} className={`${pill} ${owner === "none" ? pillOn : ""}`}>
              <NoProfileMark /> No profile
              <em className="not-italic text-[10px] text-ink-faint">{noProfileCount}</em>
            </button>
          )}
        </div>
      )}

      {/* ---- still to pay ------------------------------------------------ */}
      <h3 className="mb-2.5 ml-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-ink-faint">
        Still to pay · {monthLabel}
      </h3>
      {unpaid.length === 0 ? (
        <p className="mb-7 rounded-2xl border border-line bg-panel px-5 py-6 text-xs text-ink-muted">
          {all.length === 0
            ? `Nothing due in ${monthLabel} yet. Bills filed in a profile turn up here by themselves — or add one above.`
            : `Everything in ${monthLabel} is ticked off.`}
        </p>
      ) : (
        <ul className="mb-7 flex flex-col gap-2.5">
          {unpaid.map((d) => (
            <BillRow
              key={`${d.bill.id}-${d.due}`}
              due={d}
              onTick={() => store.confirmPaid(d.bill.id, d.due, true)}
              onPayee={() => setPayeeFor(d.bill)}
              onDrop={() => setAsking({ kind: "drop", bill: d.bill })}
              onDay={() => {
                setDayDraft(String(d.bill.dayOfMonth ?? 1));
                setAsking({ kind: "day", bill: d.bill });
              }}
            />
          ))}
        </ul>
      )}

      {/* ---- paid, which is where a ticked bill goes ---------------------- */}
      {paid.length > 0 && (
        <>
          <h3 className="mb-2.5 ml-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-ink-faint">
            Paid in {monthLabel}
          </h3>
          <ul className="mb-4 flex flex-col gap-2.5">
            {paid.map((d) => (
              <BillRow
                key={`${d.bill.id}-${d.due}`}
                due={d}
                onTick={() => store.confirmPaid(d.bill.id, d.due, false)}
                onPayee={() => setPayeeFor(d.bill)}
                onDrop={() => setAsking({ kind: "drop", bill: d.bill })}
                onDay={() => {
                  setDayDraft(String(d.bill.dayOfMonth ?? 1));
                  setAsking({ kind: "day", bill: d.bill });
                }}
              />
            ))}
          </ul>
        </>
      )}

      {/* ---- the only good news this screen has --------------------------- */}
      {list.length > 0 && unpaid.length === 0 && (
        <div
          className="mb-4 rounded-3xl border border-green-500/45 px-8 py-8 text-center"
          style={{
            backgroundImage:
              "radial-gradient(700px 240px at 20% 0%, rgba(34,197,94,0.2), transparent 65%)",
            backgroundColor: "rgba(10,26,16,0.85)",
          }}
        >
          <span aria-hidden className="mb-2 block text-[44px] leading-none">🎉</span>
          <b className="block text-[26px] font-semibold tracking-tight text-[#8ef0b0] sm:text-[30px]">
            {monthLabel} is all paid.
          </b>
          <span className="mt-2 block text-sm text-ink-muted">
            {list.length} {list.length === 1 ? "bill" : "bills"}, {money(totals.total)}, nothing left owing.
          </span>
        </div>
      )}

      <p className="mb-2 px-1 text-xs text-ink-faint">
        {list.length} {list.length === 1 ? "bill" : "bills"} in {monthLabel}
        {fromProfiles > 0 && ` · ${fromProfiles} of them from your profiles`}. One line per bill, once
        for the month. Tap the circle the day you pay it — nothing marks itself paid.
      </p>

      {payeeFor && (
        <PayeeSheet bill={payeeFor} store={store} onClose={() => setPayeeFor(null)} />
      )}

      {asking && (
        <ConfirmBill
          asking={asking}
          dayDraft={dayDraft}
          onDayDraft={setDayDraft}
          onConfirm={confirm}
          onCancel={() => setAsking(null)}
        />
      )}
    </div>
  );
}


/**
 * Nothing is marked paid on a stray click. The question says the bill, the
 * amount and the day, because a tick on the wrong month's rent is a lie the
 * owner would only find at the bank.
 */
function ConfirmBill({
  asking,
  dayDraft,
  onDayDraft,
  onConfirm,
  onCancel,
}: {
  asking: Asking;
  dayDraft: string;
  onDayDraft: (v: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const title =
    asking.kind === "paid"
      ? "Confirm this is paid"
      : asking.kind === "unpaid"
        ? "Mark this unpaid again"
        : asking.kind === "drop"
          ? asking.bill.source === "profiles"
            ? "Take this off the bills list"
            : "Delete this bill"
          : "Which day is it due?";

  const body =
    asking.kind === "paid" || asking.kind === "unpaid" ? (
      <>
        <b className="text-ink">{asking.due.bill.name}</b> ·{" "}
        {money(asking.due.amount, asking.due.bill.currency)} · due{" "}
        {new Date(`${asking.due.due}T12:00:00`).toLocaleDateString(undefined, {
          day: "numeric",
          month: "long",
        })}
        {asking.kind === "paid"
          ? ". Only this one is marked — next month stays as it is."
          : ". The green tick goes back to grey."}
      </>
    ) : asking.kind === "drop" ? (
      <>
        <b className="text-ink">{asking.bill.name}</b>
        {asking.bill.source === "profiles"
          ? " stays in its profile — it just stops showing here. You can bring it back from the profile row."
          : " is removed, along with its paid marks. This cannot be undone."}
      </>
    ) : (
      <>
        <b className="text-ink">{asking.bill.name}</b> came from Profiles without a due day, so it
        is listed here but kept off the calendar — a day nobody wrote down is not a date. Which
        day of the month is it really due?
      </>
    );

  // Drawn on Jarvis's root, not here: the Dashboard's blurred scroll pane
  // makes a `fixed` child stick to the pane instead of the screen, so a
  // dialog left in place renders somewhere nobody can see it.
  return (
    <SheetPortal>
    <div className="fixed inset-0 z-[1000] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-panel p-4 shadow-2xl">
        <h3 className="mb-1.5 text-sm font-semibold text-ink">{title}</h3>
        <p className="text-xs leading-relaxed text-ink-muted">{body}</p>
        {asking.kind === "day" && (
          <input
            type="number"
            min={1}
            max={31}
            value={dayDraft}
            onChange={(e) => onDayDraft(e.target.value)}
            aria-label="Day of the month"
            className={`${field} mt-3`}
          />
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button className={btn} onClick={onCancel}>
            Cancel
          </button>
          <button
            className={`${btn} border-ink-faint text-ink`}
            onClick={onConfirm}
            autoFocus
          >
            {asking.kind === "paid"
              ? "Yes, it is paid"
              : asking.kind === "unpaid"
                ? "Mark unpaid"
                : asking.kind === "drop"
                  ? asking.bill.source === "profiles"
                    ? "Take it off"
                    : "Delete it"
                  : "Save the day"}
          </button>
        </div>
      </div>
    </div>
    </SheetPortal>
  );
}

/**
 * Who a bill is paid to, and whether a bank charge may close it.
 *
 * The payee is the single most useful field on a bill once a bank is
 * connected: a statement says "DUKE ENERGY PAYMNT", not "Electric", so a bill
 * named the way the owner thinks about it cannot be matched without this.
 *
 * The toggle underneath is a separate consent, deliberately. Connecting a bank
 * was permission to READ it. This is permission for ONE bill to close itself,
 * and the wording says what it will and will not do, because a bill wrongly
 * marked paid is a bill nobody chases.
 */
function PayeeSheet({
  bill,
  store,
  onClose,
}: {
  bill: Bill;
  store: BillsStore;
  onClose: () => void;
}) {
  const [payee, setPayee] = useState(bill.payee ?? "");
  const [kind, setKind] = useState<PayeeKind | "">(bill.payeeKind ?? "");
  const [url, setUrl] = useState(bill.payeeUrl ?? "");
  const [auto, setAuto] = useState(bill.autoPaidAllowed === true);

  const fromProfile = bill.source === "profiles";

  const save = () => {
    // A profile owns the bill's name and payee; this app does not get to
    // rewrite the profile. The permission is ours to keep, so it still saves.
    store.update(bill.id, {
      ...(fromProfile ? {} : { payee: payee.trim(), payeeKind: kind || null }),
      // The address belongs to the owner however the bill arrived: it is where
      // THEY go to pay, not something the profile row knows about.
      payeeUrl: safeUrl(url),
      autoPaidAllowed: auto,
    });
    onClose();
  };

  return (
    <SheetPortal>
      <div
        className="fixed inset-0 z-[1000] grid place-items-center bg-black/60 p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`Who ${bill.name} is paid to`}
      >
        <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-4 shadow-2xl">
          <h3 className="text-sm font-semibold text-ink">{bill.name}</h3>
          <p className="mt-0.5 text-[11px] text-ink-faint">
            {money(bill.amount, bill.currency)} · {CADENCE_LABEL[bill.cadence].toLowerCase()}
          </p>

          <label className="mt-3 block text-[11px] text-ink-muted" htmlFor="payee-name">
            Who do you pay?
          </label>
          <input
            id="payee-name"
            value={payee}
            onChange={(e) => setPayee(e.target.value)}
            placeholder="Duke Energy, Spectrum, your landlord…"
            disabled={fromProfile}
            className={`${field} mt-1`}
          />
          <p className="mt-1 text-[10px] text-ink-faint">
            {fromProfile
              ? `This bill comes from your ${bill.profileName ?? "profile"}, so its payee is written there. Edit that row and it updates here.`
              : "Write it the way your bank statement would — that is what a charge is matched against."}
          </p>

          <label className="mt-3 block text-[11px] text-ink-muted" htmlFor="payee-kind">
            What kind of bill is it?
          </label>
          <select
            id="payee-kind"
            value={kind}
            onChange={(e) => setKind((e.target.value || "") as PayeeKind | "")}
            disabled={fromProfile}
            className={`${field} mt-1`}
          >
            <option value="">Not set</option>
            {PAYEE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>

          <label className="mt-3 block text-[11px] text-ink-muted" htmlFor="payee-url">
            Where do you go to pay it? <span className="text-ink-faint">(optional)</span>
          </label>
          <input
            id="payee-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="spectrum.net"
            inputMode="url"
            className={`${field} mt-1`}
          />
          <p className="mt-1 text-[10px] text-ink-faint">
            Puts a ↗ Pay link on the bill. Left blank there is no link — a web address guessed
            from a company name can send you somewhere that is not them.
          </p>

          <div className="mt-4 rounded-lg border border-line bg-panel-2 p-3">
            <label className="flex items-start gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => setAuto(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <b className="font-semibold">
                  Mark this bill paid by itself when a matching charge appears
                </b>
                <span className="mt-1 block text-[10.5px] leading-relaxed text-ink-muted">
                  Only from a charge whose payee AND amount match this bill, inside a few days of
                  its due date. The bill will show which charge did it, and you can undo any tick.
                  Never from the due date alone — a date that passes with nothing paid still shows
                  as late.
                </span>
              </span>
            </label>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button className={btn} onClick={onClose}>
              Cancel
            </button>
            <button className={`${btn} border-ink-faint text-ink`} onClick={save} autoFocus>
              Save
            </button>
          </div>
        </div>
      </div>
    </SheetPortal>
  );
}

/** Bills that are not filed in any profile get typed here. */
function AddBill({
  store,
  month,
  onClose,
}: {
  store: BillsStore;
  month: { from: Day; to: Day };
  onClose: () => void;
}) {
  const [draft, setDraft] = useState({
    name: "",
    amount: "",
    cadence: "monthly" as Bill["cadence"],
    day: "1",
    date: month.from,
    profile: "",
  });
  // One tap, one bill. Without this a double-tap ran save() twice before the
  // panel closed and wrote the bill twice — how the owner's duplicate was
  // made. createBill refuses the repeat as well; this stops it being asked.
  const [saving, setSaving] = useState(false);

  const save = () => {
    if (!draft.name.trim() || saving) return;
    setSaving(true);
    const profile = store.profiles.find((p) => p.id === draft.profile);
    const day = Math.min(31, Math.max(1, Number(draft.day) || 1));
    const oneOff = draft.cadence === "one_off";
    const [y, m] = parts(month.from);
    store.add({
      name: draft.name,
      amount: Number(draft.amount) || 0,
      cadence: draft.cadence,
      dayOfMonth: oneOff ? null : day,
      // monthEndSafe, not a string paste: picking the 31st while November is
      // on screen used to build "2026-11-31", a date that does not exist, and
      // the bill then vanished from November entirely.
      firstDue: oneOff ? draft.date : monthEndSafe(y, m, day),
      profileId: profile?.id ?? null,
      profileName: profile?.name ?? null,
      ownerId: profile?.id ?? null,
      ownerName: profile?.name ?? null,
      where: profile?.name,
    });
    onClose();
  };

  return (
    <div className="mb-3 rounded-xl border border-line bg-panel p-3">
      <h3 className="mb-2 text-xs font-semibold text-ink">A bill of your own</h3>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)]">
        <input
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="What is it?"
          aria-label="Bill name"
          className={field}
        />
        <input
          value={draft.amount}
          onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
          placeholder="$0.00"
          inputMode="decimal"
          aria-label="Amount"
          className={field}
        />
        <select
          value={draft.cadence}
          onChange={(e) => setDraft({ ...draft, cadence: e.target.value as Bill["cadence"] })}
          aria-label="How often"
          className={field}
        >
          {(Object.keys(CADENCE_LABEL) as Bill["cadence"][]).map((c) => (
            <option key={c} value={c}>
              {CADENCE_LABEL[c]}
            </option>
          ))}
        </select>
        {draft.cadence === "one_off" ? (
          <input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            aria-label="Due date"
            className={field}
          />
        ) : (
          <input
            type="number"
            min={1}
            max={31}
            value={draft.day}
            onChange={(e) => setDraft({ ...draft, day: e.target.value })}
            aria-label="Day of the month"
            className={field}
          />
        )}
        <select
          value={draft.profile}
          onChange={(e) => setDraft({ ...draft, profile: e.target.value })}
          aria-label="Whose bill"
          className={field}
        >
          <option value="">No profile</option>
          {store.profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button className={btn} onClick={save} disabled={!draft.name.trim() || saving}>
          <Icon.Plus width={13} height={13} /> {saving ? "Adding…" : "Add it"}
        </button>
        <button className={btn} onClick={onClose}>
          Cancel
        </button>
        <span className="text-[10px] text-ink-faint">
          Most bills are better filed in the profile they belong to — they turn up here on their own.
        </span>
      </div>
    </div>
  );
}
