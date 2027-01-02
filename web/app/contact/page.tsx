import type { Metadata } from 'next';
import { ContactForm } from '@/components/ContactForm';

export const metadata: Metadata = {
  title: 'Contact — SolGuard',
  description: 'Get in touch with the SolGuard team.',
  alternates: {
    canonical: 'https://solguard-web.vercel.app/contact',
  },
};

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section-lg">
        <div className="sg-container sg-max-w-3xl sg-mx-auto">
          <div className="sg-text-center mb-10">
            <h1 className="sg-text-3xl sg-font-bold mb-3">Contact Us</h1>
            <p className="sg-text-lg text-[#52525b]">
              Have questions about SolGuard, our transaction simulator, or our paid plans? Send us a
              message and we'll get back to you.
            </p>
          </div>
          <ContactForm />
        </div>
      </section>
    </main>
  );
}
