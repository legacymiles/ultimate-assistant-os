import { caller } from "@/lib/images-videos/server/access";
import { readBody, route } from "@/lib/images-videos/server/http";
import { forgetSignatures, listSignatures, saveSignatures } from "@/lib/images-videos/server/signatures";

export const dynamic = "force-dynamic";

export const GET = route("images-videos/faces", async () => listSignatures(await caller()));
export const POST = route("images-videos/faces", async (req) => saveSignatures(await caller(), await readBody(req, 500_000)));
export const DELETE = route("images-videos/faces", async (req) => forgetSignatures(await caller(), new URL(req.url).searchParams.get("identity")));
