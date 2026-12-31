// The real routes and handlers against an in-memory database and a fake
// Telnyx. Only the network edge, sign-in and the Stripe client are replaced.

import { beforeEach, describe, expect, it, vi } from "vitest";

const user = vi.hoisted(() => ({ current: null as null | { id: string; email: string } }));
const pay = vi.hoisted(() => ({ api: {} as Record<string, unknown> }));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: user.current } }) } }) }));
vi.mock("@/lib/site-errors/store", () => ({ reportServer: async () => undefined }));
vi.mock("@/lib/server/blobStore", () => ({ putBlob: vi.fn(async () => true), getBlob: async () => Buffer.from("audio") }));
vi.mock("stripe", () => ({ default: class { constructor() { return pay.api as never; } } }));

import * as adminRoute from "@/app/api/business-phone/admin/route";
import * as numbersRoute from "@/app/api/business-phone/me/numbers/route";
import * as numberRoute from "@/app/api/business-phone/me/numbers/[id]/route";
import * as checkRoute from "@/app/api/business-phone/me/numbers/[id]/check/route";
import * as meRoute from "@/app/api/business-phone/me/route";
import * as requestsRoute from "@/app/api/business-phone/me/requests/route";
import * as supportRoute from "@/app/api/business-phone/me/support/route";
import * as sampleRoute from "@/app/api/business-phone/me/receptionist/sample/route";
import * as callsRoute from "@/app/api/business-phone/me/calls/route";
import * as recordingRoute from "@/app/api/business-phone/me/calls/[id]/recording/route";
import * as checkoutRoute from "@/app/api/business-phone/me/checkout/route";
import * as contactsRoute from "@/app/api/business-phone/me/contacts/route";
import * as messagesRoute from "@/app/api/business-phone/me/messages/route";
import * as overviewRoute from "@/app/api/business-phone/me/overview/route";
import * as receptionistRoute from "@/app/api/business-phone/me/receptionist/route";
import * as settingsRoute from "@/app/api/business-phone/me/settings/route";
import * as publicNumbers from "@/app/api/business-phone/public/numbers/route";
import * as stripeRoute from "@/app/api/business-phone/webhooks/stripe/route";
import * as telnyxRoute from "@/app/api/business-phone/webhooks/telnyx/route";
import * as toolRoute from "@/app/api/business-phone/webhooks/telnyx/tool/route";
import * as tickRoute from "@/app/api/business-phone/webhooks/tick/route";
import { DEFAULT_ASSISTANT } from "../assistant";
import { DEFAULT_SETTINGS } from "../plans";
import { MemoryDb, rootDb, tenantDb, useDb, type Row } from "./db";
import { plans, writeConfig } from "./platform";
import { provision, tick } from "./provision";

const A = { id: "user-a", email: "a@example.test" }, B = { id: "user-b", email: "b@example.test" }, OWNER = { id: "owner", email: "owner@example.test" };
const LINE_A = "+19375550142", LINE_B = "+16145550177", CALLER = "+19375550163";

// ----- the fake phone network -----------------------------------------------
interface Sent { method: string; path: string; body: Row }
let sent: Sent[] = [];
let owned: Row[] = [];
let orders: Row[] = [];
let answer: ((s: Sent) => Response | undefined) | null = null;
const ok = (data: unknown) => Response.json({ data });
const fakeFetch = async (url: string | URL | Request, init?: RequestInit) => {
  const u = new URL(String(url));
  if (u.host !== "api.telnyx.com") return new Response("mp3");
  const s: Sent = { method: init?.method ?? "GET", path: u.pathname.replace("/v2", ""), body: init?.body ? JSON.parse(String(init.body)) : {} };
  sent.push(s);
  const special = answer?.(s);
  if (special) return special;
  if (s.path === "/available_phone_numbers") return ok([{ phone_number: `+1${u.searchParams.get("filter[phone_number][contains]") ?? "9375550199"}`, cost_information: { monthly_cost: "1.00" }, features: [{ name: "sms" }, { name: "voice" }] }]);
  if (s.path === "/number_orders" && s.method === "GET") return ok(orders.filter((o) => o.customer_reference === u.searchParams.get("filter[customer_reference]")));
  if (s.path === "/number_orders") {
    const o = { id: `ord${orders.length + 1}`, status: "success", customer_reference: s.body.customer_reference };
    orders.push(o); owned.push({ id: `pn${owned.length + 1}`, phone_number: s.body.phone_numbers[0].phone_number, status: "active" });
    return ok(o);
  }
  if (s.path === "/phone_numbers") return ok(owned.filter((n) => n.phone_number === u.searchParams.get("filter[phone_number]")));
  if (s.path === "/messages") return ok({ id: `msg${sent.length}` });
  if (s.path === "/calls") return ok({ call_control_id: "cc-out", call_session_id: "sess-out" });
  if (s.path.startsWith("/ai/assistants")) return Response.json({ id: "as1" });
  return ok({ id: "x" });
};
const actions = () => sent.filter((s) => s.path.includes("/actions/")).map((s) => s.path.split("/").pop());
const buys = () => sent.filter((s) => s.path === "/number_orders" && s.method === "POST").length;

// ----- signed events ---------------------------------------------------------
const keys = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
const b64 = (b: ArrayBuffer) => Buffer.from(b).toString("base64");
async function signed(url: string, body: unknown, o: { ts?: number; tamper?: boolean } = {}) {
  const raw = JSON.stringify(body), ts = String(o.ts ?? Math.floor(Date.now() / 1000));
  const sig = b64(await crypto.subtle.sign("Ed25519", keys.privateKey, new TextEncoder().encode(`${ts}|${raw}`)));
  return new Request(url, { method: "POST", body: o.tamper ? raw.replace(LINE_A, LINE_B) : raw, headers: { "telnyx-timestamp": ts, "telnyx-signature-ed25519": sig } });
}
let seq = 0;
const event = async (type: string, payload: Row, id = `ev${++seq}`) => telnyxRoute.POST(await signed("https://x.test/w", { data: { id, event_type: type, payload } }));
const state = (s: Row) => Buffer.from(JSON.stringify(s)).toString("base64");
const ring = (o: Row = {}, id?: string) => event("call.initiated", { direction: "incoming", call_session_id: "s1", call_control_id: "c1", from: CALLER, to: LINE_A, start_time: "2026-12-30T18:00:00Z", ...o }, id);
const hangup = (o: Row = {}, id?: string) => event("call.hangup", { call_session_id: "s1", call_control_id: "c1", client_state: state({ s: "s1", leg: "a", f: "voicemail" }), start_time: "2026-12-30T18:00:00Z", end_time: "2026-12-30T18:01:10Z", ...o }, id);

const json = (method: string, body?: unknown, url = "https://x.test/r") => new Request(url, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const at = (id: string) => ({ params: Promise.resolve({ id }) });
const theCall = async () => (await rootDb().find("bp_calls"))[0];

async function business(id: string, u: { id: string; email: string }, line: string, plan = "ai", settings: Row = {}) {
  await rootDb().insert("bp_tenants", { id, owner_user_id: u.id, name: `Shop ${id}`, email: u.email, settings: { ...DEFAULT_SETTINGS, ...settings } });
  await rootDb().insert("bp_members", { tenant_id: id, user_id: u.id, role: "owner" });
  await rootDb().insert("bp_subscriptions", { tenant_id: id, plan_id: plan, status: "active", period_start: "2020-01-01T00:00:00Z" });
  await rootDb().insert("bp_numbers", { id: `n-${id}`, tenant_id: id, e164: line, telnyx_id: `pn-${id}`, number_type: "local", routing: { open: "voicemail", closed: "voicemail", forwardTo: "", greeting: "" } });
}
const routing = (id: string, open: string, forwardTo = "", noAnswer = "voicemail") => rootDb().update("bp_numbers", { id }, { routing: { open, closed: open, forwardTo, noAnswer, greeting: "" } });

beforeEach(async () => {
  sent = []; owned = []; orders = []; answer = null; for (const k of Object.keys(pay.api)) delete pay.api[k]; user.current = A;
  vi.stubGlobal("fetch", fakeFetch);
  vi.stubEnv("TELNYX_API_KEY", "test"); vi.stubEnv("TELNYX_PUBLIC_KEY", b64(await crypto.subtle.exportKey("raw", keys.publicKey)));
  vi.stubEnv("RESEND_API_KEY", ""); vi.stubEnv("BUSINESS_PHONE_EMAIL_FROM", "");
  vi.stubEnv("BUSINESS_PHONE_ORIGIN", "https://x.test"); vi.stubEnv("HUB_OWNER_EMAILS", OWNER.email);
  vi.stubEnv("BUSINESS_PHONE_STRIPE_SECRET_KEY", "sk_test_x"); vi.stubEnv("BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET", "whsec"); vi.stubEnv("BUSINESS_PHONE_TICK_SECRET", "tick");
  useDb(new MemoryDb());
  await plans(); await writeConfig("telnyx", { connectionId: "conn", messagingProfileId: "mp" });
  await business("ta", A, LINE_A); await business("tb", B, LINE_B);
});

describe("one customer never sees another", () => {
  beforeEach(async () => {
    const b = tenantDb("tb");
    await b.insert("bp_calls", { id: "call-b", session_id: "sb", direction: "incoming", from_e164: CALLER, to_e164: LINE_B, status: "completed", started_at: new Date().toISOString(), recording_key: "tb/call-b.mp3" });
    await b.insert("bp_messages", { contact_e164: CALLER, direction: "incoming", body: "secret", status: "received" });
    await b.insert("bp_contacts", { id: "contact-b", e164: CALLER, name: "Secret" });
  });
  it("in lists, threads, contacts and totals", async () => {
    expect((await (await callsRoute.GET(json("GET"))).json()).calls).toEqual([]);
    expect((await (await messagesRoute.GET(json("GET", undefined, `https://x.test/m?with=${encodeURIComponent(CALLER)}`))).json())).toEqual({ contact: null, messages: [] });
    expect((await (await contactsRoute.GET(json("GET"))).json()).contacts).toEqual([]);
    expect((await (await overviewRoute.GET()).json()).calls.total).toBe(0);
    user.current = B;
    expect((await (await callsRoute.GET(json("GET"))).json()).calls).toHaveLength(1);
  });
  it("by guessing ids", async () => {
    expect((await recordingRoute.GET(json("GET"), at("call-b"))).status).toBe(404);
    expect((await numberRoute.PATCH(json("PATCH", { label: "mine" }), at("n-tb"))).status).toBe(404);
    expect((await numberRoute.DELETE(json("DELETE", { lastFour: "0177" }), at("n-tb"))).status).toBe(404);
    expect((await contactsRoute.PATCH(json("PATCH", { id: "contact-b", name: "x" }))).status).toBe(404);
    expect((await contactsRoute.DELETE(json("DELETE", { id: "contact-b" }))).status).toBe(404);
    expect((await messagesRoute.POST(json("POST", { numberId: "n-tb", to: CALLER, text: "hi" }))).status).toBe(404);
    expect((await receptionistRoute.PUT(json("PUT", { numberId: "n-tb", config: DEFAULT_ASSISTANT }))).status).toBe(404);
    expect(sent).toEqual([]);
    user.current = B;
    expect((await recordingRoute.GET(json("GET"), at("call-b"))).status).toBe(200);
  });
  it("cannot move a row to another business, or open the platform tables", async () => {
    await tenantDb("ta").update("bp_numbers", { id: "n-ta" }, { tenant_id: "tb", label: "x" });
    expect(await rootDb().one("bp_numbers", { id: "n-ta" })).toMatchObject({ tenant_id: "ta", label: "x" });
    expect(() => tenantDb("ta").find("bp_tenants")).toThrow();
  });
  it("needs a sign-in, and the owner for admin", async () => {
    expect((await adminRoute.GET(json("GET"))).status).toBe(403);
    expect((await adminRoute.POST(json("POST", { action: "account", id: "tb", status: "suspended" }))).status).toBe(403);
    user.current = null;
    expect((await callsRoute.GET(json("GET"))).status).toBe(401);
    expect((await adminRoute.GET(json("GET"))).status).toBe(401);
    user.current = OWNER;
    const all = await (await adminRoute.GET(json("GET"))).json();
    expect(all.totals).toMatchObject({ customers: 2, paying: 2, numbers: 2 });
  });
  it("keeps wholesale prices private", async () => {
    const text = await (await publicNumbers.GET(json("GET", undefined, "https://x.test/n?area=937"))).text();
    expect(text).toContain("+19375550199"); expect(text).not.toMatch(/cost/i);
    expect(await (await numbersRoute.GET(json("GET"))).text()).not.toMatch(/cost|telnyx/i);
  });
});

describe("signed events", () => {
  it("refuses unsigned, altered and old events", async () => {
    const body = { data: { id: "e", event_type: "call.initiated", payload: { to: LINE_A } } };
    expect((await telnyxRoute.POST(json("POST", body))).status).toBe(401);
    expect((await telnyxRoute.POST(await signed("https://x.test/w", body, { tamper: true }))).status).toBe(401);
    expect((await telnyxRoute.POST(await signed("https://x.test/w", body, { ts: Math.floor(Date.now() / 1000) - 600 }))).status).toBe(401);
    expect((await toolRoute.POST(json("POST", { called: LINE_A }))).status).toBe(401);
    expect(await rootDb().find("bp_webhook_events")).toEqual([]);
  });
  it("works a repeated event once", async () => {
    await ring({}, "same"); await ring({}, "same");
    expect(actions()).toEqual(["answer"]);
    expect(await rootDb().find("bp_calls")).toHaveLength(1);
  });
  it("asks for a failed event again, then finishes it", async () => {
    answer = (s) => (s.path.endsWith("/answer") ? Response.json({}, { status: 500 }) : undefined);
    expect((await ring({}, "flaky")).status).toBe(500);
    answer = null;
    expect((await ring({}, "flaky")).status).toBe(200);
    expect((await rootDb().one("bp_webhook_events", { id: "telnyx:flaky" }))).toMatchObject({ status: "done", attempts: 2 });
    expect(await rootDb().find("bp_calls")).toHaveLength(1);
  });
  it("guards the retry tick", async () => {
    expect((await tickRoute.POST(json("POST"))).status).toBe(401);
    expect((await tickRoute.POST(new Request("https://x.test", { method: "POST", headers: { authorization: "Bearer tick" } }))).status).toBe(200);
  });
});

describe("calls", () => {
  it("takes a voicemail, bills it once and texts back once", async () => {
    await rootDb().update("bp_tenants", { id: "ta" }, { settings: { ...DEFAULT_SETTINGS, textBack: { on: true, body: "Sorry we missed you" } } });
    await ring();
    await event("call.answered", { call_session_id: "s1", call_control_id: "c1", client_state: state({ s: "s1", leg: "a", f: "voicemail" }) });
    await event("call.speak.ended", { call_session_id: "s1", call_control_id: "c1", client_state: state({ s: "s1", leg: "a", f: "voicemail" }) });
    await event("call.recording.saved", { call_session_id: "s1", call_control_id: "c1", client_state: state({ s: "s1", leg: "a", f: "voicemail" }), recording_urls: { mp3: "https://files.test/a.mp3" } });
    await hangup(); await hangup();
    expect(actions()).toEqual(["answer", "speak", "record_start", "hangup"]);
    expect(await theCall()).toMatchObject({ status: "voicemail", voicemail: true, duration_secs: 70, tenant_id: "ta", text_back: "sent" });
    expect((await rootDb().find("bp_usage", { eq: { kind: "call_minutes" } })).map((u) => u.qty)).toEqual([2]);
    expect(sent.filter((s) => s.path === "/messages")).toHaveLength(1);
  });
  it("sends an unanswered forward to voicemail", async () => {
    await routing("n-ta", "forward", "+19375550118");
    await ring();
    await event("call.answered", { call_session_id: "s1", call_control_id: "c1", client_state: state({ s: "s1", leg: "a", f: "forward", to: "+19375550118" }) });
    await event("call.hangup", { call_session_id: "s1", call_control_id: "c2", client_state: state({ s: "s1", leg: "b", f: "forward", a: "c1" }) });
    expect(actions()).toEqual(["answer", "transfer", "speak"]);
    expect((await theCall()).ended_at).toBeNull();
  });
  it("ends the caller's leg after a forwarded person hangs up", async () => {
    await routing("n-ta", "forward", "+19375550118");
    await ring();
    await event("call.bridged", { call_session_id: "s1", call_control_id: "c1", client_state: state({ s: "s1", leg: "a", f: "forward" }) });
    await event("call.hangup", { call_session_id: "s1", call_control_id: "c2", client_state: state({ s: "s1", leg: "b", f: "forward", a: "c1" }) });
    await hangup();
    expect(actions()).toEqual(["answer", "hangup"]);
    expect(await theCall()).toMatchObject({ status: "completed", handled_by: "person" });
  });
  const ai = async () => {
    await routing("n-ta", "ai");
    await rootDb().insert("bp_assistants", { tenant_id: "ta", number_id: "n-ta", enabled: true, sync_status: "live", telnyx_assistant_id: "as1", config: DEFAULT_ASSISTANT });
    await ring();
    return event("call.answered", { call_session_id: "s1", call_control_id: "c1", client_state: state({ s: "s1", leg: "a", f: "ai" }) });
  };
  it("rings your phone, then hands an unanswered call to the receptionist", async () => {
    await ai(); sent = []; await rootDb().update("bp_calls", { session_id: "s1" }, { handled_by: "", flow: "forward" });
    await routing("n-ta", "forward", "+19375550118", "ai");
    await event("call.hangup", { call_session_id: "s1", call_control_id: "c2", client_state: state({ s: "s1", leg: "b", f: "forward", a: "c1" }) });
    expect(sent.map((s) => s.path)).toEqual(["/calls/c1/actions/ai_assistant_start"]);
    expect(await theCall()).toMatchObject({ handled_by: "ai", flow: "ai" });
  });
  it("uses voicemail instead when her minutes have run out", async () => {
    await ai(); sent = []; await rootDb().update("bp_calls", { session_id: "s1" }, { handled_by: "" });
    await rootDb().insert("bp_usage", { tenant_id: "ta", kind: "ai_minutes", source_id: "old", qty: 300 });
    await routing("n-ta", "forward", "+19375550118", "ai");
    await event("call.hangup", { call_session_id: "s1", call_control_id: "c2", client_state: state({ s: "s1", leg: "b", f: "forward", a: "c1" }) });
    expect(actions()).toEqual(["speak"]);
  });
  it("lets the receptionist answer, keeps the words, and closes the line", async () => {
    await ai();
    await event("call.conversation.ended", { call_session_id: "s1", call_control_id: "c1", client_state: state({ s: "s1", leg: "a", f: "ai" }), duration_sec: 61, conversation_id: "cv", messages: [{ role: "assistant", content: "Hello" }, { role: "user", content: "Leak!" }] });
    expect(actions()).toEqual(["answer", "ai_assistant_start", "hangup"]);
    expect(await theCall()).toMatchObject({ handled_by: "ai", ai_secs: 61, transcript: [{ role: "receptionist", text: "Hello" }, { role: "caller", text: "Leak!" }] });
    expect((await rootDb().find("bp_usage", { eq: { kind: "ai_minutes" } }))[0].qty).toBe(2);
  });
  it("falls back to voicemail when the receptionist cannot start", async () => {
    answer = (s) => (s.path.endsWith("ai_assistant_start") ? Response.json({ errors: [{ detail: "no" }] }, { status: 500 }) : undefined);
    expect((await ai()).status).toBe(200);
    expect(actions()).toEqual(["answer", "ai_assistant_start", "speak"]);
    expect((await theCall()).handled_by).toBe("");
  });
  it("turns away calls to a lapsed account without answering", async () => {
    await rootDb().update("bp_subscriptions", { tenant_id: "ta" }, { status: "canceled" });
    await ring();
    expect(actions()).toEqual(["reject"]);
  });
  it("saves what the receptionist takes, once, for the number that was called", async () => {
    const lead = { tool: "save_lead", called: LINE_A, caller: CALLER, call: "c1", name: "Dana", reason: "Leak" };
    for (let i = 0; i < 2; i++) expect((await toolRoute.POST(await signed("https://x.test/t", lead))).status).toBe(200);
    expect(await rootDb().find("bp_requests")).toMatchObject([{ tenant_id: "ta", kind: "lead", data: { name: "Dana", reason: "Leak" } }]);
    expect(await rootDb().one("bp_contacts", { tenant_id: "ta", e164: CALLER })).toMatchObject({ name: "Dana" });
  });
  it("rings your phone first on an outgoing call", async () => {
    expect((await callsRoute.POST(json("POST", { numberId: "n-ta", to: CALLER, myPhone: "937 555 0100" }))).status).toBe(200);
    expect(sent.at(-1)).toMatchObject({ path: "/calls", body: { to: "+19375550100", from: LINE_A } });
    const cs = sent.at(-1)!.body.client_state;
    await event("call.answered", { call_session_id: "sess-out", call_control_id: "cc-out", client_state: cs });
    expect(sent.at(-1)).toMatchObject({ path: "/calls/cc-out/actions/transfer", body: { to: CALLER, from: LINE_A } });
  });
});

describe("texts", () => {
  it("never texts someone who replied STOP", async () => {
    await event("message.received", { id: "m1", from: { phone_number: CALLER }, to: [{ phone_number: LINE_A }], text: "STOP", parts: 1 });
    const r = await messagesRoute.POST(json("POST", { numberId: "n-ta", to: CALLER, text: "hi" }));
    expect(r.status).toBe(409); expect(sent).toEqual([]);
    await event("message.received", { id: "m2", from: { phone_number: CALLER }, to: [{ phone_number: LINE_A }], text: "start", parts: 1 });
    expect((await messagesRoute.POST(json("POST", { numberId: "n-ta", to: CALLER, text: "hi" }))).status).toBe(200);
  });
  it("answers HELP with who is texting, and never after STOP", async () => {
    const from = { from: { phone_number: CALLER }, to: [{ phone_number: LINE_A }], parts: 1 };
    await event("message.received", { id: "h1", ...from, text: "HELP" });
    expect(sent).toHaveLength(1); expect(sent[0].body.text).toMatch(/for help\. Reply STOP/);
    await event("message.received", { id: "h2", ...from, text: "stop" });
    await event("message.received", { id: "h3", ...from, text: "help" });
    expect(sent).toHaveLength(1);
  });
  it("auto-replies once, not in a loop", async () => {
    await rootDb().update("bp_tenants", { id: "ta" }, { settings: { ...DEFAULT_SETTINGS, autoReply: { when: "always", body: "Got it" } } });
    for (const id of ["m1", "m2", "m3"]) await event("message.received", { id, from: { phone_number: CALLER }, to: [{ phone_number: LINE_A }], text: "hello", parts: 1 });
    expect(sent.filter((s) => s.path === "/messages")).toHaveLength(1);
  });
  it("keeps a refused text and says why", async () => {
    answer = (s) => (s.path === "/messages" ? Response.json({ errors: [{ detail: "Not registered" }] }, { status: 400 }) : undefined);
    const r = await messagesRoute.POST(json("POST", { numberId: "n-ta", to: CALLER, text: "hi" }));
    expect(r.status).toBe(502); expect((await r.json()).error).toContain("Not registered");
    expect(await rootDb().find("bp_messages")).toMatchObject([{ status: "failed", error: "Not registered" }]);
  });
});

describe("buying numbers", () => {
  const order = (x: Row = {}) => rootDb().insert("bp_number_orders", { id: "o1", tenant_id: "ta", e164: "+19375550199", number_type: "local", status: "queued", ...x });
  beforeEach(() => rootDb().update("bp_subscriptions", { tenant_id: "ta" }, { stripe_subscription_id: null }));
  it("asks before adding a charge, then buys", async () => {
    await rootDb().update("bp_subscriptions", { tenant_id: "ta" }, { plan_id: "starter" });
    const first = await numbersRoute.POST(json("POST", { number: "+19375550199" }));
    expect(first.status).toBe(409); expect((await first.json()).code).toBe("extra_charge"); expect(buys()).toBe(0);
    const r = await (await numbersRoute.POST(json("POST", { number: "+19375550199", acceptExtra: true }))).json();
    expect(r.order.status).toBe("active"); expect(buys()).toBe(1);
  });
  it("does not buy twice after a crash between buying and saving", async () => {
    await order();
    orders.push({ id: "ord-old", status: "success", customer_reference: "o1" }); owned.push({ id: "pn9", phone_number: "+19375550199", status: "active" });
    await provision("o1");
    expect(buys()).toBe(0);
    expect(await rootDb().one("bp_numbers", { e164: "+19375550199" })).toMatchObject({ tenant_id: "ta", telnyx_id: "pn9" });
  });
  it("buys once when two workers race", async () => {
    await order(); await Promise.all([provision("o1"), provision("o1"), provision("o1")]);
    expect(buys()).toBe(1); expect(await rootDb().find("bp_numbers", { eq: { e164: "+19375550199" } })).toHaveLength(1);
  });
  it("retries an outage and gives up on a refusal", async () => {
    await order();
    answer = (s) => (s.path === "/number_orders" && s.method === "POST" ? Response.json({}, { status: 503 }) : undefined);
    await provision("o1"); expect((await rootDb().one("bp_number_orders", { id: "o1" }))!.status).toBe("queued");
    answer = (s) => (s.path === "/number_orders" && s.method === "POST" ? Response.json({ errors: [{ detail: "Taken" }] }, { status: 422 }) : undefined);
    await tick(); expect(await rootDb().one("bp_number_orders", { id: "o1" })).toMatchObject({ status: "failed", error: "Taken" });
    expect(await rootDb().one("bp_numbers", { e164: "+19375550199" })).toBeNull();
  });
  it("picks up an order whose worker died", async () => {
    await order({ status: "ordering", updated_at: new Date(Date.now() - 600_000).toISOString() });
    await tick(); expect((await rootDb().one("bp_number_orders", { id: "o1" }))!.status).toBe("active");
  });
  it("releases only with the last four digits, and only once at the network", async () => {
    expect((await numberRoute.DELETE(json("DELETE", { lastFour: "9999" }), at("n-ta"))).status).toBe(400);
    expect(sent).toEqual([]);
    expect((await numberRoute.DELETE(json("DELETE", { lastFour: "0142" }), at("n-ta"))).status).toBe(200);
    expect(sent.filter((s) => s.method === "DELETE").map((s) => s.path)).toEqual(["/phone_numbers/pn-ta"]);
  });
});

describe("paying", () => {
  const sub = { id: "sub_1", status: "active", metadata: { tenant: "tc" }, cancel_at_period_end: false, items: { data: [{ id: "si", quantity: 1, current_period_start: 1798600000, current_period_end: 1801200000, price: { metadata: { bp_kind: "plan", bp_plan: "business" } } }] } };
  const checkout = vi.fn(async () => ({ id: "cs_1", url: "https://pay.test" })), items = vi.fn(async () => ({})), expire = vi.fn(async () => ({})); let paidFor = "open";
  const hook = (ev: Row) => { (pay.api.webhooks as Row) = { constructEventAsync: async () => ev }; return stripeRoute.POST(json("POST", {})); };
  beforeEach(async () => {
    checkout.mockClear(); items.mockClear(); expire.mockClear(); paidFor = "open";
    Object.assign(pay.api, { prices: { list: async () => ({ data: [{ id: "price_1" }] }) }, customers: { create: async () => ({ id: "cus_1" }) }, checkout: { sessions: { create: checkout, retrieve: async () => ({ status: paidFor }), expire } }, subscriptions: { retrieve: async () => sub }, invoiceItems: { create: items }, webhooks: { constructEventAsync: async () => { throw new Error("bad"); } } });
    user.current = { id: "user-c", email: "c@example.test" };
    await rootDb().insert("bp_tenants", { id: "tc", owner_user_id: "user-c", name: "Shop C", settings: DEFAULT_SETTINGS });
    await rootDb().insert("bp_members", { tenant_id: "tc", user_id: "user-c", role: "owner" });
  });
  it("opens one payment page at a time, and none after a payment", async () => {
    expect((await start()).status).toBe(200); expect((await start()).status).toBe(200);
    expect(expire).toHaveBeenCalledTimes(1);
    expect((await rootDb().find("bp_number_orders")).map((o) => o.status).sort()).toEqual(["awaiting_payment", "canceled"]);
    paidFor = "complete"; checkout.mockClear();
    expect((await start()).status).toBe(409); expect(checkout).not.toHaveBeenCalled();
  });
  const start = () => checkoutRoute.POST(json("POST", { plan: "business", number: "+19375550199" }));
  it("takes no money until the phone network and Stripe are both connected", async () => {
    vi.stubEnv("TELNYX_API_KEY", ""); expect((await start()).status).toBe(503);
    vi.stubEnv("TELNYX_API_KEY", "test"); vi.stubEnv("BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET", ""); expect((await start()).status).toBe(503);
    expect(checkout).not.toHaveBeenCalled(); expect(await rootDb().find("bp_number_orders")).toEqual([]);
  });
  it("refuses a number that has gone, before payment", async () => {
    answer = (s) => (s.path === "/available_phone_numbers" ? ok([]) : undefined);
    expect((await start()).status).toBe(409); expect(checkout).not.toHaveBeenCalled();
  });
  it("turns one payment into one plan and one number, even when Stripe repeats itself", async () => {
    expect((await (await start()).json()).url).toBe("https://pay.test"); expect(buys()).toBe(0);
    const [o] = await rootDb().find("bp_number_orders");
    const done = (id: string) => ({ id, type: "checkout.session.completed", data: { object: { metadata: { tenant: "tc", order: o.id }, subscription: "sub_1", payment_status: "paid" } } });
    for (const id of ["e1", "e1", "e2"]) expect((await hook(done(id))).status).toBe(200);
    expect(buys()).toBe(1);
    expect(await rootDb().one("bp_subscriptions", { tenant_id: "tc" })).toMatchObject({ plan_id: "business", status: "active" });
    expect(await rootDb().one("bp_numbers", { tenant_id: "tc" })).toMatchObject({ e164: "+19375550199", status: "active" });
  });
  it("refuses an unsigned payment event", async () => expect((await stripeRoute.POST(json("POST", {}))).status).toBe(401));
  it("adds usage above the plan to the renewal invoice, and logs failed cards", async () => {
    await rootDb().insert("bp_subscriptions", { tenant_id: "tc", plan_id: "business", status: "active", stripe_subscription_id: "sub_1" });
    await rootDb().insert("bp_usage", { tenant_id: "tc", kind: "texts", source_id: "x", qty: 1100, at: "2026-12-10T00:00:00.000Z" });
    await rootDb().insert("bp_usage", { tenant_id: "tb", kind: "texts", source_id: "y", qty: 9000, at: "2026-12-10T00:00:00.000Z" });
    const inv = { id: "in_1", status: "draft", billing_reason: "subscription_cycle", customer: "cus_1", period_start: Date.parse("2026-12-01") / 1000, period_end: Date.parse("2026-12-31") / 1000, amount_due: 4200, amount_paid: 4200, parent: { subscription_details: { subscription: "sub_1" } } };
    await hook({ id: "i1", type: "invoice.created", data: { object: inv } });
    expect(items).toHaveBeenCalledTimes(1);
    expect(items).toHaveBeenCalledWith(expect.objectContaining({ amount: 300, invoice: "in_1" }), { idempotencyKey: "bp_over_in_1_texts" });
    await hook({ id: "i2", type: "invoice.payment_failed", data: { object: inv } });
    expect(await rootDb().one("bp_payments", { id: "in_1" })).toMatchObject({ status: "failed", tenant_id: "tc" });
    await hook({ id: "i3", type: "invoice.paid", data: { object: inv } }); await hook({ id: "i4", type: "invoice.payment_failed", data: { object: inv } });
    expect(await rootDb().one("bp_payments", { id: "in_1" })).toMatchObject({ status: "paid" });
  });
});

describe("the receptionist", () => {
  it("goes live, and learns new opening hours", async () => {
    const r = await (await receptionistRoute.PUT(json("PUT", { numberId: "n-ta", config: DEFAULT_ASSISTANT, enabled: true }))).json();
    expect(r.receptionist.state).toBe("live"); expect(sent.at(-1)!.path).toBe("/ai/assistants");
    expect((await settingsRoute.PATCH(json("PATCH", { settings: { hours: { 0: { open: "10:00", close: "12:00" } } } }))).status).toBe(200);
    expect(sent.at(-1)!.path).toBe("/ai/assistants/as1"); expect(sent.at(-1)!.body.instructions).toContain("Sunday: 10:00 to 12:00");
  });
  it("says so when the network refuses, or is not connected yet", async () => {
    answer = () => Response.json({ errors: [{ detail: "Bad voice" }] }, { status: 422 });
    expect((await (await receptionistRoute.PUT(json("PUT", { numberId: "n-ta", config: DEFAULT_ASSISTANT }))).json()).receptionist).toMatchObject({ state: "error", problem: "Bad voice" });
    vi.stubEnv("TELNYX_API_KEY", "");
    expect((await (await receptionistRoute.PUT(json("PUT", { numberId: "n-ta", config: DEFAULT_ASSISTANT }))).json()).receptionist.state).toBe("draft");
  });
  it("needs the right plan", async () => {
    await rootDb().update("bp_subscriptions", { tenant_id: "ta" }, { plan_id: "starter" });
    expect((await receptionistRoute.PUT(json("PUT", { numberId: "n-ta", config: DEFAULT_ASSISTANT }))).status).toBe(402);
  });
});

describe("telling the team", () => {
  const all = { missed: true, voicemail: true, ai: true, appointment: true };
  const alerts = [{ name: "Sam", to: "+19375550186", on: all }, { name: "Jo", to: "jo@example.test", on: all }];
  beforeEach(() => rootDb().update("bp_tenants", { id: "ta" }, { settings: { ...DEFAULT_SETTINGS, alerts } }));
  it("texts and emails a missed call once, and keeps alerts out of the inbox and contacts", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_x"); vi.stubEnv("BUSINESS_PHONE_EMAIL_FROM", "Line <a@example.test>");
    const mails: string[] = [];
    vi.stubGlobal("fetch", async (u: string, i?: RequestInit) => { if (String(u).includes("resend")) { mails.push(String(JSON.parse(String(i?.body)).to)); return new Response("{}"); } return fakeFetch(u, i); });
    await ring(); await hangup({}, "h1"); await hangup({}, "h1");
    const texts = sent.filter((s) => s.path === "/messages");
    expect(texts.map((t) => t.body.to)).toEqual(["+19375550186"]); expect(texts[0].body.text).toContain("Missed call from (937) 555-0163"); expect(mails).toEqual(["jo@example.test"]);
    expect((await (await messagesRoute.GET(json("GET"))).json()).threads).toEqual([]);
    expect((await rootDb().find("bp_contacts")).map((c) => c.e164)).toEqual([CALLER]);
  });
  it("logs an email alert that could not go because email is not connected", async () => {
    await ring(); await hangup();
    expect((await rootDb().find("bp_logs")).some((l) => String(l.message).includes("email is not connected"))).toBe(true);
  });
});

describe("requests, support and the line check", () => {
  it("confirms an appointment only after the text really went", async () => {
    const r = await tenantDb("ta").insert("bp_requests", { kind: "appointment", source_id: "r1", contact_e164: CALLER, data: { date: "2026-12-31", time: "08:00" } });
    const go = () => requestsRoute.PATCH(json("PATCH", { id: r.id, status: "confirmed", text: "See you at 8 AM", numberId: "n-ta" }));
    answer = (s) => (s.path === "/messages" ? Response.json({ errors: [{ detail: "Blocked" }] }, { status: 422 }) : undefined);
    expect((await go()).status).toBe(502); expect((await rootDb().one("bp_requests", { id: r.id }))!.status).toBe("new");
    answer = null; expect((await (await go()).json()).request.status).toBe("confirmed");
    user.current = B; expect((await requestsRoute.PATCH(json("PATCH", { id: r.id, status: "done" }))).status).toBe(404);
  });
  it("keeps an urgent support request urgent", async () => {
    expect((await supportRoute.POST(json("POST", { subject: "Down", text: "No calls", urgent: true }))).status).toBe(200);
    expect((await rootDb().find("bp_tickets"))[0].urgent).toBe(true);
  });
  it("says what is wrong with a line, and changes nothing", async () => {
    owned.push({ id: "pn1", phone_number: LINE_A, status: "active", connection_id: "other", messaging_profile_id: "mp" });
    const c = await (await checkRoute.GET(json("GET"), at("n-ta"))).json();
    expect(c.ok).toBe(false); expect(c.items.filter((i: Row) => !i.ok).map((i: Row) => i.what)).toEqual(["Calls reach this account", "Texts you send are approved by the carriers"]);
    expect(sent.every((s) => s.method === "GET")).toBe(true);
    expect((await checkRoute.GET(json("GET"), at("n-tb"))).status).toBe(404);
  });
  it("remembers the phone to ring", async () => {
    expect((await meRoute.PATCH(json("PATCH", { ringPhone: "(937) 555-0186" }))).status).toBe(200);
    expect((await (await meRoute.GET()).json()).ringPhone).toBe("+19375550186");
    expect((await meRoute.PATCH(json("PATCH", { ringPhone: "911" }))).status).toBe(400);
  });
  it("plays a voice sample only on the right plan, and only a Telnyx voice", async () => {
    const hear = (v: string) => sampleRoute.GET(json("GET", undefined, `https://x.test/s?voice=${v}&text=Hi`));
    expect((await hear("Telnyx.KokoroTTS.af_heart")).headers.get("content-type")).toBe("audio/mpeg");
    expect((await hear("https://evil.test")).status).toBe(400);
    await rootDb().update("bp_subscriptions", { tenant_id: "ta" }, { plan_id: "starter" });
    expect((await hear("Telnyx.KokoroTTS.af_heart")).status).toBe(402);
  });
});

describe("the owner's side", () => {
  const act = (b: Row) => adminRoute.POST(json("POST", b)), view = async () => (await (await adminRoute.GET(json("GET"))).json());
  beforeEach(() => { user.current = OWNER; });
  it("pauses the card with the service, and says so when Stripe does not answer", async () => {
    const update = vi.fn(async () => ({})); Object.assign(pay.api, { subscriptions: { update } });
    await rootDb().update("bp_subscriptions", { tenant_id: "ta" }, { stripe_subscription_id: "sub_a" });
    expect(await (await act({ action: "account", id: "ta", status: "suspended" })).json()).toEqual({ ok: true, billing: true });
    expect(update).toHaveBeenLastCalledWith("sub_a", { pause_collection: { behavior: "void" } });
    await act({ action: "account", id: "ta", status: "active" }); expect(update).toHaveBeenLastCalledWith("sub_a", { pause_collection: "" });
    update.mockRejectedValueOnce(new Error("down"));
    expect((await (await act({ action: "account", id: "ta", status: "suspended" })).json()).warning).toContain("still charging");
    expect((await rootDb().one("bp_tenants", { id: "ta" }))!.status).toBe("suspended");
  });
  it("counts what customers really pay, not today's price", async () => {
    await rootDb().update("bp_subscriptions", { tenant_id: "ta" }, { price_cents: 5000 });
    const list = await plans(), ai = list.find((p) => p.id === "ai")!.price_cents;
    expect((await view()).totals.mrrCents).toBe(5000 + ai);
    await rootDb().update("bp_tenants", { id: "tb" }, { status: "suspended" });
    expect((await view()).totals.mrrCents).toBe(5000);
  });
  it("tests a connection by asking the service", async () => {
    expect(await (await act({ action: "test", what: "telnyx" })).json()).toEqual({ ok: true, message: "Telnyx answered. 0 numbers are in your account." });
    answer = () => Response.json({ errors: [{ detail: "Bad key" }] }, { status: 401 });
    expect((await (await act({ action: "test", what: "telnyx" })).json()).ok).toBe(false);
    user.current = A; expect((await act({ action: "test", what: "telnyx" })).status).toBe(403);
  });
  it("sets where texting registration stands", async () => {
    expect((await act({ action: "texting", id: "ta", status: "approved" })).status).toBe(200);
    expect((await rootDb().one("bp_tenants", { id: "ta" }))!.texting).toBe("approved");
    expect((await act({ action: "texting", id: "ta", status: "maybe" })).status).toBe(400);
  });
});
