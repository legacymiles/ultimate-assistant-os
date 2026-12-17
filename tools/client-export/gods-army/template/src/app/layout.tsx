import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "God's Army · Son of the Highest",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
