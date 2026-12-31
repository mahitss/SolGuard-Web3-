import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "SolGuard — Transaction Simulator & Security Firewall",
  description:
    "Developer console for the SolGuard Solana transaction simulator and security firewall. Evaluate decoded transaction snapshots against the live gateway and risk engine.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f7f7f8] text-[#111111] antialiased selection:bg-[#111111] selection:text-white">
        {children}
      </body>
    </html>
  );
}
