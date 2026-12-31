import { caller } from "@/lib/images-videos/server/access";
import { route } from "@/lib/images-videos/server/http";
import { exportData } from "@/lib/images-videos/server/me";

export const dynamic = "force-dynamic";

export const GET = route("images-videos/me/export", async () =>
  new Response(JSON.stringify(await exportData(await caller()), null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="shoebox-${new Date().toISOString().slice(0, 10)}.json"`, "cache-control": "no-store" },
  }));
