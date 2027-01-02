import type { Metadata } from 'next';
import { Console } from '@/components/Console';
import { OG_DESCRIPTION, OG_TITLE, createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: OG_TITLE,
  description: OG_DESCRIPTION,
  path: '/',
});

export default function Home() {
  return <Console />;
}
