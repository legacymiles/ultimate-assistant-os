#!/usr/bin/env node
// ---------------------------------------------------------------------------
// The video relay for the RunPod agent: a TURN server on the owner's VPS.
//
//   node tools/runpod-agent/turn/setup.mjs            set it up (or update it)
//   node tools/runpod-agent/turn/setup.mjs --check    is it answering?
//
// Why: RunPod pods take no UDP, so a WebRTC picture from a pod never reaches a
// browser on its own (the face stays grey). A TURN relay fixes that: the pod
// and the browser both connect OUT to it over TCP 3478, and it passes the video
// between them. coturn in Docker inside the VPS's WSL, like SearXNG.
//
// Logins are short-lived TURN REST credentials the hub makes from a shared
// secret (src/lib/realtime-agent/pod.ts turnCredentials), so no password is
// stored anywhere. This script makes the secret, gives it to coturn, and saves
// it (with the relay's address) where the hub reads it: the server doc
// `.realtime-agent-relay.json` in Supabase, via the service role key in
// .env.local. TURN_URLS + TURN_SECRET in the environment win over the doc.
//
// What it changes on the VPS, all named "rta-turn": one container, one Windows
// firewall rule for TCP 3478 in, one port forward to WSL, and a line in
// C:\searxng-boot.ps1 that re-points that forward when WSL changes address.
// ---------------------------------------------------------------------------

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const HOST = process.env.RTA_VPS_HOST || "Administrator@199.47.240.209";
const PUBLIC_IP = process.env.RTA_VPS_IP || "199.47.240.209";
const KEY = process.env.RTA_VPS_KEY || path.join(os.homedir(), ".ssh", "jarvis-vps");
const PORT = 3478;
const DOC = ".realtime-agent-relay.json";

// BatchMode + the PC's known_hosts: a changed host key stops this cold, as it should.
const ssh = (cmd) => execFileSync("ssh", ["-i", KEY, "-o", "BatchMode=yes", HOST, cmd], { stdio: ["ignore", "pipe", "inherit"] }).toString();
// Through ssh → cmd → wsl → bash, anything interesting gets mangled; base64 doesn't.
const wsl = (script) => ssh(`wsl -d Ubuntu -u root -- bash -lc "echo ${Buffer.from(script).toString("base64")} | base64 -d | bash"`);
const ps = (script) => ssh(`powershell -NoProfile -EncodedCommand ${Buffer.from(script, "utf16le").toString("base64")}`);

function envFile() {
  const out = {};
  const file = [path.join(ROOT, ".env.local"), path.join(process.cwd(), ".env.local")].find((f) => existsSync(f));
  if (!file) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

async function check() {
  // A TURN server answers a STUN binding request over TCP; anything else means it isn't there.
  const net = await import("node:net");
  return new Promise((done) => {
    const s = net.connect({ host: PUBLIC_IP, port: PORT, timeout: 6000 }, () => {
      const req = Buffer.alloc(20);
      req.writeUInt16BE(0x0001, 0);
      req.writeUInt32BE(0x2112a442, 4);
      randomBytes(12).copy(req, 8);
      s.write(req);
    });
    s.on("data", (d) => {
      s.destroy();
      done(d.length >= 20 && d.readUInt16BE(0) === 0x0101);
    });
    s.on("timeout", () => (s.destroy(), done(false)));
    s.on("error", () => done(false));
  });
}

if (process.argv.includes("--check")) {
  const ok = await check();
  console.log(ok ? `relay answering on ${PUBLIC_IP}:${PORT}` : `no relay answering on ${PUBLIC_IP}:${PORT}`);
  process.exit(ok ? 0 : 1);
}

const env = { ...envFile(), ...process.env };
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be in .env.local.");
  process.exit(1);
}
const secret = randomBytes(32).toString("base64url");

console.log("1/4 coturn in WSL…");
const wslIp = wsl(`
set -e
IP=$(hostname -I | awk '{print $1}')
docker rm -f rta-turn >/dev/null 2>&1 || true
docker run -d --name rta-turn --restart unless-stopped --network host coturn/coturn:4.6 \\
  -n --listening-port=${PORT} --fingerprint --use-auth-secret --static-auth-secret='${secret}' \\
  --realm=bighomieai.com --relay-ip="$IP" --listening-ip="$IP" \\
  --no-tls --no-dtls --no-multicast-peers --no-cli \\
  --min-port=49160 --max-port=49200 \\
  --denied-peer-ip=0.0.0.0-0.255.255.255 --denied-peer-ip=10.0.0.0-10.255.255.255 \\
  --denied-peer-ip=100.64.0.0-100.127.255.255 --denied-peer-ip=127.0.0.0-127.255.255.255 \\
  --denied-peer-ip=169.254.0.0-169.254.255.255 --denied-peer-ip=172.16.0.0-172.31.255.255 \\
  --denied-peer-ip=192.168.0.0-192.168.255.255 --allowed-peer-ip="$IP" >/dev/null
echo "$IP"
`).trim().split(/\s+/).pop();
console.log(`    WSL address ${wslIp}`);

console.log("2/4 Windows: firewall + forward…");
ps(`
$ErrorActionPreference = 'Stop'
if (-not (Get-NetFirewallRule -DisplayName 'rta-turn' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'rta-turn' -Direction Inbound -Protocol TCP -LocalPort ${PORT} -Action Allow | Out-Null
}
netsh interface portproxy delete v4tov4 listenport=${PORT} listenaddress=0.0.0.0 2>$null | Out-Null
netsh interface portproxy add v4tov4 listenport=${PORT} listenaddress=0.0.0.0 connectport=${PORT} connectaddress=${wslIp} | Out-Null
$boot = 'C:\\searxng-boot.ps1'
$line = '# rta-turn: re-point the relay forward at WSL''s new address' + [Environment]::NewLine + '$rtaIp = (wsl -d Ubuntu -u root -- hostname -I).Trim().Split()[0]; netsh interface portproxy delete v4tov4 listenport=${PORT} listenaddress=0.0.0.0 2>$null; netsh interface portproxy add v4tov4 listenport=${PORT} listenaddress=0.0.0.0 connectport=${PORT} connectaddress=$rtaIp'
if ((Test-Path $boot) -and -not (Select-String -Path $boot -Pattern 'rta-turn' -Quiet)) { Add-Content -Path $boot -Value $line }
`);

console.log("3/4 is it answering from outside?");
await new Promise((r) => setTimeout(r, 2500));
if (!(await check())) {
  console.error(`    no answer on ${PUBLIC_IP}:${PORT}. Check the VPS provider's own firewall lets TCP ${PORT} in.`);
  process.exit(1);
}
console.log("    yes");

console.log("4/4 telling the hub…");
const urls = [`turn:${PUBLIC_IP}:${PORT}?transport=tcp`];
const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/server_docs?on_conflict=name`, {
  method: "POST",
  headers: {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates",
  },
  body: JSON.stringify({ name: DOC, data: { urls, secret } }),
});
if (!res.ok) {
  console.error(`    could not save it: ${res.status} ${(await res.text()).slice(0, 200)}`);
  process.exit(1);
}
console.log(`done: the RunPod agent's video goes through ${urls[0]}`);
