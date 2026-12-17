import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Keeps the Supabase session fresh and stamps `hub_uid`, the cookie the game
// reads in the browser to know whose saved progress to load. Nothing here
// blocks a page: the game is public, and every /api/gods-army route checks the
// caller itself.
const UID_COOKIE = "hub_uid";

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(list: { name: string; value: string; options?: Record<string, unknown> }[]) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  let uid: string | null = null;
  try {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  } catch {
    uid = null;
  }

  if (uid) {
    response.cookies.set(UID_COOKIE, uid, {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
  } else if (request.cookies.get(UID_COOKIE)) {
    response.cookies.set(UID_COOKIE, "", { path: "/", maxAge: 0 });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|game-studio/|fonts/|favicon.ico).*)"],
};
