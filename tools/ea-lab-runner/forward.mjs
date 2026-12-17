// ---------------------------------------------------------------------------
// EA Lab runner - forward tests.
//
// A backtest says what an EA did to the past. It is cheap, repeatable, and
// quietly dishonest: the spread was modelled, the fills were perfect, and the
// EA has in some sense already seen the data. A forward test is the only thing
// that answers "what does this do to a LIVE feed" - real spread, real
// slippage, real weekend gaps, real broker.
//
// So a forward test here is exactly that and nothing cleverer: sign a terminal
// in to a demo account, put the EA on a chart, leave it running, and read the
// account back every minute via the reporter EA.
//
// ONE TERMINAL, ONE ACCOUNT. MetaTrader can only be signed in to one account
// per running terminal, so a forward test CLAIMS a terminal for its whole life
// and gives it back when it stops. The rig terminal is never claimed: testing
// closes it before and after every run, which would kill a forward test the
// first time somebody dropped a file in the inbox.
//
// THE SAFETY RULE lives in src/lib/ea-lab/accounts.ts `canForwardTest` and is
// re-checked here, because the browser is not where a rule about real money
// should be enforced. Demo accounts run freely; prop accounts are refused
// outright; real accounts need a rated EA and a deliberate, expiring arm.
// ---------------------------------------------------------------------------

import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, unlinkSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { loginIni, chartFile, writeProfile, readRecentLogs, explainLoginLog } from "./accounts.mjs";

const PROFILE = "EaLab";
const REPORTER = "EaLabReporter";

const readJson = (file, fallback) => {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; }
};

/**
 * Refuse a forward test that should not happen, in the owner's words.
 * Mirrors canForwardTest in the hub, and is the copy that actually decides.
 */
export function refuseReason(account, { rated, now = Date.now() }) {
  if (!account) return "That account is not on this machine.";
  if (!account.hasPassword) return "No password is saved for this account on your PC, so the bench cannot sign in to it.";
  if (account.kind === "demo") return null;
  if (account.kind === "prop") {
    return "This is a prop account. Its rules are not visible to the bench and breaking one costs the account, "
      + "so forward tests run on a demo of the same broker instead.";
  }
  if (!rated) return "This bot has no out-of-sample result yet. Measure it first; a real account is not the place to find out.";
  if (!account.armedUntil || account.armedUntil <= now) {
    return "This is a real-money account. Arm it first — the arm lasts an hour and then closes by itself.";
  }
  return null;
}

// `forwardRigs` is a FUNCTION, not an array: the owner can add a terminal
// while the runner is up, and a captured array would never see it.
export function createForward({ root, platforms, forwardRigs, accounts, compileReporter }) {
  const FILE = join(root, "forward.json");
  const load = () => readJson(FILE, {});
  const save = (all) => { mkdirSync(root, { recursive: true }); writeFileSync(FILE, JSON.stringify(all, null, 2)); };

  /** Terminals this machine may use for forward tests, minus the ones already claimed. */
  const freeTerminal = (platform) => {
    const claimed = new Set(Object.values(load()).filter((t) => t.status === "running").map((t) => t.exe.toLowerCase()));
    const pool = (typeof forwardRigs === "function" ? forwardRigs() : forwardRigs)[platform] ?? [];
    return pool.find((r) => !claimed.has(r.exe.toLowerCase())) ?? null;
  };

  /**
   * Put the EA and the reporter on their own charts, sign in, and walk away.
   *
   * The password goes into a startup INI that is deleted the moment the
   * terminal has read it, rather than onto the command line: a command line is
   * readable by every process on the machine via Task Manager, and an INI on
   * disk for two seconds is the lesser of the two.
   */
  async function start({ account, ea, symbol = "EURUSD", timeframe = "H1", rated }) {
    const refusal = refuseReason(account, { rated });
    if (refusal) return { error: refusal };

    const terminal = freeTerminal(account.platform);
    if (!terminal) {
      return {
        error: `Every ${account.platform.toUpperCase()} terminal set aside for forward tests is already running one. `
          + "Stop one, or add another terminal in Terminals.",
      };
    }

    const password = accounts.secretOf(account.id);
    if (!password) return { error: "The saved password for that account could not be read. Re-enter it." };

    const mql = platforms[account.platform].mql;
    const experts = join(terminal.data, mql, "Experts");
    mkdirSync(experts, { recursive: true });

    // The reporter must exist in THIS terminal, compiled for this platform.
    const reporter = await compileReporter(account.platform, terminal);
    if (reporter.error) return { error: `The reporter EA could not be prepared: ${reporter.error}` };
    copyFileSync(reporter.file, join(experts, basename(reporter.file)));

    // And the EA under test.
    if (!existsSync(ea.path)) return { error: `${ea.name} is no longer on disk where the lab filed it.` };
    copyFileSync(ea.path, join(experts, basename(ea.path)));

    writeProfile(terminal.data, PROFILE, [
      chartFile({ symbol, timeframe, expert: basename(ea.path).replace(/\.(ex4|ex5)$/i, "") }),
      chartFile({ symbol, timeframe, expert: REPORTER }),
    ]);

    const ini = join(dirname(terminal.exe), `ea-lab-forward-${randomUUID().slice(0, 8)}.ini`);
    writeFileSync(ini, loginIni({
      login: account.login, password, server: account.server, profile: PROFILE,
    }), "utf8");

    let child;
    try {
      child = spawn(terminal.exe, [ini], { windowsHide: false, detached: true, stdio: "ignore" });
      child.unref();
    } catch (e) {
      try { unlinkSync(ini); } catch {}
      return { error: `The terminal would not start: ${e.message}` };
    }

    // The terminal reads the INI within a second or two; it must not stay on
    // disk after that, because it is the one place the password is written.
    setTimeout(() => { try { unlinkSync(ini); } catch {} }, 8000);

    const id = `fwd_${randomUUID().slice(0, 8)}`;
    const all = load();
    all[id] = {
      id, accountId: account.id, accountLabel: account.label,
      eaId: ea.id, eaName: ea.name, platform: account.platform,
      exe: terminal.exe, data: terminal.data, symbol, timeframe,
      status: "running", startedAt: Date.now(), startBalance: null, lastSeen: null,
    };
    save(all);
    return { id, terminal: terminal.exe };
  }

  /**
   * Did the sign-in work? Asked a minute after starting, answered from the
   * reporter's own file: if it is there with the right login in it, the
   * terminal is signed in and the EA is running. If it is not, the terminal's
   * log says why, and that is a far better message than "it didn't work".
   */
  function check(id) {
    const all = load();
    const t = all[id];
    if (!t) return null;
    const mql = platforms[t.platform].mql;
    const state = accounts.collect(t.accountId, t.data, mql);

    if (state && String(state.login) === String(loadAccountLogin(t.accountId))) {
      t.lastSeen = Date.now();
      if (t.startBalance === null) t.startBalance = state.balance;
      t.returnPct = t.startBalance > 0 ? ((state.equity - t.startBalance) / t.startBalance) * 100 : 0;
      t.days = Math.max(0, Math.floor((Date.now() - t.startedAt) / 86_400_000));
      save(all);
      return { ...t, state };
    }

    // Nothing from the reporter. Give it a grace period before blaming anyone.
    if (Date.now() - t.startedAt > 180_000) {
      const why = explainLoginLog(readRecentLogs(t.data, mql));
      if (why) {
        t.status = "failed";
        t.error = why;
        accounts.recordError(t.accountId, why);
        save(all);
      }
    }
    return { ...t, state: null };
  }

  const loadAccountLogin = (accountId) => accounts.get(accountId)?.login ?? "";

  function list() {
    const all = load();
    for (const id of Object.keys(all)) if (all[id].status === "running") check(id);
    return Object.values(load());
  }

  /**
   * Close one terminal, and only that one, matched by EXECUTABLE PATH. Matching
   * by process name would close whatever the owner is actually trading on.
   */
  function stopTerminal(exe) {
    const dir = dirname(exe).replace(/'/g, "''").replace(/\\$/, "");
    spawn("powershell.exe", [
      "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
      `Get-CimInstance Win32_Process -Filter "Name='terminal.exe' OR Name='terminal64.exe'" | `
      + `Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${dir}\\', [StringComparison]::OrdinalIgnoreCase) } | `
      + `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    ], { windowsHide: true });
  }

  /** Stop a forward test and give its terminal back to the pool. */
  function stop(id) {
    const all = load();
    const t = all[id];
    if (!t) return { error: "no such forward test" };
    stopTerminal(t.exe);
    t.status = "stopped";
    t.stoppedAt = Date.now();
    save(all);
    return { ok: true };
  }

  /**
   * Prove a sign-in works, without committing to a forward test.
   *
   * There is no MetaTrader call that answers "did this account log in". So the
   * terminal is started with the reporter alone on a chart, and the question
   * becomes "did a file appear with this login number in it" - which has only
   * one answer and no ambiguity. If it does not appear, the terminal's own log
   * says why, in words the owner can act on.
   */
  async function verify(account, { timeoutMs = 120_000 } = {}) {
    if (!account) return { ok: false, error: "That account is not on this machine." };
    const password = accounts.secretOf(account.id);
    if (!password) return { ok: false, error: "No password is saved for this account on your PC." };

    const terminal = freeTerminal(account.platform);
    if (!terminal) {
      return { ok: false, error: `No free ${account.platform.toUpperCase()} terminal to check it with. Set one aside in Terminals.` };
    }

    const mql = platforms[account.platform].mql;
    const reporter = await compileReporter(account.platform, terminal);
    if (reporter.error) return { ok: false, error: `The reporter EA could not be prepared: ${reporter.error}` };

    const experts = join(terminal.data, mql, "Experts");
    mkdirSync(experts, { recursive: true });
    copyFileSync(reporter.file, join(experts, basename(reporter.file)));

    // Clear any previous report, or a stale one from another account would be
    // read as proof that this one signed in.
    const out = join(terminal.data, mql, "Files", "ea-lab-report.json");
    try { unlinkSync(out); } catch {}

    writeProfile(terminal.data, `${PROFILE}Check`, [chartFile({ symbol: "EURUSD", timeframe: "H1", expert: REPORTER })]);

    const ini = join(dirname(terminal.exe), `ea-lab-check-${randomUUID().slice(0, 8)}.ini`);
    writeFileSync(ini, loginIni({
      login: account.login, password, server: account.server, profile: `${PROFILE}Check`,
    }), "utf8");

    let child;
    try {
      child = spawn(terminal.exe, [ini], { windowsHide: false, detached: true, stdio: "ignore" });
      child.unref();
    } catch (e) {
      try { unlinkSync(ini); } catch {}
      return { ok: false, error: `The terminal would not start: ${e.message}` };
    }
    setTimeout(() => { try { unlinkSync(ini); } catch {} }, 8000);

    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      await new Promise((r) => setTimeout(r, 4000));
      const state = accounts.collect(account.id, terminal.data, mql);
      if (state && String(state.login) === String(account.login)) {
        stopTerminal(terminal.exe);
        return { ok: true, state };
      }
      const why = explainLoginLog(readRecentLogs(terminal.data, mql));
      if (why) {
        stopTerminal(terminal.exe);
        accounts.recordError(account.id, why);
        return { ok: false, error: why };
      }
    }
    stopTerminal(terminal.exe);
    const late = "The terminal started but never reported in. That usually means the server name is not exactly "
      + "what the broker uses, or the account has no trading enabled.";
    accounts.recordError(account.id, late);
    return { ok: false, error: late };
  }

  return { start, check, list, stop, verify, freeTerminal };
}
