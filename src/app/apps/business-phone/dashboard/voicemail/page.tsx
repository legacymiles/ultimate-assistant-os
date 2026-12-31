import type { Metadata } from "next";
import { Voicemail } from "@/components/business-phone/Voicemail";
import { BRAND } from "@/lib/business-phone/brand";

export const metadata: Metadata = { title: `Voicemail, ${BRAND}` };
export default function Page() { return <Voicemail />; }
