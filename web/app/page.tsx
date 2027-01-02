import { Console } from '../components/Console';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  alternates: {
    canonical: 'https://solguard-web.vercel.app',
  },
};

export default function Home() {
  return <Console />;
}
