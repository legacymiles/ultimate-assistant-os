import { Home } from "@/components/business-phone/Home";
import { storefrontOrDefault } from "@/lib/business-phone/server/storefront";

export const dynamic = "force-dynamic";
export default async function Page() { return <Home shop={await storefrontOrDefault()} />; }
