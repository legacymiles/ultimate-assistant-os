import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { dtfMono, dtfSans, dtfSerif } from "@/lib/fonts";
import { brandFor, SHOP_NAME, SHOP_ORIGIN } from "@/lib/shop/site";
import { DtfBrandProvider } from "@/components/dtf/brand";
import "@/components/dtf/dtf.css";

const DESCRIPTION =
  "Design custom tees, hoodies, sweatshirts and totes on real garment photos, preview them worn, folded and hanging, work with an AI designer, and get it printed on a real DTF press — every file checked by a person before it prints.";

/** The host decides the name: DTF Studio on the hub, Legacy Miles Shop on its own domain (lib/shop/site.ts). */
export async function generateMetadata(): Promise<Metadata> {
  const brand = brandFor((await headers()).get("host"));
  if (!brand.shop) {
    return {
      title: { default: "DTF Studio — design it on the real garment, we print it", template: "%s · DTF Studio" },
      description: DESCRIPTION,
      openGraph: {
        title: "DTF Studio",
        description: "A futuristic apparel design studio connected to a real DTF print shop.",
        type: "website",
      },
    };
  }
  return {
    metadataBase: new URL(SHOP_ORIGIN),
    title: { default: `${SHOP_NAME} — custom shirts, designed by you, printed by us`, template: `%s · ${SHOP_NAME}` },
    description: DESCRIPTION,
    applicationName: SHOP_NAME,
    icons: { icon: "/legacy-miles-shop/icon.svg", apple: "/legacy-miles-shop/icon.svg" },
    openGraph: {
      title: SHOP_NAME,
      siteName: SHOP_NAME,
      description: "Design your shirt on the real garment and we print it on our DTF press.",
      url: SHOP_ORIGIN,
      type: "website",
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#08090b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function DtfLayout({ children }: { children: React.ReactNode }) {
  const brand = brandFor((await headers()).get("host"));
  return (
    <div className={`${dtfSans.variable} ${dtfMono.variable} ${dtfSerif.variable}`}>
      <DtfBrandProvider brand={brand}>{children}</DtfBrandProvider>
    </div>
  );
}
