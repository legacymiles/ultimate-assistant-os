// US and Canada numbers only: that is what the plans sell.

/** Anything a person types becomes +1XXXXXXXXXX, or null when it is not a real number. */
export function toE164(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+") && !digits.startsWith("1")) return null;
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  // Area code and exchange never start with 0 or 1; N11 is not an area code.
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(ten) || /^[2-9]11/.test(ten)) return null;
  return `+1${ten}`;
}

export function pretty(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** 900 and 976 are premium-rate: forwarding there would bill the platform. */
export function safeToDial(e164: string | null): e164 is string {
  return Boolean(e164 && toE164(e164) === e164 && !/^\+1(900|\d{3}976)/.test(e164));
}

export function areaCode(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  return /^[2-9]\d{2}$/.test(d) && !/11$/.test(d) ? d : null;
}

const STOP = new Set(["stop", "stopall", "unsubscribe", "cancel", "end", "quit"]);
const START = new Set(["start", "unstop", "yes"]);
const HELP = new Set(["help", "info"]);
export function consentWord(body: string): "stop" | "start" | "help" | null {
  const w = body.trim().toLowerCase().replace(/[.!]+$/, "");
  return STOP.has(w) ? "stop" : START.has(w) ? "start" : HELP.has(w) ? "help" : null;
}
