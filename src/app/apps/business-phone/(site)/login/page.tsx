import type { Metadata } from "next";
import { Login } from "@/components/business-phone/Login";

export const metadata: Metadata = { title: "Login" };
export default function Page() { return <Login />; }
