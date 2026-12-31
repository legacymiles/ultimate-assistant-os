import type Stripe from "stripe";
import { route } from "@/lib/business-phone/server/access";
import { handleStripe, stripe, stripeReady, stripeWebhookSecret } from "@/lib/business-phone/server/billing";
import { provision } from "@/lib/business-phone/server/provision";
import { receive } from "@/lib/business-phone/server/webhooks";

export const dynamic = "force-dynamic";

export const POST = route("webhooks", async (req: Request) => {
  if (!stripeReady()) return Response.json({ error: "Stripe is not connected." }, { status: 503 });
  let ev: Stripe.Event;
  try { ev = await stripe().webhooks.constructEventAsync(await req.text(), req.headers.get("stripe-signature") ?? "", stripeWebhookSecret()); }
  catch { return Response.json({ error: "Bad signature." }, { status: 401 }); }
  return receive("stripe", ev.id, ev.type, async () => {
    const r = await handleStripe(ev);
    if (r.provision) await provision(r.provision);
    return r;
  });
});
