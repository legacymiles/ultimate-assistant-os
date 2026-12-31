import type { Metadata } from "next";
import { Pricing } from "@/components/business-phone/Pricing";
import { storefrontOrDefault } from "@/lib/business-phone/server/storefront";

export const metadata: Metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";
export default async function Page() { const { plans, extraNumberCents, overage } = await storefrontOrDefault(); return <Pricing plans={plans} extraNumberCents={extraNumberCents} over={overage} />; }
