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
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-emerald-400/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
