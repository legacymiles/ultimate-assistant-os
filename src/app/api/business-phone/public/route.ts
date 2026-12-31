import { route } from "@/lib/business-phone/server/access";
import { storefront } from "@/lib/business-phone/server/storefront";

export const dynamic = "force-dynamic";

/** What the marketing pages show. */
export const GET = route("setup", () => storefront());
