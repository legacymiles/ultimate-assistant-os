import type { Metadata } from "next";
import { GetStarted } from "@/components/business-phone/GetStarted";
import { storefrontOrDefault } from "@/lib/business-phone/server/storefront";

export const metadata: Metadata = { title: "Get Started" };
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ plans, overage, canSearch, canBuy }, q] = await Promise.all([storefrontOrDefault(), searchParams]);
  const query = Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String((Array.isArray(v) ? v[0] : v) ?? "")]));
  return <GetStarted key={query.order ?? ""} plans={plans} over={overage} canSearch={canSearch} canBuy={canBuy} query={query} />;
}
