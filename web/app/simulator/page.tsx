import type { Metadata } from 'next';
import { Console } from '@/components/Console';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Simulator Console — SolGuard',
  description:
    'Simulate Solana transactions before signing with deterministic risk rules, LUT resolution, and RPC SOL and SPL balance diffs.',
  path: '/simulator',
});

export default function SimulatorPage() {
  return <Console />;
}
