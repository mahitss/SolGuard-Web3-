import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { OG_DESCRIPTION, OG_TITLE, SITE_URL } from '@/lib/seo';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: OG_TITLE,
  description: OG_DESCRIPTION,
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    title: OG_TITLE,
    description: OG_DESCRIPTION,
    type: 'website',
    url: SITE_URL,
    siteName: 'SolGuard',
    images: [{ url: '/icon.svg' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: OG_TITLE,
    description: OG_DESCRIPTION,
    images: ['/icon.svg'],
  },
  icons: [
    { url: '/icon.svg', type: 'image/svg+xml' },
    { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
  ],
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#070b16',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f8fafc] text-[#0b1220] antialiased">{children}</body>
    </html>
  );
}
