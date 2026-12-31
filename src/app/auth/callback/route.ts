import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

// OAuth / email-confirmation callback: exchange the code for a session.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";

  if (code) {
    const supabase = await getSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // The phone platform's customers go back to its own sign-in, never the hub's.
  if (next.startsWith("/apps/business-phone/")) return NextResponse.redirect(`${origin}/apps/business-phone/login?trouble=1&next=${encodeURIComponent(next)}`);
  return NextResponse.redirect(`${origin}/login`);
}
