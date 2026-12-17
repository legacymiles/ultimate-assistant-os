// Small network pieces for Jarvis Remote's drivers: home-network-only
// addresses, UDP discovery, SOAP/JSON over HTTP, and a tiny WebSocket client
// (Samsung TVs use a self-signed certificate, which Node's own won't accept).

import dgram from "node:dgram";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";

/** Only ever talk to an address on the home network, whatever the hub sends. */
export function isLanIp(ip) {
  if (net.isIPv4(ip) !== true) return false;
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

export function mustLan(ip) {
  if (!isLanIp(ip)) throw new Error("That isn't an address on your home network.");
  return ip;
}

/** Each home-network interface's own address and broadcast address. */
export function lans() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal && isLanIp(i.address))
    .map((i) => {
      const ip = i.address.split(".").map(Number);
      const mask = i.netmask.split(".").map(Number);
      return { address: i.address, broadcast: ip.map((n, k) => (n & mask[k]) | (~mask[k] & 255)).join(".") };
    });
}

/** Send a datagram from every interface and collect the answers. */
export async function udpAsk(payload, port, { host, ms = 2500 } = {}) {
  const answers = [];
  await Promise.all(
    lans().map(
      (lan) =>
        new Promise((done) => {
          const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
          const end = () => {
            try {
              sock.close();
            } catch {}
            done();
          };
          sock.on("error", end);
          sock.on("message", (msg, from) => {
            if (isLanIp(from.address)) answers.push({ ip: from.address, msg });
          });
          sock.bind(0, lan.address, () => {
            sock.setBroadcast(true);
            const to = host ?? lan.broadcast;
            sock.send(payload, port, to);
            setTimeout(() => sock.send(payload, port, to, () => {}), 500);
            setTimeout(end, ms);
          });
        }),
    ),
  );
  return answers;
}

export function parseHeaders(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}

export async function ssdp(st, ms = 2500, port = 1900) {
  const ask = `M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:${port}\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`;
  const answers = await udpAsk(Buffer.from(ask), port, { host: "239.255.255.250", ms });
  return answers.map((a) => ({ ip: a.ip, headers: parseHeaders(a.msg.toString("utf8")) }));
}

/** One small HTTP request to a LAN device. */
export function lanRequest(url, { method = "GET", headers = {}, body, ms = 4000, max = 600_000 } = {}) {
  const u = new URL(url);
  mustLan(u.hostname);
  const lib = u.protocol === "https:" ? https : http;
  return new Promise((ok, fail) => {
    const req = lib.request(u, { method, headers, rejectUnauthorized: false, timeout: ms }, (res) => {
      const parts = [];
      let size = 0;
      res.on("data", (c) => {
        size += c.length;
        if (size > max) req.destroy(new Error("The device sent too much."));
        else parts.push(c);
      });
      res.on("end", () => {
        const buffer = Buffer.concat(parts);
        if ((res.statusCode ?? 500) >= 400) return fail(new Error(`The device said no (${res.statusCode}).`));
        ok({ buffer, text: buffer.toString("utf8"), type: String(res.headers["content-type"] ?? "") });
      });
    });
    req.on("timeout", () => req.destroy(new Error("The device didn't answer.")));
    req.on("error", fail);
    if (body) req.write(body);
    req.end();
  });
}

export const xml = (text, tag) => {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text);
  return m ? m[1].replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim() : "";
};

/** A masked client text frame (RFC 6455). */
export function wsFrame(text, mask = randomBytes(4)) {
  const data = Buffer.from(text, "utf8");
  const n = data.length;
  if (n > 65535) throw new Error("Message too long.");
  const head = n < 126 ? Buffer.from([0x81, 0x80 | n]) : Buffer.from([0x81, 0x80 | 126, n >> 8, n & 255]);
  const body = Buffer.from(data.map((b, i) => b ^ mask[i % 4]));
  return Buffer.concat([head, mask, body]);
}

/** Open a WebSocket to a LAN TV, hear its first message, send ours, close. */
export function wsSession(url, send, { ms = 8000 } = {}) {
  const u = new URL(url);
  mustLan(u.hostname);
  return new Promise((ok, fail) => {
    const sock = tls.connect({ host: u.hostname, port: Number(u.port), rejectUnauthorized: false });
    let buf = Buffer.alloc(0);
    let upgraded = false;
    let finished = false;
    const done = (err, value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      sock.destroy();
      if (err) fail(err);
      else ok(value);
    };
    const timer = setTimeout(() => done(new Error("The TV didn't answer. If it asked to allow Jarvis, press Allow and try again.")), ms);
    sock.on("error", (e) => done(e));
    sock.on("secureConnect", () => {
      sock.write(`GET ${u.pathname}${u.search} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    sock.on("data", async (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const end = buf.indexOf("\r\n\r\n");
        if (end < 0) return;
        if (!buf.subarray(0, end).toString().includes(" 101 ")) return done(new Error("The TV refused the connection."));
        upgraded = true;
        buf = buf.subarray(end + 4);
      }
      if (buf.length < 2) return;
      let len = buf[1] & 127;
      let at = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        at = 4;
      }
      if (buf.length < at + len) return;
      const first = buf.subarray(at, at + len).toString("utf8");
      buf = buf.subarray(at + len);
      sock.removeAllListeners("data");
      try {
        for (const message of send(first)) {
          sock.write(wsFrame(message));
          await new Promise((r) => setTimeout(r, 200));
        }
        done(null, first);
      } catch (e) {
        done(e);
      }
    });
  });
}
