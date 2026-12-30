"use client";

// The name the DTF pages wear: "DTF Studio" on the hub, "Legacy Miles Shop" on
// legacymileshop.com. The layout decides it from the request's host (server
// side, so the first paint already has the right name) and hands it down here.

import { createContext, useContext } from "react";
import { HUB_BRAND, type DtfBrand } from "@/lib/shop/site";

const BrandCtx = createContext<DtfBrand>(HUB_BRAND);

export function DtfBrandProvider({ brand, children }: { brand: DtfBrand; children: React.ReactNode }) {
  return <BrandCtx.Provider value={brand}>{children}</BrandCtx.Provider>;
}

export function useDtfBrand(): DtfBrand {
  return useContext(BrandCtx);
}
