import type { Metadata } from "next";
import { NewPassword } from "@/components/business-phone/Login";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };
export default function Page() { return <NewPassword />; }
