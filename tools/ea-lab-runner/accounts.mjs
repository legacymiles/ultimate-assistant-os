// ---------------------------------------------------------------------------
// EA Lab runner - trading accounts, and the forward tests that run on them.
//
// THE RULE THIS FILE EXISTS TO KEEP: the password never leaves this machine.
//
// The website stores what a spreadsheet row needs - label, broker, server,
// login, balance, what is running - and has no field that could hold a secret.
// The password lives here, in C:\EA-Lab\accounts.json, encrypted with a key in
// C:\EA-Lab\.account-key that is generated once and never transmitted. The
// runner is the only thing that needs it: it hands it to terminal.exe on the
// command line and keeps no copy.
//
// WHAT THE ENCRYPTION IS AND IS NOT
//
//   It is: protection for a STRAY COPY of accounts.json. That file gets picked
//   up by backups, by OneDrive, by a "copy the EA-Lab folder" - and on its own
//   it is useless without the key file beside it.
//
//   It is not: protection from someone who has this machine. The key sits next
//   to the data, because a runner that cannot start unattended is a runner
//   that never forward-tests anything overnight. Saying so plainly here is
//   better than implying a guarantee that is not there.
//
// FORWARD TESTING
//
//   A backtest says what an EA did to the past. A forward test is the only
//   thing that says what it does to a live feed, with a real spread and real
//   fills. So: sign in to a demo account, put the EA on a chart, leave it, and
//   read the account back every minute.
//
//   Reading it back is the part MetaTrader does not offer. There is no API and
//   no command line that reports a balance. So a tiny reporter EA ships with
//   the runner (reporter/), sits on its own chart, and writes the account
//   state to the terminal's own Files folder every 30 seconds. The runner
//   reads that file. That is also how a login is verified: if the reporter's
//   file appears with the right login in it, the sign-in worked.
// ---------------------------------------------------------------------------

import {
  existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, copyFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { randomBytes, createCipheriv, createDecipheriv, randomUUID } from "node:crypto";

const ALGO = "aes-256-gcm";

// ----- the key ---------------------------------------------------------------

/**
 * This machine's account key, made once on first use. 32 random bytes, stored
 * base64. Losing it loses the saved passwords and nothing else - the accounts
 * themselves survive and ask to be re-entered.
 */
export function machineKey(root) {
  const file = join(root, ".account-key");
  if (existsSync(file)) {
    const raw = Buffer.from(readFileSync(file, "utf8").trim(), "base64");
    if (raw.length === 32) return raw;
  }
  const key = randomBytes(32);
  mkdirSync(root, { recursive: true });
  writeFileSync(file, key.toString("base64"), { mode: 0o600 });
  return key;
}

export function seal(key, plain) {
  const iv = randomBytes(12);
  const c = createCipheriv(ALGO, key, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${body.toString("base64")}`;
}

/** Returns null on anything malformed, so a corrupt file asks for a re-entry rather than throwing. */
export function unseal(key, sealed) {
  try {
    const [iv, tag, body] = String(sealed).split(".");
    const d = createDecipheriv(ALGO, key, Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(body, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ----- the store -------------------------------------------------------------

const readJson = (file, fallback) => {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; }
};

export function createAccountStore(root) {
  const FILE = join(root, "accounts.json");
  const LIVE = join(root, "live");
  const key = machineKey(root);

  /**
   * Keep a month of readings per account, thinned to one an hour past the
   * first day. The reporter speaks every 30 seconds; kept whole that is 86,400
   * readings a month per account, for a column that only ever needs to find
   * the last reading before midnight.
   */
  function appendSample(id, sample) {
    const file = join(LIVE, `${id}.samples.json`);
    const now = sample.at;
    const cutoff = now - 30 * 86_400_000;
    const kept = new Map();
    for (const s of readJson(file, [])) {
      if (!s || typeof s.at !== "number" || s.at < cutoff) continue;
      kept.set(now - s.at < 86_400_000 ? s.at : Math.floor(s.at / 3_600_000), s);
    }
    kept.set(now, sample);
    const out = [...kept.values()].sort((a, b) => a.at - b.at);
    mkdirSync(LIVE, { recursive: true });
    writeFileSync(file, JSON.stringify(out));
  }

  const load = () => readJson(FILE, {});
  const save = (all) => {
    mkdirSync(root, { recursive: true });
    writeFileSync(FILE, JSON.stringify(all, null, 2));
  };

  /**
   * What the browser is allowed to see. Built by naming every safe field
   * explicitly rather than by deleting the secret one - a deny-list breaks
   * silently the day somebody adds a field, and an allow-list cannot.
   */
  const publicView = (a) => ({
    id: a.id,
    label: a.label,
    platform: a.platform,
    broker: a.broker,
    server: a.server,
    login: a.login,
    kind: a.kind,
    currency: a.currency,
    notes: a.notes ?? "",
    hasPassword: !!a.secret,
    armedUntil: a.armedUntil && a.armedUntil > Date.now() ? a.armedUntil : undefined,
    addedAt: a.addedAt,
  });

  return {
    list: () => Object.values(load()).map(publicView),

    get: (id) => {
      const a = load()[id];
      return a ? publicView(a) : null;
    },

    /** The password, decrypted, for the one caller that needs it: the launcher. */
    secretOf: (id) => {
      const a = load()[id];
      return a?.secret ? unseal(key, a.secret) : null;
    },

    /**
     * Create or update. `password` is sealed if given, left alone if absent,
     * and removed if explicitly null - so "save my notes" never silently
     * wipes a password, and "forget the password" is still possible.
     */
    put: (patch) => {
      const all = load();
      const id = patch.id && all[patch.id] ? patch.id : (patch.id || `acct_${randomUUID().slice(0, 8)}`);
      const prev = all[id] ?? { id, addedAt: Date.now() };
      const next = {
        ...prev,
        id,
        label: patch.label ?? prev.label ?? "",
        platform: patch.platform === "mt5" ? "mt5" : (prev.platform ?? "mt4"),
        broker: patch.broker ?? prev.broker ?? "",
        server: patch.server ?? prev.server ?? "",
        login: String(patch.login ?? prev.login ?? "").trim(),
        kind: patch.kind ?? prev.kind ?? "real",
        currency: (patch.currency ?? prev.currency ?? "USD").toUpperCase(),
        notes: patch.notes ?? prev.notes ?? "",
        armedUntil: patch.armedUntil ?? prev.armedUntil,
      };
      if (patch.password === null) delete next.secret;
      else if (typeof patch.password === "string" && patch.password) next.secret = seal(key, patch.password);
      else if (prev.secret) next.secret = prev.secret;

      all[id] = next;
      save(all);
      return publicView(next);
    },

    remove: (id) => {
      const all = load();
      delete all[id];
      save(all);
    },

    /**
     * The last thing the reporter EA wrote for this account, or null. Written
     * by MetaTrader into its own Files folder and copied here by `collect`.
     */
    state: (id) => {
      const f = join(LIVE, `${id}.json`);
      if (!existsSync(f)) return null;
      const s = readJson(f, null);
      return s ? { ...s, accountId: id } : null;
    },

    states: () => {
      if (!existsSync(LIVE)) return {};
      const out = {};
      for (const f of readdirSync(LIVE)) {
        if (!f.endsWith(".json")) continue;
        const id = f.replace(/\.json$/, "");
        const s = readJson(join(LIVE, f), null);
        if (s) out[id] = { ...s, accountId: id };
      }
      return out;
    },

    /**
     * Copy whatever the reporter has written in a terminal's Files folder into
     * the runner's own live/ folder, and keep a reading for the history. The
     * terminal writes inside its sandbox; this is the one step that brings it
     * out, and the only place a sample can honestly be taken.
     */
    collect: (id, dataDir, mqlFolder) => {
      const src = join(dataDir, mqlFolder, "Files", "ea-lab-report.json");
      if (!existsSync(src)) return null;
      mkdirSync(LIVE, { recursive: true });
      const dst = join(LIVE, `${id}.json`);
      try {
        copyFileSync(src, dst);
        const s = readJson(dst, null);
        if (!s) return null;
        const at = statSync(src).mtimeMs;
        appendSample(id, { at, balance: Number(s.balance) || 0, equity: Number(s.equity) || 0 });
        return { ...s, accountId: id, at };
      } catch {
        return null;
      }
    },

    samples: (id) => readJson(join(LIVE, `${id}.samples.json`), []),

    allSamples: () => {
      if (!existsSync(LIVE)) return {};
      const out = {};
      for (const f of readdirSync(LIVE)) {
        if (!f.endsWith(".samples.json")) continue;
        out[f.replace(/\.samples\.json$/, "")] = readJson(join(LIVE, f), []);
      }
      return out;
    },

    recordError: (id, error) => {
      mkdirSync(LIVE, { recursive: true });
      const f = join(LIVE, `${id}.json`);
      const prev = readJson(f, {});
      writeFileSync(f, JSON.stringify({ ...prev, error, at: Date.now() }, null, 2));
    },
  };
}

// ----- signing a terminal in --------------------------------------------------

/**
 * The startup INI that signs a terminal in and opens a profile.
 *
 * MetaTrader accepts these on the command line too, but a command line is
 * visible in Task Manager and in any process listing, so the password goes in
 * a file that is written, used and deleted instead.
 */
export function loginIni({ login, password, server, profile, expert, symbol, timeframe }) {
  const lines = [
    "[Common]",
    `Login=${login}`,
    `Password=${password}`,
    `Server=${server}`,
    "EnableNews=false",
    "EnableDDE=false",
    "",
    "[Experts]",
    "AllowLiveTrading=true",
    "AllowDllImport=false",
    "Enabled=true",
    "Account=false",
    "Profile=false",
    "",
  ];
  if (profile) lines.push("[Charts]", `ProfileLast=${profile}`, "");
  if (expert) {
    lines.push(
      "[StartUp]",
      `Expert=${expert}`,
      `Symbol=${symbol || "EURUSD"}`,
      `Period=${timeframe || "H1"}`,
      "",
    );
  }
  return lines.join("\r\n");
}

/**
 * Why a sign-in failed, read out of the terminal's own log, in the owner's
 * words rather than MetaTrader's.
 *
 * Separate messages for separate causes, deliberately: a confidently wrong
 * error message on this runner once cost two rounds of debugging, when a
 * timeout was reported as missing history.
 */
export function explainLoginLog(text) {
  if (!text) return null;
  if (/invalid account/i.test(text)) return "The broker rejected that account number.";
  if (/authoriz\w* failed|invalid password|wrong password/i.test(text)) {
    return "The broker rejected the password for that account.";
  }
  if (/account disabled|account is disabled/i.test(text)) return "The broker says this account is disabled.";
  if (/no connection|connection lost|failed to connect/i.test(text)) {
    return "The terminal could not reach that server. Check the server name is exactly as the broker writes it.";
  }
  if (/'[^']+' is not a valid server|unknown server/i.test(text)) return "That server name is not one this terminal knows.";
  if (/\blogin\b.*\bok\b|authorized on/i.test(text)) return null;
  return null;
}

/** Today's and yesterday's terminal logs, newest text last. MT4 and MT5 both use logs\YYYYMMDD.log. */
export function readRecentLogs(dataDir, mqlFolder) {
  const dirs = [join(dataDir, "logs"), join(dataDir, mqlFolder, "Logs")];
  let out = "";
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const files = readdirSync(dir)
      .filter((f) => f.toLowerCase().endsWith(".log"))
      .map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs }))
      .sort((a, b) => b.at - a.at)
      .slice(0, 2);
    for (const { f } of files) {
      try { out += readFileSync(join(dir, f), "utf16le") + "\n"; } catch {
        try { out += readFileSync(join(dir, f), "utf8") + "\n"; } catch {}
      }
    }
  }
  return out;
}

/**
 * A profile holding one chart with the given expert attached. MetaTrader reads
 * profiles\<name>\chart01.chr on startup when ProfileLast names it, which is
 * the only way to put an EA on a chart without a person clicking.
 */
export function chartFile({ symbol, timeframe, expert }) {
  const period = { M1: 1, M5: 5, M15: 15, M30: 30, H1: 60, H4: 240, D1: 1440 }[timeframe] ?? 60;
  return [
    "<chart>",
    `symbol=${symbol}`,
    `period=${period}`,
    "scale=4",
    "shift=0",
    "expertmode=1",
    "<expert>",
    `name=${expert}`,
    "flags=343",
    "window_num=0",
    "<inputs>",
    "</inputs>",
    "</expert>",
    "</chart>",
  ].join("\r\n");
}

export function writeProfile(dataDir, name, charts) {
  const dir = join(dataDir, "profiles", name);
  mkdirSync(dir, { recursive: true });
  charts.forEach((c, i) => {
    writeFileSync(join(dir, `chart${String(i + 1).padStart(2, "0")}.chr`), c, "utf8");
  });
  writeFileSync(join(dir, "order.wnd"), charts.map((_, i) => `chart${String(i + 1).padStart(2, "0")}.chr`).join("\r\n"), "utf8");
  return dir;
}

export { dirname };
