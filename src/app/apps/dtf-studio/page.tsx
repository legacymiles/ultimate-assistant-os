import { headers } from "next/headers";
import StudioApp from "@/components/dtf/studio/StudioApp";
import { brandFor } from "@/lib/shop/site";

export default async function Page() {
  const brand = brandFor((await headers()).get("host"));
  return (
    <main>
      <h1 className="sr-only">{brand.name} — design a garment and order it printed</h1>
      <StudioApp />
    </main>
  );
}
