import type { Metadata } from "next";
import ShopSignIn from "@/components/dtf/ShopSignIn";

// The shop's own sign-in. On legacymileshop.com, `/login` is served from here
// (lib/shop/site.ts), so customers never see the hub's sign-in page.
export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ShopSignIn />;
}
