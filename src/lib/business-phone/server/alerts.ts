// Tells the people a business chose that something happened. Best effort: a
// failed alert is logged and never stops the call it is about.

import "server-only";
import type { AlertEvent, PhoneNumber, Tenant } from "../types";
import { account, HttpError } from "./access";
import { mail } from "./mail";
import { send } from "./messages";
import { log, logError } from "./platform";

export async function alertTeam(tenant: Tenant, number: PhoneNumber, event: AlertEvent, line: string, path = "/dashboard/calls"): Promise<void> {
  const people = (tenant.settings.alerts ?? []).filter((a) => a.on[event]);
  if (!people.length || tenant.status !== "active" || !(await account(tenant)).limits) return;
  await Promise.all(people.map(async (a) => {
    try {
      if (!a.to.includes("@")) await send(tenant, number, a.to, `${tenant.name}: ${line}`, "alert");
      else if (!(await mail(a.to, line, [line, `This was on ${number.label || "your number"}.`], { label: "Open it", path }))) await log("warn", "calls", "An email alert was not sent because email is not connected.", tenant.id);
    } catch (e) { if (e instanceof HttpError) await log("warn", "calls", `An alert to ${a.name} was not sent: ${e.message}`, tenant.id); else await logError("calls", e, tenant.id); }
  }));
}
