import type { MetadataRoute } from 'next';

const SHORTCUT_ICON = {
  src: '/icons/icon-192.png',
  sizes: '192x192',
  type: 'image/png',
};

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'SolGuard — Solana Transaction Simulator & Security Firewall',
    short_name: 'SolGuard',
    description:
      'Simulate every Solana transaction before you sign. Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance diffs, and 8 deterministic risk rules.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'any',
    background_color: '#f8fafc',
    theme_color: '#070b16',
    lang: 'en',
    dir: 'ltr',
    categories: ['finance', 'developer', 'utilities', 'security'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
    shortcuts: [
      {
        name: 'Open Simulator',
        short_name: 'Simulator',
        description: 'Evaluate a Solana transaction before signing.',
        url: '/simulator',
        icons: [SHORTCUT_ICON],
      },
      {
        name: 'Documentation',
        short_name: 'Docs',
        description: 'Gateway API, SDK, and risk rule reference.',
        url: '/docs',
        icons: [SHORTCUT_ICON],
      },
      {
        name: 'System Status',
        short_name: 'Status',
        description: 'Live gateway and engine health.',
        url: '/status',
        icons: [SHORTCUT_ICON],
      },
    ],
  };
}
