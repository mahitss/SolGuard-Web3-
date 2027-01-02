import type { Metadata } from 'next';
import { Console } from '@/components/Console';

export const metadata: Metadata = {
  title: 'Console — SolGuard',
  description: 'Simulate Solana transactions before signing.',
};

export default function Home() {
  return <Console />;
}
