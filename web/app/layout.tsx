import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://solguard-web.vercel.app'),
  title: 'SolGuard — Solana Transaction Simulator & Security Firewall',
  description:
    'Simulate every Solana transaction before you sign. Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance diffs, and 8 deterministic risk rules.',
  alternates: {
    canonical: 'https://solguard-web.vercel.app',
  },
  openGraph: {
    title: 'SolGuard — Solana Transaction Simulator & Security Firewall',
    description:
      'Simulate every Solana transaction before you sign. Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance diffs, and 8 deterministic risk rules.',
    type: 'website',
    url: 'https://solguard-web.vercel.app',
    images: [{ url: '/icon.svg' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SolGuard — Solana Transaction Simulator & Security Firewall',
    description:
      'Simulate every Solana transaction before you sign. Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance diffs, and 8 deterministic risk rules.',
    images: ['/icon.svg'],
  },
  icons: [{ url: '/icon.svg' }, { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' }],
  manifest: '/manifest.json',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className="light">
      <body className="min-h-screen bg-[#fafafa] text-[#111111] antialiased selection:bg-[#111111] selection:text-white">
        {children}
      </body>
    </html>
  );
}
