import { caller } from "@/lib/images-videos/server/access";
import { readBody, route, text } from "@/lib/images-videos/server/http";
import { listRooms, makeRoom } from "@/lib/images-videos/server/rooms";

export const dynamic = "force-dynamic";

export const GET = route("images-videos/rooms", async () => listRooms(await caller()));
export const POST = route("images-videos/rooms", async (req) => {
  const who = await caller();
  return makeRoom(who, text((await readBody(req, 2_000)).name, 80, "their name"));
});
