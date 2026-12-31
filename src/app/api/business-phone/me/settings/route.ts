import { cleanSettings } from "@/lib/business-phone/settings";
import { body, HttpError, requireTenant, route, withDefaults } from "@/lib/business-phone/server/access";
import { resyncAll } from "@/lib/business-phone/server/assistants";
import { rootDb } from "@/lib/business-phone/server/db";
import type { Tenant } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

export const PATCH = route("setup", async (req: Request) => {
  const s = await requireTenant("admin"), b = await body(req);
  const r = cleanSettings(b.settings, s.tenant.settings);
  if ("error" in r) throw new HttpError(400, r.error);
  const name = b.name === undefined ? s.tenant.name : String(b.name).trim().slice(0, 80);
  if (name.length < 2) throw new HttpError(400, "Enter your business name.");
  const [t] = await rootDb().update<Tenant>("bp_tenants", { id: s.tenant.id }, { name, settings: r.settings });
  const failed = await resyncAll(withDefaults(t));
  return { name: t.name, settings: t.settings, warning: failed ? "Saved, but a receptionist did not get the change. Open AI Receptionist and save it again." : null };
});
