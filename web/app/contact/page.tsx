import type { Metadata } from 'next';
import { ContactForm } from '../../components/ContactForm';

export const metadata: Metadata = {
  title: 'Contact — SolGuard',
  description: 'Get in touch with the SolGuard team.',
  alternates: {
    canonical: 'https://solguard-web.vercel.app/contact',
  },
};

export default function ContactPage() {
  return (
    <main className="mx-auto w-full max-w-[720px] px-6 py-12">
      <nav
        aria-label="Breadcrumb"
        className="mb-4 flex items-center gap-1 text-[11px] text-[#52525b]/70 no-print"
      >
        <a
          href="/"
          className="rounded transition-colors hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
        >
          Home
        </a>
        <span className="mx-0.5">›</span>
        <span aria-current="page">Contact</span>
      </nav>
      <h1 className="text-[20px] font-semibold tracking-tight text-[#111111]">Contact Us</h1>
      <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
        Have questions about SolGuard, our transaction simulator, or our paid plans? Send us a
        message and we’ll get back to you.
      </p>
      <ContactForm />
    </main>
  );
}
