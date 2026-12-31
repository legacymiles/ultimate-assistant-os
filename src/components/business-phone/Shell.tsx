import type { ReactNode } from "react";
import { businessPhoneFont } from "@/lib/fonts";
import { Toaster } from "./ui";
import "./css/base.css";

/** The look and the messages, round everything. */
export const Shell = ({ children }: { children: ReactNode }) => <div className={`bp ${businessPhoneFont.variable}`}><Toaster>{children}</Toaster></div>;
