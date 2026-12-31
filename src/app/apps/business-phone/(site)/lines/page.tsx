import type { Metadata } from "next";
import { Lines } from "@/components/business-phone/Lines";
import { storefrontOrDefault } from "@/lib/business-phone/server/storefront";

export const metadata: Metadata = { title: "Business Phone Lines" };
export const dynamic = "force-dynamic";
export default async function Page() { return <Lines shop={await storefrontOrDefault()} />; }
