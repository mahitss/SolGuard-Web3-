import type { Metadata } from 'next';

export const SITE_URL = 'https://solguard-web.vercel.app';
export const OG_TITLE = 'SolGuard — Solana Transaction Simulator & Security Firewall';
export const OG_DESCRIPTION =
  'Simulate every Solana transaction before you sign. Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance diffs, and 8 deterministic risk rules.';

interface PageMetadataInput {
  title: string;
  description: string;
  path: string;
}

/**
 * Builds route metadata with the shared Open Graph / Twitter defaults and a
 * canonical URL. Keeping the OG title and description constant guarantees
 * consistent link previews across every public route.
 */
export function createPageMetadata({ title, description, path }: PageMetadataInput): Metadata {
  const canonical = path === '/' ? SITE_URL : `${SITE_URL}${path}`;

  return {
    title,
    description,
    alternates: {
      canonical,
    },
    openGraph: {
      title: OG_TITLE,
      description: OG_DESCRIPTION,
      type: 'website',
      url: canonical,
      siteName: 'SolGuard',
      images: [{ url: '/icon.svg' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: OG_TITLE,
      description: OG_DESCRIPTION,
      images: ['/icon.svg'],
    },
  };
}
