// Telnyx API v2. Server only: the key is read here and never leaves.
// Nothing in this file pretends. Without a key every call throws NotConnected.

import "server-only";

export class NotConnected extends Error {
  constructor(what = "Telnyx") { super(`${what} is not connected yet.`); }
}
export class TelnyxError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

const key = () => process.env.TELNYX_API_KEY?.trim() ?? "";
export const telnyxReady = () => Boolean(key());
export const telnyxSigned = () => Boolean(process.env.TELNYX_PUBLIC_KEY?.trim());

export async function telnyx<T = unknown>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  if (!key()) throw new NotConnected();
  const res = await fetch(`https://api.telnyx.com/v2${path}`, {
    method, headers: { authorization: `Bearer ${key()}`, "content-type": "application/json", accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
  const textBody = await res.text();
  let json: { errors?: { code?: string; title?: string; detail?: string }[] } = {};
  try { json = textBody ? JSON.parse(textBody) : {}; } catch { /* a gateway page, reported by status below */ }
  if (!res.ok) {
    const e = json.errors?.[0];
    throw new TelnyxError(res.status, e?.code ?? "", e?.detail || e?.title || `Telnyx answered ${res.status}.`);
  }
  return json as T;
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Ed25519 over `timestamp|raw body`, at most five minutes old. */
export async function verifyTelnyx(raw: string, headers: Headers, now = Date.now()): Promise<boolean> {
  const pub = process.env.TELNYX_PUBLIC_KEY?.trim(), sig = headers.get("telnyx-signature-ed25519"), ts = headers.get("telnyx-timestamp");
  if (!pub || !sig || !ts || !/^\d+$/.test(ts) || Math.abs(now / 1000 - Number(ts)) > 300) return false;
  try {
    const k = await crypto.subtle.importKey("raw", bytes(pub), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify("Ed25519", k, bytes(sig), new TextEncoder().encode(`${ts}|${raw}`));
  } catch { return false; }
}

// ----- numbers -------------------------------------------------------------

export interface AvailableNumber { e164: string; type: "local" | "toll_free"; place: string; monthlyCost: number; upfrontCost: number; sms: boolean; voice: boolean }
interface RawAvailable { phone_number: string; region_information?: { region_type: string; region_name: string }[]; cost_information?: { upfront_cost?: string; monthly_cost?: string }; features?: { name: string }[] }

export async function searchNumbers(o: { type: "local" | "toll_free"; areaCode?: string; city?: string; state?: string; exact?: string }): Promise<AvailableNumber[]> {
  const q = new URLSearchParams({ "filter[country_code]": "US", "filter[phone_number_type]": o.type, "filter[limit]": "30", "filter[best_effort]": "false" });
  if (o.areaCode) q.set("filter[national_destination_code]", o.areaCode);
  if (o.city) q.set("filter[locality]", o.city);
  if (o.state) q.set("filter[administrative_area]", o.state);
  if (o.exact) q.set("filter[phone_number][contains]", o.exact.replace(/^\+1/, ""));
  const r = await telnyx<{ data?: RawAvailable[] }>("GET", `/available_phone_numbers?${q}`);
  return (r.data ?? []).map((n) => {
    const region = (t: string) => n.region_information?.find((x) => x.region_type === t)?.region_name ?? "";
    const has = (f: string) => Boolean(n.features?.some((x) => x.name === f));
    return { e164: n.phone_number, type: o.type, place: [region("rate_center") || region("location"), region("state")].filter(Boolean).join(", "),
      monthlyCost: Number(n.cost_information?.monthly_cost ?? 0), upfrontCost: Number(n.cost_information?.upfront_cost ?? 0), sms: has("sms"), voice: has("voice") };
  });
}

export interface TelnyxOrder { id: string; status: "pending" | "success" | "failure"; requirements_met?: boolean; customer_reference?: string; phone_numbers?: { phone_number: string; status?: string }[] }
export const orderNumber = async (e164: string, reference: string, connectionId: string, messagingProfileId: string) =>
  (await telnyx<{ data: TelnyxOrder }>("POST", "/number_orders", { phone_numbers: [{ phone_number: e164 }], connection_id: connectionId, messaging_profile_id: messagingProfileId, customer_reference: reference })).data;
export const getOrder = async (id: string) => (await telnyx<{ data: TelnyxOrder }>("GET", `/number_orders/${encodeURIComponent(id)}`)).data;
/** Finds an order we already placed, so a retry after a crash never buys twice. */
export const findOrder = async (reference: string) =>
  (await telnyx<{ data?: TelnyxOrder[] }>("GET", `/number_orders?filter[customer_reference]=${encodeURIComponent(reference)}`)).data?.find((o) => o.customer_reference === reference && o.status !== "failure") ?? null;

export interface OwnedNumber { id: string; phone_number: string; status: string; phone_number_type?: string; connection_id?: string; messaging_profile_id?: string }
export const findOwned = async (e164: string) =>
  (await telnyx<{ data?: OwnedNumber[] }>("GET", `/phone_numbers?filter[phone_number]=${encodeURIComponent(e164)}`)).data?.find((n) => n.phone_number === e164) ?? null;
export async function listOwned(): Promise<OwnedNumber[]> {
  const out: OwnedNumber[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await telnyx<{ data?: OwnedNumber[]; meta?: { total_pages?: number } }>("GET", `/phone_numbers?page[size]=250&page[number]=${page}`);
    out.push(...(r.data ?? []));
    if (page >= (r.meta?.total_pages ?? 1)) break;
  }
  return out;
}
/** Points a number at our call handler and our texting profile. */
export async function connectNumber(id: string, connectionId: string, messagingProfileId: string) {
  await telnyx("PATCH", `/phone_numbers/${encodeURIComponent(id)}`, { connection_id: connectionId });
  await telnyx("PATCH", `/phone_numbers/${encodeURIComponent(id)}/messaging`, { messaging_profile_id: messagingProfileId });
}
export const releaseNumber = (id: string) => telnyx("DELETE", `/phone_numbers/${encodeURIComponent(id)}`);

// ----- calls, texts, receptionists ------------------------------------------

export const callAction = (control: string, action: string, body: Record<string, unknown>) =>
  telnyx("POST", `/calls/${encodeURIComponent(control)}/actions/${action}`, body);
export const dial = async (body: Record<string, unknown>) =>
  (await telnyx<{ data: { call_control_id: string; call_session_id: string } }>("POST", "/calls", body)).data;
export const sendText = async (from: string, to: string, body: string, profileId: string) =>
  (await telnyx<{ data: { id: string } }>("POST", "/messages", { from, to, text: body, messaging_profile_id: profileId })).data;

/** Create with no id, update with one. The reply is the assistant itself, not wrapped in `data`. */
export async function saveAssistant(id: string | null, payload: unknown): Promise<string> {
  const r = await telnyx<{ id?: string; data?: { id?: string } }>("POST", id ? `/ai/assistants/${encodeURIComponent(id)}` : "/ai/assistants", payload);
  const got = r.id ?? r.data?.id ?? id;
  if (!got) throw new Error("Telnyx saved the receptionist but sent back no id.");
  return got;
}
export const deleteAssistant = (id: string) => telnyx("DELETE", `/ai/assistants/${encodeURIComponent(id)}`);

/** One spoken line, as an mp3. */
export async function speak(voice: string, text: string): Promise<ArrayBuffer> {
  if (!key()) throw new NotConnected();
  const res = await fetch("https://api.telnyx.com/v2/text-to-speech/speech", { method: "POST", headers: { authorization: `Bearer ${key()}`, "content-type": "application/json" }, body: JSON.stringify({ voice, text }), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new TelnyxError(res.status, "", `The voice could not be played (${res.status}).`);
  return res.arrayBuffer();
}

export interface Voice { id: string; name: string; language?: string; gender?: string; accent?: string }
export async function listVoices(): Promise<Voice[]> {
  const r = await telnyx<{ voices?: Voice[] }>("GET", "/text-to-speech/voices?provider=telnyx");
  return (r.voices ?? []).filter((v) => v.id && v.name);
}
