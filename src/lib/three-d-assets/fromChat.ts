// ---------------------------------------------------------------------------
// Jarvis's build_3d_asset tool: one call starts one machine per picture, or
// draws a described one, or asks for three new ideas. Same API as the page.
// ---------------------------------------------------------------------------

import { reportCaught } from "../site-errors/client";

const NOT_TAKEN = "3D Assets didn't take it. Sign in to Jarvis and try again.";

async function post(body: Record<string, unknown>): Promise<string> {
  try {
    const res = await fetch("/api/3d-assets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const text = await res.text();
    const j = (text.startsWith("{") ? JSON.parse(text) : {}) as { slug?: string; error?: string };
    if (!res.ok) throw new Error(j.error ?? NOT_TAKEN);
    return j.slug ?? "";
  } catch (err) {
    reportCaught(err, "3d-assets/from-chat");
    // A dropped connection says "Failed to fetch", which helps nobody.
    throw err instanceof TypeError ? new Error(NOT_TAKEN) : err;
  }
}

export async function startFromChat({ what, newIdeas, images }: { what: string; newIdeas: boolean; images: string[] }) {
  const words = what.trim();
  const where = "It shows live at /apps/3d-assets.";
  if (newIdeas) {
    await post({ op: "batch", theme: words });
    return { started: "three new concepts", note: `The PC draws three new concepts; each waits for Build it. ${where}` };
  }
  if (images.length) {
    const slugs: string[] = [];
    for (const image of images.slice(0, 4)) slugs.push(await post({ op: "upload", title: words.slice(0, 80), image }));
    return { started: slugs, note: `The build has started from the picture${slugs.length > 1 ? "s" : ""}: views, parts list, CAD, 3D model, film. ${where}` };
  }
  const slug = await post({ op: "describe", text: words });
  return { started: [slug], note: `The PC is drawing it. It then waits for the owner to press Build it. ${where}` };
}
