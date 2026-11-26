"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons";
import { backupConfigured, explainDriveFailure, folderUrl } from "@/lib/dashboard/driveBackup/driveApi";
import { runBackup, type BackupProgress, type BackupSummary } from "@/lib/dashboard/driveBackup/run";
import {
  getDriveBackupSettings,
  saveDriveBackupSettings,
  type DriveBackupSettings,
} from "@/lib/dashboard/driveBackup/settings";
import { driveTokenLive, ensureLibraries } from "@/lib/recall/drive";
import { afterBackup, getAccounts, restoreActiveAccount } from "@/lib/dashboard/driveBackup/accounts";
import { DriveBackupDashboard } from "./DriveBackupDashboard";
import { updateItem } from "@/lib/recall/store";
import { runOffload, storageUse, type StorageUse } from "@/lib/dashboard/driveBackup/offload";
import { offloadTotals } from "@/lib/dashboard/driveBackup/offloadLog";
import type { RecallData } from "@/lib/recall/types";

// ---------------------------------------------------------------------------
// Back the Folders tab up to Google Drive.
//
// "Automatic" has an honest limit, stated in the card rather than hidden: a web
// page can only back up while it is open, and it will not open Google's consent
// window by itself — a pop-up with no click behind it is blocked by browsers,
// and would look like the app misbehaving. So automatic runs happen only while
// an approval from this visit is still valid; otherwise the card asks for one
// tap instead of failing quietly.
// ---------------------------------------------------------------------------

/** Wait after the last change, so a burst of edits becomes one backup. */
const AUTO_DELAY_MS = 90_000;

function ago(iso: string): string {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours} h ago` : new Date(iso).toLocaleDateString();
}

/** Bytes as something a person reads: "812 MB", "1.4 GB". */
export function mb(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const megs = bytes / (1024 * 1024);
  return megs < 1024 ? `${Math.round(megs)} MB` : `${(megs / 1024).toFixed(1)} GB`;
}

export function DriveBackupCard({
  data,
  onToast,
  onStoreChanged,
  variant = "card",
}: {
  data: RecallData;
  onToast: (msg: string) => void;
  /**
   * Freeing space rewrites the attachments it moved, so the screen showing
   * them has to re-read the store. Without this the gallery keeps thinking it
   * holds originals it no longer has.
   */
  onStoreChanged?: () => void;
  /**
   * "chip": a quiet status chip for a toolbar (Folders, Nov 2026 — picked from
   * three mockups). The full card opens under it; auto-backup keeps running
   * because this component stays mounted either way.
   */
  variant?: "card" | "chip";
}) {
  const [panel, setPanel] = useState(false);
  // The saved settings are read in an effect, not here: this runs on the
  // server too, where there is no localStorage to read them from.
  const [settings, setSettings] = useState<DriveBackupSettings>(() => ({
    linked: false,
    auto: true,
    rootId: null,
    last: null,
    offload: true,
    offloadStartAt: 0.6,
    offloadStopAt: 0.4,
  }));
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const [dashboard, setDashboard] = useState(false);
  const [target, setTargetEmail] = useState<string | null>(null);
  /** What this browser is using, so the card can say so before it is a problem. */
  const [use, setUse] = useState<StorageUse | null>(null);
  const [freeing, setFreeing] = useState(false);

  useEffect(() => {
    void storageUse().then(setUse);
    setSettings(getDriveBackupSettings());
    // Back up into the account picked on the Backups dashboard (synced).
    restoreActiveAccount();
    setTargetEmail(getAccounts().target);
  }, []);

  // Load Google's sign-in script as soon as the card appears. Browsers only let
  // a page open a pop-up close behind a click; loading the script inside the
  // click spends that window on a download, and the sign-in window gets blocked.
  useEffect(() => {
    if (backupConfigured()) void ensureLibraries().catch(() => undefined);
  }, []);

  // Anything that would change what is on Drive: items edited, added or moved,
  // folders added, renamed or moved.
  const signature = useMemo(() => {
    const newest = data.items.reduce((m, i) => (i.updatedAt > m ? i.updatedAt : m), "");
    const shape = data.folders.map((f) => `${f.id}:${f.name}:${f.parentId}`).join("|");
    return `${data.items.length}/${newest}/${shape}`;
  }, [data]);

  const newestChange = useMemo(
    () => data.items.reduce((m, i) => (i.updatedAt > m ? i.updatedAt : m), ""),
    [data.items],
  );
  const behind = Boolean(settings.last && newestChange > settings.last.finishedAt);

  const backUp = useCallback(
    async (silent: boolean) => {
      if (running.current) return;
      running.current = true;
      setError(null);
      try {
        const summary: BackupSummary = await runBackup(data.folders, data.items, setProgress);
        setSettings(saveDriveBackupSettings({ linked: true, rootId: summary.rootId, last: summary }));
        // File the run under its Google account and re-read that account's
        // real storage + inventory for the Backups dashboard.
        void afterBackup(summary)
          .then((s) => setTargetEmail(s.target))
          .catch(() => undefined);
        // ----- and only now, free space -------------------------------------
        // After the upload, never instead of it: offloading reads what DRIVE
        // holds, so it can only ever delete a file the backup just confirmed.
        // See lib/dashboard/driveBackup/offload.ts.
        let freedNote = "";
        if (settings.offload) {
          const off = await runOffload(data.folders, data.items, {
            startAt: settings.offloadStartAt,
            stopAt: settings.offloadStopAt,
            account: target ?? undefined,
          });
          for (const item of off.items) updateItem(item.id, { attachment: item.attachment });
          if (off.items.length) onStoreChanged?.();
          if (off.freed) freedNote = `${off.freed} moved to Drive only (${mb(off.bytes)} freed)`;
        }
        setUse(await storageUse());

        if (!silent || freedNote) {
          const bits = [`${summary.created} added`, `${summary.updated} updated`];
          if (summary.unchanged) bits.push(`${summary.unchanged} already backed up`);
          if (summary.failed.length) bits.push(`${summary.failed.length} failed`);
          if (freedNote) bits.push(freedNote);
          onToast(`Google Drive: ${bits.join(" · ")}`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Backup failed";
        setError(explainDriveFailure(msg));
      } finally {
        setProgress(null);
        running.current = false;
      }
    },
    [data.folders, data.items, onToast, onStoreChanged, settings.offload, settings.offloadStartAt,
     settings.offloadStopAt, target],
  );

  // Read straight from the ledger, so the card and the log can never
  // disagree about how much has left this device.
  const totals = offloadTotals();
  const tokenLive = driveTokenLive();
  const autoCanRun = settings.linked && settings.auto && tokenLive;

  useEffect(() => {
    if (!autoCanRun) return;
    const t = setTimeout(() => void backUp(true), AUTO_DELAY_MS);
    return () => clearTimeout(t);
    // Re-armed on every change; the timer only fires once edits settle.
  }, [signature, autoCanRun, backUp]);

  const setupNote = (
      <div className="mb-3 flex items-start gap-2.5 rounded-2xl border border-dashed border-line bg-panel/40 p-3">
        <Icon.Upload width={16} height={16} className="mt-0.5 shrink-0 text-ink-faint" />
        <div>
          <p className="text-[12px] font-semibold text-ink">Back up to Google Drive</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
            Needs a one-time Google setup: add <code className="text-[10px]">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code>{" "}
            to your site settings and redeploy. Then this becomes a Back up now button.
          </p>
        </div>
      </div>
  );

  const last = settings.last;

  const full = (
    <div className="mb-3 rounded-2xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/15 text-brand">
          <Icon.Upload width={16} height={16} />
        </span>
        <div className="mr-auto min-w-0">
          <p className="text-[12.5px] font-semibold text-ink">Google Drive backup</p>
          <p className="text-[11px] text-ink-muted">
            {progress
              ? progress.stage === "scanning"
                ? "Checking what is already on Drive…"
                : `Backing up ${progress.done + 1} of ${progress.total}${progress.current ? ` — ${progress.current}` : ""}`
              : last
                ? `Last backed up ${ago(last.finishedAt)}${behind ? " · new changes since" : ""}`
                : "Not backed up yet · saves to “Ultimate Assistant OS” in your Drive"}
            {target && !progress ? ` · ${target}` : ""}
          </p>
        </div>
        <button
          onClick={() => setDashboard(true)}
          className="inline-flex items-center gap-1 rounded-xl border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink"
        >
          <Icon.Server width={12} height={12} /> Accounts &amp; storage
        </button>
        {settings.rootId && (
          <a
            href={folderUrl(settings.rootId)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-xl border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink"
          >
            <Icon.Launch width={12} height={12} /> Open in Drive
          </a>
        )}
        <button
          onClick={() => void backUp(false)}
          disabled={Boolean(progress)}
          className="rounded-xl bg-brand px-3 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-brand-2 disabled:opacity-50"
        >
          {progress ? "Backing up…" : settings.linked ? "Back up now" : "Link Google Drive"}
        </button>
      </div>

      {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}

      {last && !progress && (
        <p className="mt-2 text-[11px] text-ink-muted">
          {last.created} added · {last.updated} updated · {last.moved} moved · {last.unchanged} already backed up
          {last.failed.length > 0 && (
            <span className="text-red-400"> · {last.failed.length} failed ({last.failed[0].name}: {last.failed[0].error})</span>
          )}
        </p>
      )}
      {last && last.notOnThisDevice.length > 0 && !progress && (
        <p className="mt-1 text-[10.5px] text-amber-300">
          {last.notOnThisDevice.length} photo{last.notOnThisDevice.length === 1 ? " is" : "s are"} stored on another
          device — back up from that device to include {last.notOnThisDevice.length === 1 ? "it" : "them"}.
        </p>
      )}

      {settings.linked && (
        <label className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-muted">
          <input
            type="checkbox"
            checked={settings.auto}
            onChange={(e) => setSettings(saveDriveBackupSettings({ auto: e.target.checked }))}
          />
          Back up automatically while Dashboard is open
          {settings.auto && !tokenLive && (
            <span className="text-amber-300"> — paused until you tap Back up now (Google needs a fresh OK)</span>
          )}
        </label>
      )}
      {/* ----- this device's storage --------------------------------------
          The number that used to only be visible as a crash. A backup that
          only ever ADDS is what filled this browser up; the line below is the
          promise that it now also takes things away. */}
      {settings.linked && use && use.quota > 0 && (
        <div className="mt-3 rounded-xl border border-line bg-canvas/60 p-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold text-ink">This device</span>
            <span className="text-[10.5px] text-ink-muted">
              {mb(use.usage)} of {mb(use.quota)} used
            </span>
          </div>
          <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-panel-2" role="img"
               aria-label={`${Math.round(use.ratio * 100)}% of this browser's storage used`}>
            <span
              className={
                "h-full rounded-full " +
                (use.ratio >= settings.offloadStartAt ? "bg-amber-400" : "bg-emerald-400")
              }
              style={{ width: `${Math.min(100, Math.round(use.ratio * 100))}%` }}
            />
          </div>
          <label className="mt-2 flex items-start gap-1.5 text-[11px] text-ink-muted">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={settings.offload}
              onChange={(e) => setSettings(saveDriveBackupSettings({ offload: e.target.checked }))}
            />
            <span>
              Keep this device from filling up — once it passes{" "}
              {Math.round(settings.offloadStartAt * 100)}% full, originals Drive is confirmed to hold are
              removed from here, biggest first. The thumbnail, the album and the link stay, and opening one
              fetches it back from Drive.
            </span>
          </label>
          <div className="mt-2 flex items-center gap-2">
            <button
              onClick={async () => {
                if (freeing) return;
                setFreeing(true);
                try {
                  // A quarter of the quota, now, whatever the meter says.
                  const off = await runOffload(data.folders, data.items, {
                    force: Math.max(1, Math.round(use.quota * 0.25)),
                    account: target ?? undefined,
                  });
                  for (const item of off.items) updateItem(item.id, { attachment: item.attachment });
                  if (off.items.length) onStoreChanged?.();
                  setUse(await storageUse());
                  onToast(
                    off.freed
                      ? `${off.freed} moved to Drive only — ${mb(off.bytes)} freed on this device`
                      : "Nothing could be freed yet — back up first, so Drive has a confirmed copy",
                  );
                } catch (err) {
                  setError(explainDriveFailure(err instanceof Error ? err.message : "Could not free space"));
                } finally {
                  setFreeing(false);
                }
              }}
              disabled={freeing || !tokenLive}
              className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink disabled:opacity-50"
            >
              {freeing ? "Freeing space…" : "Free up space now"}
            </button>
            {totals.freed > 0 && (
              <span className="text-[10.5px] text-ink-faint">
                {totals.freed} file{totals.freed === 1 ? "" : "s"} · {mb(totals.bytes)} moved to Drive so far
              </span>
            )}
          </div>
        </div>
      )}

      <p className="mt-1 text-[10px] text-ink-faint">
        Backs up your folders and photo albums. Deleting something here never deletes it from Drive, and saved
        passwords are never uploaded.
      </p>
    </div>
  );

  const modal = dashboard && <DriveBackupDashboard data={data} onClose={() => setDashboard(false)} />;
  if (variant === "card") {
    return (
      <>
        {backupConfigured() ? full : setupNote}
        {modal}
      </>
    );
  }

  // ----- chip ---------------------------------------------------------------
  const failed = (last?.failed.length ?? 0) > 0;
  const tone = !backupConfigured()
    ? "bg-ink-faint"
    : progress
      ? "bg-sky-400 animate-pulse"
      : error || failed
        ? "bg-red-400"
        : !last || behind
          ? "bg-amber-400"
          : "bg-emerald-400";
  const words = !backupConfigured()
    ? "Drive · set up"
    : progress
      ? progress.stage === "scanning"
        ? "Drive · checking…"
        : `Drive · ${progress.done + 1}/${progress.total}`
      : error
        ? "Drive · backup failed"
        : last
          ? `Drive · ${failed ? `${last.failed.length} failed` : behind ? "changes not backed up" : `backed up ${ago(last.finishedAt)}`}`
          : "Drive · not backed up yet";
  return (
    <div className="relative shrink-0">
      <button
        onClick={() => setPanel((v) => !v)}
        aria-expanded={panel}
        title={target ? `Google Drive backup · ${target}` : "Google Drive backup"}
        className={
          "inline-flex h-[34px] items-center gap-2 rounded-xl border px-2.5 text-[11px] transition " +
          (panel ? "border-brand/50 bg-brand/10 text-ink" : "border-line bg-canvas text-ink-muted hover:text-ink")
        }
      >
        <span className={"h-1.5 w-1.5 shrink-0 rounded-full " + tone} />
        <span className="hidden max-w-[190px] truncate md:inline">{words}</span>
        <Icon.Upload width={13} height={13} className="md:hidden" />
      </button>
      {panel && (
        <>
          <button className="fixed inset-0 z-40 cursor-default" aria-label="Close backup panel" onClick={() => setPanel(false)} />
          <div className="absolute right-0 top-full z-50 mt-2 w-[min(440px,calc(100vw-24px))] rounded-2xl bg-[#0a0b0f] shadow-2xl ring-1 ring-black/40 [&>div]:mb-0">
            {backupConfigured() ? full : setupNote}
          </div>
        </>
      )}
      {modal}
    </div>
  );
}
