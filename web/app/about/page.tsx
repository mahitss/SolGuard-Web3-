import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'About — SolGuard',
  description: 'About SolGuard — Solana transaction security firewall.',
};

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section-lg">
        <div className="sg-container sg-text-center">
          <h2 className="sg-text-3xl sg-font-bold mb-4">Built for security.</h2>
          <p className="sg-text-lg text-[#52525b] mb-8">
            SolGuard is a pre-execution transaction simulator and security firewall for Solana. We
            help teams decode, enrich, and enforce deterministic verdicts before a wallet signs.
          </p>
        </div>
      </section>
    </main>
  );
}
