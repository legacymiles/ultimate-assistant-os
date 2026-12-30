import { caller } from "@/lib/images-videos/server/access";
import { readBody, route } from "@/lib/images-videos/server/http";
import { importLegacy, saveReport } from "@/lib/images-videos/server/legacy";

export const dynamic = "force-dynamic";

export const POST = route("images-videos/legacy", async (req) => {
  const who = await caller(), body = await readBody(req, 6_000_000);
  return body.report ? saveReport(who, body.report as Record<string, unknown>) : importLegacy(who, body);
});
