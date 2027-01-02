import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SolGuard — Solana Transaction Simulator & Security Firewall',
    short_name: 'SolGuard',
    description:
      'Simulate every Solana transaction before you sign. Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance diffs, and 8 deterministic risk rules.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#070b16',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
