import { anyone, whoIsAsking } from "@/lib/images-videos/server/access";
import { bad, readBody, route } from "@/lib/images-videos/server/http";
import { changeSettings, meView, type SettingsChange } from "@/lib/images-videos/server/me";

export const dynamic = "force-dynamic";

/** Never a 401: being signed out is an answer the page needs. */
export const GET = route("images-videos/me", async () => meView(await whoIsAsking()));

export const PATCH = route("images-videos/me", async (req) => {
  const who = await anyone(), b = await readBody(req, 2_000), c: SettingsChange = {};
  for (const k of ["faceGrouping", "minorsAttested", "caretakerOn"] as const) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== "boolean") throw bad("That switch didn't come through right.");
    c[k] = b[k];
  }
  if (b.reserveBytes !== undefined) {
    if (!Number.isSafeInteger(b.reserveBytes) || (b.reserveBytes as number) < 0 || (b.reserveBytes as number) > 2 ** 40) throw bad("Pick how much room to keep free, up to 1 TB.");
    c.reserveBytes = b.reserveBytes as number;
  }
  return changeSettings(who, c);
});
