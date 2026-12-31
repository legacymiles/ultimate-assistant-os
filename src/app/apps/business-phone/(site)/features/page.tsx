import type { Metadata } from "next";
import { Features } from "@/components/business-phone/Features";
import { storefrontOrDefault } from "@/lib/business-phone/server/storefront";

export const metadata: Metadata = { title: "Features" };
export const dynamic = "force-dynamic";
export default async function Page() { const { plans, extraNumberCents, overage } = await storefrontOrDefault(); return <Features plans={plans} extraNumberCents={extraNumberCents} aiCents={overage.ai} />; }
