import { anyone } from "@/lib/images-videos/server/access";
import { readBody, route } from "@/lib/images-videos/server/http";
import { addFiles } from "@/lib/images-videos/server/library";

// An invited client may add footage to their room, so the door is "signed in";
// addFiles() refuses anything else from someone without a shoebox.
export const POST = route("images-videos/files/add", async (req) => addFiles(await anyone(), await readBody(req)));
