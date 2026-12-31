import { caller } from "@/lib/images-videos/server/access";
import { connect } from "@/lib/images-videos/server/drive/oauth";
import { route } from "@/lib/images-videos/server/http";

export const GET = route("images-videos/drive/connect", async (req) => connect(await caller(), req));
