import { warriorsAllowedIn } from "@/lib/gods-army/territory";

export const dynamic = "force-dynamic";

/**
 * May this visitor be shown the v2 warriors? Public, like every /api/gods-army
 * route; reads only Cloudflare's CF-IPCountry header and returns no personal data.
 * See src/lib/gods-army/territory.ts for why.
 */
export async function GET(request: Request) {
  const country = request.headers.get("cf-ipcountry");
  return Response.json(
    { warriors: warriorsAllowedIn(country) },
    { headers: { "cache-control": "private, no-store" } },
  );
}
