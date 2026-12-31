import { anyone } from "@/lib/images-videos/server/access";
import { Fail, readBody, route, text } from "@/lib/images-videos/server/http";
import { emailProven } from "@/lib/images-videos/server/me";
import { claimAs } from "@/lib/images-videos/server/rooms";

export const dynamic = "force-dynamic";

export const POST = route("images-videos/guest/claim", async (req) => {
  const who = await anyone(), token = text((await readBody(req, 2_000)).token, 200, "the link");
  if (!(await emailProven())) throw new Fail(403, "email_unproven", "Confirm your email first, or sign in with Google.", { label: "Sign in with Google", href: "/apps/images-videos/welcome" });
  return claimAs(who, token);
});
