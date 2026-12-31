// TEST ONLY. A stand-in for Telnyx and Stripe on 127.0.0.1:3990, plus buttons the tests press:
//   POST /do/ring {to, from, secs, ai?}   a caller rings one of our numbers and hangs up
//   POST /do/text {to, from, text}        a customer texts one of our numbers
//   POST /do/renew-fails                  the next card payment fails
//   GET  /do/sent                         everything the app asked for, newest last
// Events are signed the way the real services sign them, so the app's checks really run.
//   node stand-in.mjs http://localhost:3468
import http from "node:http"; import { createHmac } from "node:crypto"; import { writeFileSync } from "node:fs";
const SP = Number(process.env.BP_STANDIN_PORT || 3990), app = process.argv[2] ?? "http://localhost:3468", keysFile = process.argv[3], WH = "whsec_standin";
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]), b64 = (b) => Buffer.from(b).toString("base64");
const publicKey = b64(await crypto.subtle.exportKey("raw", pair.publicKey)); if (keysFile) writeFileSync(keysFile, publicKey);
const sent = [], owned = [], orders = [], prices = [], subs = {}, sessions = {}, invoices = []; let n = 0; const id = (p) => `${p}_${++n}`;
const now = () => Math.floor(Date.now() / 1000), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const telnyxEvent = async (event_type, payload) => { const raw = JSON.stringify({ data: { id: id("ev"), event_type, payload } }), ts = String(now()); const r = await fetch(`${app}/api/business-phone/webhooks/telnyx`, { method: "POST", body: raw, headers: { "content-type": "application/json", "telnyx-timestamp": ts, "telnyx-signature-ed25519": b64(await crypto.subtle.sign("Ed25519", pair.privateKey, new TextEncoder().encode(`${ts}|${raw}`))) } }); return r.status; };
const stripeEvent = async (type, object) => { const raw = JSON.stringify({ id: id("evt"), object: "event", type, api_version: "2025-08-27.basil", created: now(), data: { object } }), t = now(); const r = await fetch(`${app}/api/business-phone/webhooks/stripe`, { method: "POST", body: raw, headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${createHmac("sha256", WH).update(`${t}.${raw}`).digest("hex")}` } }); return r.status; };
const form = (raw) => { const out = {}; for (const [k, v] of new URLSearchParams(raw)) { const keys = k.replace(/\]/g, "").split("["); let o = out; keys.forEach((x, i) => { if (i === keys.length - 1) o[x] = v; else o = o[x] ??= {}; }); } return out; };
const item = (price, quantity) => ({ id: id("si"), quantity: Number(quantity ?? 1), price: prices.find((p) => p.id === price), current_period_start: now() - 60, current_period_end: now() + 30 * 86400 });
const invoice = (sub, status) => { const cents = sub.items.data.reduce((a, i) => a + i.price.unit_amount * i.quantity, 0), v = { id: id("in"), object: "invoice", number: `TEST-${n}`, status: status === "paid" ? "paid" : "open", total: cents, amount_paid: status === "paid" ? cents : 0, amount_due: cents, created: now(), customer: sub.customer, billing_reason: "subscription_create", hosted_invoice_url: `http://127.0.0.1:${SP}/invoice`, parent: { subscription_details: { subscription: sub.id } } }; invoices.unshift(v); return v; };

function telnyx(method, path, q, body) {
  if (path === "/available_phone_numbers") { const area = q.get("filter[national_destination_code]"), exact = q.get("filter[phone_number][contains]"), free = q.get("filter[phone_number_type]") === "toll_free"; if (area === "212") return []; return (exact ? [exact] : [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `${free ? "833" : area ?? "937"}55501${10 + i * 11}`)).filter((x) => !owned.some((o) => o.phone_number === `+1${x}`)).map((x) => ({ phone_number: `+1${x}`, region_information: [{ region_type: "rate_center", region_name: "DAYTON" }, { region_type: "state", region_name: "OH" }], cost_information: { monthly_cost: "1.00", upfront_cost: "1.00" }, features: [{ name: "sms" }, { name: "voice" }] })); }
  if (path === "/number_orders") { if (method === "GET") return orders.filter((o) => o.customer_reference === q.get("filter[customer_reference]")); const o = { id: id("ord"), status: "success", customer_reference: body.customer_reference }; orders.push(o); owned.push({ id: id("pn"), phone_number: body.phone_numbers[0].phone_number, status: "active", phone_number_type: "local" }); return o; }
  if (path === "/phone_numbers") { const f = q.get("filter[phone_number]"); return owned.filter((x) => !f || x.phone_number === f); }
  if (method === "DELETE" && path.startsWith("/phone_numbers/")) { const i = owned.findIndex((x) => x.id === path.split("/")[2]); if (i >= 0) owned.splice(i, 1); return {}; }
  if (path === "/calls") { return { call_control_id: id("cc"), call_session_id: id("cs") }; }
  return { id: id("t"), ...(owned.find((x) => path.includes(x.id)) ?? {}) };
}
function stripe(method, path, q, b) {
  const list = (data) => ({ object: "list", data, has_more: false }), P = path.split("/").filter(Boolean).slice(1);
  if (P[0] === "prices") { if (method === "GET") return list(prices.filter((p) => !q.get("lookup_keys[0]") || p.lookup_key === q.get("lookup_keys[0]"))); const p = { id: id("price"), object: "price", unit_amount: Number(b.unit_amount), lookup_key: b.lookup_key, metadata: b.metadata, active: true }; prices.push(p); return p; }
  if (P[0] === "customers") return { id: id("cus"), object: "customer" };
  if (P[0] === "checkout" && P[2]) { const s = sessions[P[2]]; if (P[3] === "expire") s.status = "expired"; return s; }
  if (P[0] === "checkout") { const s = { status: "open", id: id("cs_test"), object: "checkout.session", metadata: b.metadata, customer: b.customer, success_url: b.success_url, cancel_url: b.cancel_url, price: b.line_items[0].price }; sessions[s.id] = s; return { ...s, url: `http://127.0.0.1:${SP}/pay?s=${s.id}` }; }
  if (P[0] === "billing_portal") return { id: id("bps"), url: `http://127.0.0.1:${SP}/portal?back=${encodeURIComponent(b.return_url)}` };
  if (P[0] === "invoices") return list(invoices);
  if (P[0] === "invoiceitems") return { id: id("ii") };
  if (P[0] === "subscriptions") { const s = subs[P[1]]; if (method === "POST") { if (b.cancel_at_period_end !== undefined) s.cancel_at_period_end = b.cancel_at_period_end === "true"; if (b.pause_collection !== undefined) s.pause_collection = b.pause_collection || null; for (const x of Object.values(b.items ?? {})) { const had = s.items.data.find((i) => i.id === x.id); if (!had) s.items.data.push(item(x.price, x.quantity)); else if (x.deleted) s.items.data = s.items.data.filter((i) => i !== had); else { if (x.price) had.price = prices.find((p) => p.id === x.price); if (x.quantity) had.quantity = Number(x.quantity); } } } return s; }
  return {};
}
const page = (title, body) => `<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font:18px system-ui;max-width:520px;margin:60px auto;padding:0 20px"><h1>${title}</h1>${body}`;
const local = (u) => u.replace(/^https?:\/\/[^/]+/, app);

async function act(what, b) {
  if (what === "sent") return sent;
  if (what === "text") return { status: await telnyxEvent("message.received", { id: id("in"), from: { phone_number: b.from }, to: [{ phone_number: b.to }], text: b.text, media: [], received_at: new Date().toISOString() }) };
  if (what === "ring") {
    const before = sent.length, call = { call_session_id: id("sess"), call_control_id: id("ctl"), from: b.from, to: b.to }, end = Date.now(), start = new Date(end - (b.secs ?? 30) * 1000).toISOString();
    const first = await telnyxEvent("call.initiated", { ...call, direction: "incoming", start_time: start });
    await sleep(400);
    const asked = sent.slice(before).filter((s) => s.path.includes(call.call_control_id)), client_state = asked.map((s) => s.body?.client_state).filter(Boolean).at(-1);
    await telnyxEvent("call.answered", { ...call, client_state, start_time: start }); await sleep(400);
    const all = () => sent.slice(before).filter((s) => s.path.includes(call.call_control_id)), st = () => all().map((s) => s.body?.client_state).filter(Boolean).at(-1);
    await telnyxEvent("call.hangup", { ...call, client_state: st(), start_time: start, end_time: new Date(end).toISOString(), hangup_cause: "normal_clearing" });
    return { first, call, actions: all().map((s) => s.path.split("/").pop()) };
  }
  if (what === "renew-fails") { const s = Object.values(subs)[0]; s.status = "past_due"; await stripeEvent("invoice.payment_failed", invoice(s, "failed")); return { status: await stripeEvent("customer.subscription.updated", s) }; }
  if (what === "own") { owned.push({ id: id("pn"), phone_number: b.e164, status: "active", phone_number_type: "local" }); return { owned: owned.length }; }
  return { error: "unknown" };
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"); let raw = ""; for await (const c of req) raw += c;
  const out = (code, body, type = "application/json") => { res.writeHead(code, { "content-type": type }); res.end(type === "application/json" ? JSON.stringify(body) : body); };
  try {
    if (u.pathname.startsWith("/telnyx")) { const path = u.pathname.replace(/^\/telnyx(\/v2)?/, ""), body = raw ? JSON.parse(raw) : {}; sent.push({ to: "telnyx", method: req.method, path, body }); const d = telnyx(req.method, path, u.searchParams, body); return out(200, path.startsWith("/ai/") ? d : { data: d, meta: { total_pages: 1 } }); }
    if (u.pathname.startsWith("/stripe")) { const path = u.pathname.slice(7), body = form(raw); sent.push({ to: "stripe", method: req.method, path, body }); return out(200, stripe(req.method, path, u.searchParams, body)); }
    if (u.pathname === "/pay" && req.method === "GET") { const s = sessions[u.searchParams.get("s")]; return out(200, page("Test payment page", `<p>Stand-in for the card page. No real money.</p><form method="post"><button name="go" value="pay" style="font:inherit;padding:14px 24px">Pay now</button></form><p><a href="${local(s.cancel_url)}">Go back</a></p>`), "text/html"); }
    if (u.pathname === "/pay") { const s = sessions[u.searchParams.get("s")]; s.status = "complete"; const sub = { id: id("sub"), object: "subscription", status: "active", customer: s.customer, metadata: { tenant: s.metadata.tenant }, cancel_at_period_end: false, items: { data: [item(s.price, 1)] } }; subs[sub.id] = sub; res.writeHead(303, { location: local(s.success_url) }); res.end(); await stripeEvent("checkout.session.completed", { ...s, subscription: sub.id, payment_status: "paid" }); await stripeEvent("invoice.paid", invoice(sub, "paid")); return; }
    if (u.pathname === "/portal") return out(200, page("Test billing page", `<p><a href="${local(u.searchParams.get("back"))}">Back to billing</a></p>`), "text/html");
    if (u.pathname.startsWith("/do/")) return out(200, await act(u.pathname.slice(4), raw ? JSON.parse(raw) : {}));
    out(404, { error: "nothing here" });
  } catch (e) { console.error(e); if (!res.headersSent) out(500, { error: { message: String(e) } }); }
}).listen(SP, "127.0.0.1", () => console.log("stand-in ready on", SP));
