// The night round. No Drive or database of its own: both are handed in, so the
// whole round can be run against a stand-in. It works in small steps and writes
// down where it got to, so a tick that runs out of time is carried on by the next.
//
// It never deletes an original: the one place bytes are let go is a phone photo
// waiting on the site, and only after Drive's copy has been compared and matched.

import type { Repo } from "../server/repo";
import type { CaretakerActionRow, CaretakerRunRow, CaretakerView, DriveRow, FileRow, LocationRow } from "../types";

export const MISSED_AFTER = 26 * 3_600_000;
const DUE_AFTER = 20 * 3_600_000;
const DAY = 86_400_000;

export interface CareDeps {
  repo(userId: string): Repo;
  now(): number;
  drive: {
    renew(driveId: string): Promise<DriveRow>;
    verify(locationId: string): Promise<LocationRow>;
    restore(loc: LocationRow): Promise<LocationRow>;
    /** Send bytes held on the server. "verified" only after size and checksum match. */
    send(userId: string, file: FileRow, bytes: Uint8Array): Promise<"verified" | "no_room" | "failed">;
  };
  /** Photos the iPhone Shortcut left waiting on the site. */
  inbox: {
    has(userId: string, deviceRef: string): Promise<boolean>;
    take(userId: string, deviceRef: string): Promise<{ id: string; bytes: Uint8Array } | null>;
    done(userId: string, entryId: string): Promise<void>;
  };
  deletePreview(objectKey: string): Promise<void>;
  report(err: unknown, where: string): Promise<void>;
}

const STEPS = ["drives", "transit", "ledger", "bin", "tidy"] as const;
type Step = (typeof STEPS)[number];
interface Cursor { step: Step; after: string }

const iso = (ms: number) => new Date(ms).toISOString();

async function log(deps: CareDeps, db: Repo, run: CaretakerRunRow, action: string, result: CaretakerActionRow["result"], detail: string, about: { media_id?: string; drive_id?: string } = {}) {
  await db.insert("media_caretaker_actions", [{ run_id: run.id, action, result, detail, ...about, created_at: iso(deps.now()) }]);
}

/** Has a day gone by with no finished round? Logged once, however often it is asked. */
export async function noticeMissed(deps: CareDeps, userId: string): Promise<boolean> {
  const db = deps.repo(userId);
  if ((await db.get("media_accounts", {}))?.caretaker_on === false) return false;
  const [drive] = await db.list("media_drives", { state: { neq: "disconnected" } }, { order: "created_at", limit: 1 });
  if (!drive) return false;
  const runs = await db.list("media_caretaker_runs", {}, { order: "started_at", desc: true, limit: 30 });
  const last = runs.find((r) => r.state === "ok" || r.state === "attention");
  const since = last?.finished_at ?? drive.created_at;
  if (deps.now() - Date.parse(since) <= MISSED_AFTER) return false;
  if (!(await db.count("media_caretaker_actions", { action: "missed", created_at: { gte: since } }))) {
    const run = runs[0] ?? (await db.insert("media_caretaker_runs", [{ started_at: iso(deps.now()), finished_at: iso(deps.now()), state: "failed", summary: "No round has run yet." }]))[0];
    await log(deps, db, run, "missed", "problem", "The night shift missed a round. Run it now, or it tries again within the hour.");
    await deps.report(new Error("The caretaker has not finished a round for 26 hours"), "images-videos/caretaker/missed");
  }
  return true;
}

async function runToWorkOn(deps: CareDeps, db: Repo, force: boolean): Promise<CaretakerRunRow | null> {
  const runs = await db.list("media_caretaker_runs", {}, { order: "started_at", desc: true, limit: 10 });
  const running = runs.find((r) => r.state === "running");
  if (running) {
    if (deps.now() - Date.parse(running.started_at) < DAY) return running;
    await db.update("media_caretaker_runs", { id: running.id }, { state: "failed", finished_at: iso(deps.now()), summary: "Stopped part way." });
  }
  if (!force) {
    const good = runs.find((r) => r.state === "ok" || r.state === "attention");
    if (good && deps.now() - Date.parse(good.started_at) < DUE_AFTER) return null;
    // A round that just broke waits for the next hour, not the next second.
    const broke = runs[0]?.state === "failed" && runs[0].finished_at && deps.now() - Date.parse(runs[0].finished_at) < 50 * 60_000;
    if (broke && runs[0].summary === "Something broke part way.") return null;
  }
  return (await db.insert("media_caretaker_runs", [{ started_at: iso(deps.now()), state: "running", cursor: { step: "drives", after: "" } }]))[0];
}

type Step_ = (deps: CareDeps, db: Repo, userId: string, run: CaretakerRunRow, after: string, stop: () => boolean) => Promise<string | null>;

/** Each step returns null when finished, or the id it got to when time ran out. */
const steps: Record<Step, Step_> = {
  async drives(deps, db, _userId, run, after, stop) {
    const drives = (await db.list("media_drives", { state: { neq: "disconnected" } })).filter((d) => d.id > after).sort((a, b) => a.id.localeCompare(b.id));
    for (const d of drives) {
      if (stop()) return after;
      const name = d.label || d.email;
      try {
        const now = await deps.drive.renew(d.id);
        if (now.state === "full" && d.state !== "full") await log(deps, db, run, "drive_full", "problem", `${name} is full. New files go to the next Drive.`, { drive_id: d.id });
      } catch (e) {
        const fresh = await db.get("media_drives", { id: d.id });
        run.problems++;
        // One notice when the sign-in goes, not one every night.
        if (fresh?.state === "needs_signin") {
          if (d.state !== "needs_signin") await log(deps, db, run, "needs_signin", "problem", `Sign in to ${name} again. Its files are still there.`, { drive_id: d.id });
        } else {
          await deps.report(e, "images-videos/caretaker/drive");
          await log(deps, db, run, "drive_unreachable", "problem", `Couldn't reach ${name} tonight.`, { drive_id: d.id });
        }
      }
      after = d.id;
    }
    return null;
  },

  async transit(deps, db, userId, run, after, stop) {
    const files = (await db.list("media_files", { source: "phone", approved_at: { not: null }, trashed_at: null })).filter((f) => f.id > after && f.device_ref).sort((a, b) => a.id.localeCompare(b.id));
    for (const f of files) {
      if (stop()) return after;
      after = f.id;
      const home = await db.get("media_locations", { media_id: f.id, role: "original", state: { neq: "superseded" } });
      if (home && home.state !== "missing") continue;
      try {
        const waiting = await deps.inbox.take(userId, f.device_ref!);
        if (!waiting) continue;
        const outcome = await deps.drive.send(userId, f, waiting.bytes);
        if (outcome === "verified") {
          // Drive's copy has been compared: only now does the waiting copy go.
          await deps.inbox.done(userId, waiting.id);
          await db.update("media_jobs", { media_id: f.id, kind: "transit_to_drive", state: { in: ["queued", "leased"] } }, { state: "done" });
          await log(deps, db, run, "sent", "ok", `${f.name} is in Drive now.`, { media_id: f.id });
        } else {
          run.problems++;
          await log(deps, db, run, "send_failed", "problem", outcome === "no_room" ? `No Drive has room for ${f.name}. Add a Drive.` : `${f.name} didn't reach Drive. It is still kept here and will be tried again.`, { media_id: f.id });
        }
      } catch (e) {
        run.problems++;
        await deps.report(e, "images-videos/caretaker/send");
        await log(deps, db, run, "send_failed", "problem", `${f.name} didn't reach Drive. It is still kept here and will be tried again.`, { media_id: f.id });
      }
    }
    return null;
  },

  async ledger(deps, db, userId, run, after, stop) {
    for (;;) {
      // Never-checked first, then the longest unchecked. Each check stamps the row, so none is done twice in a round.
      let batch = await db.list("media_locations", { state: { neq: "superseded" }, last_checked_at: null }, { limit: 25 });
      if (!batch.length) batch = await db.list("media_locations", { state: { neq: "superseded" }, last_checked_at: { lt: run.started_at } }, { order: "last_checked_at", limit: 25 });
      if (!batch.length) return null;
      for (const before of batch) {
        if (stop()) return after;
        let loc = await deps.drive.verify(before.id);
        // Stamped with the round's own clock, which is what "done in this round" is measured by.
        await db.update("media_locations", { id: before.id }, { last_checked_at: iso(deps.now()) });
        run.checked++;
        const file = await db.get("media_files", { id: loc.media_id });
        const name = file?.name ?? "A file";
        const about = { media_id: loc.media_id, drive_id: loc.drive_id };
        if (loc.state === "missing" && loc.last_error?.includes("bin") && !file?.trashed_at) {
          loc = await deps.drive.restore(loc);
          if (loc.state === "verified") {
            run.repaired++;
            await log(deps, db, run, "restored", "fixed", `${name} was in Drive's bin. Put it back.`, about);
          }
        }
        if (loc.state === "verified") run.verified++;
        else if (loc.state === "missing" && file?.device_ref && (await deps.inbox.has(userId, file.device_ref))) {
          await db.update("media_locations", { id: loc.id }, { state: "superseded" });
          await db.insert("media_jobs", [{ media_id: file.id, kind: "transit_to_drive", runner: "worker" }]).catch((e) => deps.report(e, "images-videos/caretaker/requeue"));
          run.repaired++;
          await log(deps, db, run, "requeued", "fixed", `Drive lost ${name}. Sending it again from the copy kept here.`, about);
        } else if (loc.state === "missing" || loc.state === "mismatch") {
          run.problems++;
          if (before.state !== loc.state) await log(deps, db, run, loc.state, "problem", loc.state === "missing" ? `Drive doesn't have ${name} any more. Open it on a device that still has it, or restore it in Drive.` : `${name} in Drive differs from the original.`, about);
        }
      }
    }
  },

  async bin(deps, db, _userId, run, _after, stop) {
    const old = await db.list("media_files", { trashed_at: { lt: iso(deps.now() - 30 * DAY) } });
    let gone = 0;
    for (const f of old) {
      if (stop()) break;
      const mine = { media_id: f.id };
      for (const p of await db.list("media_previews", mine)) await deps.deletePreview(p.object_key);
      // The original stays in Drive; only the site's own record of it goes.
      for (const t of ["media_previews", "media_words", "media_notes", "media_transcripts", "media_pile_items", "media_album_items", "media_jobs", "media_upload_sessions", "media_face_signatures", "media_locations"] as const) {
        await db.remove(t, mine);
      }
      await db.remove("media_files", { id: f.id });
      gone++;
    }
    if (gone) await log(deps, db, run, "emptied_bin", "ok", `Cleared ${gone} ${gone === 1 ? "item" : "items"} that sat in the bin for 30 days.`);
    return gone < old.length ? "more" : null;
  },

  async tidy(deps, db, _userId, run, _after, stop) {
    const now = iso(deps.now());
    const dead = await db.list("media_upload_sessions", { state: { in: ["open", "paused", "finishing", "expired", "failed"] }, expires_at: { lt: now } });
    for (const u of dead) {
      await db.remove("media_upload_sessions", { id: u.id });
    }
    // A client's clip that was cut off before anything went up is only an empty frame. The browser still has the file and files it again if it carries on.
    // Each one is asked about by itself: a long list cut short must never make a real clip look empty.
    for (const f of await db.list("media_files", { source: "room", created_at: { lt: iso(deps.now() - DAY) } })) {
      if (stop()) return "more";
      const mine = { media_id: f.id };
      if ((await db.count("media_locations", mine)) || (await db.count("media_upload_sessions", mine)) || (await db.count("media_room_versions", mine))) continue;
      for (const p of await db.list("media_previews", { media_id: f.id })) await deps.deletePreview(p.object_key);
      await db.remove("media_previews", { media_id: f.id });
      await db.remove("media_files", { id: f.id });
    }
    await db.remove("media_upload_sessions", { state: "done", expires_at: { lt: now } });
    if (dead.length) await log(deps, db, run, "cleared_uploads", "ok", `Cleared ${dead.length} unfinished ${dead.length === 1 ? "upload" : "uploads"} that ran out of time.`);
    await db.remove("media_caretaker_actions", { created_at: { lt: iso(deps.now() - 90 * DAY) } });
    return null;
  },
};

const summaryOf = (r: CaretakerRunRow) => [`${r.checked.toLocaleString("en-US")} checked`, r.repaired ? `${r.repaired} fixed` : "", r.problems ? `${r.problems} need a look` : ""].filter(Boolean).join(" · ");

/** One account, as far as the deadline allows. `done` = nothing left to do for it now. */
export async function runAccount(deps: CareDeps, userId: string, opts: { deadline: number; force?: boolean }): Promise<{ done: boolean; checked: number; problems: number }> {
  const db = deps.repo(userId);
  const run = await runToWorkOn(deps, db, !!opts.force);
  if (!run) return { done: true, checked: 0, problems: 0 };
  const start = { checked: run.checked, problems: run.problems };
  const stop = () => deps.now() >= opts.deadline;
  let { step, after } = (run.cursor as Cursor | null) ?? { step: "drives" as Step, after: "" };
  const save = (patch: Partial<CaretakerRunRow>) =>
    db.update("media_caretaker_runs", { id: run.id }, { checked: run.checked, verified: run.verified, repaired: run.repaired, problems: run.problems, ...patch });
  const result = (done: boolean) => ({ done, checked: run.checked - start.checked, problems: run.problems - start.problems });
  try {
    for (let i = STEPS.indexOf(step); i < STEPS.length; i++, after = "") {
      step = STEPS[i];
      const left = stop() ? after : await steps[step](deps, db, userId, run, after, stop);
      if (left !== null) {
        await save({ cursor: { step, after: left } });
        return result(false);
      }
    }
  } catch (e) {
    await save({ state: "failed", finished_at: iso(deps.now()), cursor: { step, after }, summary: "Something broke part way." });
    throw e;
  }
  await save({ state: run.problems ? "attention" : "ok", finished_at: iso(deps.now()), cursor: null, summary: summaryOf(run) });
  return result(true);
}

export async function caretakerView(deps: CareDeps, userId: string): Promise<CaretakerView> {
  const db = deps.repo(userId);
  const on = (await db.get("media_accounts", {}))?.caretaker_on !== false;
  const missed = await noticeMissed(deps, userId);
  const last = (await db.list("media_caretaker_runs", {}, { order: "started_at", desc: true, limit: 10 })).find((r) => r.finished_at);
  const actions = await db.list("media_caretaker_actions", {}, { order: "created_at", desc: true, limit: 60 });
  return {
    on, missed,
    last: last ? { at: last.finished_at!, state: last.state, checked: last.checked, repaired: last.repaired, problems: last.problems, summary: last.summary ?? "" } : null,
    log: actions.map((a) => ({ id: a.id, at: a.created_at, text: a.detail ?? a.action, result: a.result })),
  };
}
