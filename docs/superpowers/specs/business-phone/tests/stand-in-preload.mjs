// TEST ONLY. Loaded with NODE_OPTIONS=--import into a throwaway dev server, it sends the
// app's Telnyx and Stripe traffic to stand-in.mjs on this computer. The app itself is unchanged
// and has no idea; no real number is bought and no real card is charged. Refuses in production.
import http from "node:http"; import https from "node:https"; import { syncBuiltinESMExports } from "node:module";
if (process.env.NODE_ENV === "production") throw new Error("The stand-in is for local tests only.");
const PORT = Number(process.env.BP_STANDIN_PORT || 3990), real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const u = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (u.host !== "api.telnyx.com" && u.host !== "stand-in.test") return real(input, init);
  return real(`http://127.0.0.1:${PORT}/telnyx${u.pathname}${u.search}`, init);
};
const send = https.request;
https.request = (a, b, c) => {
  const o = typeof a === "string" || a instanceof URL ? { ...b } : a;
  if (o?.host !== "api.stripe.com") return send(a, b, c);
  const { agent, ...rest } = o; void agent;
  const req = http.request({ ...rest, protocol: "http:", host: "127.0.0.1", port: PORT, path: `/stripe${o.path}` }, typeof b === "function" ? b : c);
  // Stripe waits for the TLS handshake before it writes; a plain socket only says "connect".
  req.on("socket", (s) => { if (s.connecting) s.once("connect", () => s.emit("secureConnect")); });
  return req;
};
syncBuiltinESMExports();
