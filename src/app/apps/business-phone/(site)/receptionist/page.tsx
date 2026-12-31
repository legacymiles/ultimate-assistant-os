import type { Metadata } from "next";
import { Receptionist } from "@/components/business-phone/Receptionist";
import { storefrontOrDefault } from "@/lib/business-phone/server/storefront";

export const metadata: Metadata = { title: "AI Receptionist" };
export const dynamic = "force-dynamic";
export default async function Page() { return <Receptionist shop={await storefrontOrDefault()} />; }
