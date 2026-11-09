import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

// The app is built with experimental.trustHostHeader=false and binds to
// 127.0.0.1, so `new URL(request.url).origin` comes out as
// https://localhost:3000. Redirecting there after Google sign-in sends the
// visitor to their own machine, so the public origin has to come from the
// request Cloudflare forwards: the tunnel sets x-forwarded-host/proto on every
// hop. PUBLIC_ORIGIN / NEXT_PUBLIC_SITE_URL is the fallback for any host that
// does not set those headers.
function publicOrigin(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost) {
    const host = forwardedHost.split(",")[0].trim();
    const proto = (request.headers.get("x-forwarded-proto") ?? "https").split(",")[0].trim();
    if (host) return `${proto}://${host}`;
  }

  const configured = process.env.PUBLIC_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");

  return new URL(request.url).origin;
}

// OAuth / email-confirmation callback: exchange the code for a session.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const origin = publicOrigin(request);

  // Only same-site paths, so ?next= cannot be used as an open redirect.
  const requested = searchParams.get("next") ?? "/";
  const next = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/";

  if (code) {
    const supabase = await getSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login`);
}
