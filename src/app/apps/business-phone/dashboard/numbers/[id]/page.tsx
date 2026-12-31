import type { Metadata } from "next";
import { NumberDetail } from "@/components/business-phone/NumberDetail";
import { BRAND } from "@/lib/business-phone/brand";

export const metadata: Metadata = { title: `Phone number, ${BRAND}` };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <NumberDetail id={(await params).id} />; }
