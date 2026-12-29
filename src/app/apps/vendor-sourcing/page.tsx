import type { Metadata, Viewport } from "next";
import { vsDisplay, vsText } from "@/lib/fonts";
import { VendorSourcingApp } from "@/components/vendor-sourcing/VendorSourcingApp";

// Wholesale Vendor Sourcing — the owner's factory-direct clothing desk. Their
// supplier prices, sample verdicts and what they paid are trade secrets, so the
// page is never indexed and every read is scoped to the signed-in account.

export const metadata: Metadata = {
  title: "Wholesale Vendor Sourcing · The buyer's desk",
  description:
    // 50-160 characters: longer and a search engine truncates it mid-sentence.
    "Every factory-direct clothing supplier in one index, ranked cheapest, best quality and best value, with the real landed cost per piece.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#f7f3ea",
  width: "device-width",
  initialScale: 1,
};

export default function Page() {
  return (
    // A <main> landmark, so a screen reader can jump straight to the desk and
    // skip everything around it. Its absence was the audit's one hard failure.
    <main className={`${vsDisplay.variable} ${vsText.variable}`}>
      <VendorSourcingApp />
    </main>
  );
}
