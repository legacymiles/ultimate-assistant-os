// Publish one queued post to the connected Facebook Page.
//
// This is the only route in the app with an effect outside it, so two rules
// apply that do not apply anywhere else. First, the caller must say `confirm`
// explicitly: the owner has seen this exact caption and said yes, and a request
// without it is refused rather than interpreted (checklist S7). Second, nothing
// about the Page token ever crosses the wire — the browser sends a
// connectionId, and the token is looked up server-side and checked against the
// hub account that connected it.

import { checkPolicy } from "@/lib/social-personas/formats";
import { loadConnection, publishToFacebook } from "@/lib/social-personas/server/connectors";
import { body, fail, tooMany, viewerUid, withinRate } from "@/lib/social-personas/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST { connectionId, message, firstComment?, linkUrl?, imageUrl?, avoid?, confirm: true }
//   → { externalId, permalink, firstCommentPosted, warning? }
export async function POST(req: Request) {
  const b = await body(req);
  if (!b) return fail(400, "That request didn't contain anything to post.");

  if (b.confirm !== true) {
    return fail(400, "Nothing was posted: a publish has to be confirmed, and this request wasn't.");
  }

  const connectionId = typeof b.connectionId === "string" ? b.connectionId : "";
  if (!connectionId) return fail(400, "This persona has no connected Page yet, so there's nowhere to post.");

  // Validate on the server, not in the browser (S4).
  const message = typeof b.message === "string" ? b.message.trim() : "";
  if (!message) return fail(400, "There's no caption to post.");
  if (message.length > 5000) return fail(400, "That caption is longer than Facebook accepts. Trim it to 5,000 characters.");
  const firstComment = typeof b.firstComment === "string" ? b.firstComment.trim().slice(0, 1000) : "";
  const linkUrl = typeof b.linkUrl === "string" ? b.linkUrl.trim().slice(0, 2000) : "";
  const imageUrl = typeof b.imageUrl === "string" ? b.imageUrl.trim().slice(0, 2000) : "";
  for (const [label, url] of [["link", linkUrl], ["image", imageUrl]] as const) {
    if (url && !/^https:\/\//i.test(url)) return fail(400, `That ${label} needs to be a full https:// address.`);
  }

  // The policy guard runs again here, on the exact text about to go out. It
  // already ran when the idea was written, but the owner can edit a caption
  // before posting, and this is the last place anything can be stopped.
  const verdict = checkPolicy([message, firstComment].filter(Boolean).join("\n"), typeof b.avoid === "string" ? b.avoid : "");
  if (!verdict.ok) {
    return fail(422, `Not posted — this caption is ${verdict.reason}. Edit it and try again.`, { policy: true });
  }

  const uid = await viewerUid();
  if (!withinRate(`publish:${uid}`, 12, 60_000)) return tooMany("posts");

  const connection = await loadConnection(connectionId);
  if (!connection) {
    return fail(404, "That Page connection has expired. Reconnect the Page under Accounts and try again.", { reconnect: true });
  }
  if (connection.ownerUid !== uid) {
    return fail(403, "That Page was connected by a different account.");
  }
  if (connection.platform !== "facebook") {
    return fail(400, "Posting is only wired up for Facebook Pages so far.");
  }

  try {
    const result = await publishToFacebook(connection, {
      message,
      firstComment: firstComment || undefined,
      linkUrl: linkUrl || undefined,
      imageUrl: imageUrl || undefined,
    });
    return Response.json(result);
  } catch (err) {
    const raw = (err as Error).message || "";
    console.error("[social-personas/publish] failed:", err);
    // Facebook's own wording is usually readable; what it is not is actionable,
    // so the common causes get the next step attached.
    if (/expired|session|OAuthException|token/i.test(raw)) {
      return fail(502, "Facebook rejected the Page login — it has expired. Reconnect the Page under Accounts and post again.", { reconnect: true });
    }
    if (/permission|pages_manage_posts|scope/i.test(raw)) {
      return fail(
        502,
        "Facebook won't let this app post to the Page yet. Reconnect it and allow the \"manage posts\" permission when it asks.",
        { reconnect: true },
      );
    }
    return fail(502, `Facebook wouldn't take the post: ${raw.slice(0, 240)}`);
  }
}
