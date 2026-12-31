// Runs every journey against a throwaway server with its own data and the Telnyx/Stripe stand-ins.
//   node docs/superpowers/specs/business-phone/tests/run.mjs desktop|phone [--only text] [--keep]
//   … run.mjs desktop --pages /dashboard/settings,-admin/plans --data <folder of an earlier run>   clicks through just those pages
//   … run.mjs desktop --look home,dashboard/calls,admin/plans --data .data/business-phone   layout faults and pictures at both sizes
// Everything it starts, it stops. Nothing real is called: the keys below are made up.
import { spawn, spawnSync } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../../../.."), vp = process.argv[2] ?? "desktop", PORT = vp === "phone" ? 3469 : 3468, SP = vp === "phone" ? "3991" : "3990", base = `http://localhost:${PORT}`;
process.env.BP_STANDIN_PORT = SP; // each size has its own ports, so both can run at once
const win = process.platform === "win32", home = path.join(os.homedir(), ".claude/tools/dev-team"), tools = fs.existsSync(home) ? home : path.join(root, "claude-home/tools/dev-team");
const opt = (n) => { const i = process.argv.indexOf(n); return i < 0 ? "" : process.argv[i + 1]; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bp-journeys-")), pub = path.join(tmp, "public-key"), kids = [], log = fs.openSync(path.join(tmp, "server.log"), "w");
const start = (args, env = {}) => { const c = spawn(process.execPath, args, { cwd: root, stdio: ["ignore", log, log], detached: !win, env: { ...process.env, ...env } }); kids.push(c); return c; };
const stop = () => { for (const c of kids) { if (win) spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { stdio: "ignore" }); else try { process.kill(-c.pid, "SIGKILL"); } catch { /* already gone */ } } };
let code = 1;
try {
  start([path.join(here, "stand-in.mjs"), base, pub]);
  if (opt("--data")) fs.copyFileSync(path.join(opt("--data"), "db.json"), path.join(tmp, "db.json"));
  for (let i = 0; i < 40 && !fs.existsSync(pub); i++) await new Promise((r) => setTimeout(r, 250));
  start(["scripts/dev-preview.mjs", String(PORT), "--no-auth", "SUPABASE_SERVICE_ROLE_KEY=", "RESEND_API_KEY=", "OPENROUTER_API_KEY=", "TELNYX_API_KEY=KEYstandin", `TELNYX_PUBLIC_KEY=${fs.readFileSync(pub, "utf8")}`, "BUSINESS_PHONE_STRIPE_SECRET_KEY=sk_test_standin", "BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET=whsec_standin", "BUSINESS_PHONE_TICK_SECRET=tick_standin", "BUSINESS_PHONE_ORIGIN=https://stand-in.test", `BUSINESS_PHONE_DATA_DIR=${tmp}`], { NODE_OPTIONS: `--import=${pathToFileURL(path.join(here, "stand-in-preload.mjs"))}` });
  console.log("server log:", path.join(tmp, "server.log"));
  const P = "/apps/business-phone", warm = [P, "/lines", "/get-started", "/pricing", "/features", "/legal", "/receptionist", "/dashboard", "/dashboard/numbers", "/dashboard/numbers/x", "/dashboard/calls", "/dashboard/messages", "/dashboard/contacts", "/dashboard/voicemail", "/dashboard/receptionist", "/dashboard/settings", "/dashboard/billing", "/dashboard/support"].map((p) => (p === P ? p : P + p)).concat(["", "/connections", "/customers", "/numbers", "/plans", "/support", "/logs"].map((p) => P + "-admin" + p), ["me", "me/numbers", "me/calls", "me/messages", "me/contacts", "me/settings", "me/billing", "me/overview", "me/receptionist", "me/support", "me/checkout", "me/requests", "me/calls/x/recording", "me/numbers/x", "me/numbers/x/check", "public", "public/numbers?area=937", "admin", "webhooks/telnyx", "webhooks/stripe", "webhooks/tick"].map((p) => "/api/business-phone/" + p));
  for (let i = 0; i < 60; i++) { try { await fetch(base + P + "/login", { signal: AbortSignal.timeout(120000) }); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const need = opt("--look") ? warm.filter((w) => w.startsWith("/api/")) : opt("--pages") ? warm.filter((w) => w.startsWith("/api/") || opt("--pages").split(",").some((p) => w === P + p)) : warm;
  for (const w of need) await fetch(base + w, { signal: AbortSignal.timeout(120000) }).then((r) => { if (r.status >= 500 && r.status !== 503) console.log("warm-up", r.status, w); }, (e) => console.log("warm-up", w, e.message));
  if (opt("--look")) { // layout faults and pictures of pages (check-live names), three at a time
    const all = opt("--look").split(","), lanes = [0, 1, 2].map((n) => all.filter((_, i) => i % 3 === n)).filter((l) => l.length);
    code = (await Promise.all(lanes.map((l) => new Promise((r) => spawn(process.execPath, [path.join(here, "../check-live.mjs"), ...l, "--base", base, "--out", path.join(root, ".next-preview-shots/look")], { cwd: root, stdio: "inherit" }).on("close", r))))).reduce((a, b) => a || b, 0);
  } else if (opt("--pages")) {
    const all = opt("--pages").split(","); code = 0;
    while (all.length) code = (await Promise.all(all.splice(0, 3).map((p) => new Promise((r) => spawn(process.execPath, [path.join(tools, "click-audit.mjs"), base + P + p, "--viewports", vp, "--max-pages", "1", "--out", path.join(root, `.next-preview-shots/audit-one-${vp}${p.replace(/\W/g, "_")}`)], { cwd: root, stdio: "inherit" }).on("close", r))))).reduce((a, b) => a || b, code);
  } else {
  const rest = process.argv.slice(3).filter((a) => a !== "--keep");
  code = await new Promise((r) => spawn(process.execPath, [path.join(tools, "journeys.mjs"), base, path.join(here, "journeys"), "--viewports", vp, "--out", path.join(root, `.next-preview-shots/journeys-${vp}`), ...rest], { cwd: root, stdio: "inherit" }).on("close", r));
  if (process.argv.includes("--audit")) { const clicks = await new Promise((r) => spawn(process.execPath, [path.join(tools, "click-audit.mjs"), base + P, "--viewports", vp, "--max-pages", "60", "--out", path.join(root, `.next-preview-shots/audit-${vp}`)], { cwd: root, stdio: "inherit" }).on("close", r)); code = code || clicks; }
  }
} finally { stop(); }
process.exit(code);
