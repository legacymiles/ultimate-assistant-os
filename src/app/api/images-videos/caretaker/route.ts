import { careDeps } from "@/lib/images-videos/caretaker/server";
import { caretakerView, runAccount } from "@/lib/images-videos/caretaker/engine";
import { caller } from "@/lib/images-videos/server/access";
import { route } from "@/lib/images-videos/server/http";

export const GET = route("images-videos/caretaker", async (req) => caretakerView(careDeps(new URL(req.url).origin), (await caller()).id));

// Run now. A long round is carried on by the next press or the hourly timer.
export const POST = route("images-videos/caretaker", async (req) => {
  const who = await caller();
  const deps = careDeps(new URL(req.url).origin);
  await runAccount(deps, who.id, { deadline: Date.now() + 20_000, force: true });
  return caretakerView(deps, who.id);
});
