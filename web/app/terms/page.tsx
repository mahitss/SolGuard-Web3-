import type { Metadata } from 'next';

export const metadata: Metadata = {
  alternates: {
    canonical: 'https://solguard-web.vercel.app/terms',
  },
};

export default function Terms() {
  return (
    <main aria-label="Terms of Service" className="mx-auto w-full max-w-[720px] px-6 py-12">
      <a href="#main-content" className="sg-skip-link">
        Skip to content
      </a>
      <nav
        aria-label="Breadcrumb"
        className="mb-4 flex items-center gap-1 text-[11px] text-[#52525b]/70"
      >
        <a
          href="/"
          className="rounded transition-colors hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
        >
          Home
        </a>
        <span className="mx-0.5">›</span>
        <span aria-current="page">Terms of Service</span>
      </nav>
      <h1 id="main-content" className="sg-text-2xl sg-font-bold mb-4">
        Terms of Service
      </h1>
      <p className="sg-text-sm sg-text-[#52525b] mb-8">Last updated: December 31, 2026</p>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">1. Non-custodial simulator</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          SolGuard is a non-custodial transaction simulator and security firewall for Solana. We do
          not hold custody of your wallet, private keys, funds, or SPL tokens. You remain solely
          responsible for every transaction you sign. SolGuard never submits transactions on your
          behalf; it only decodes and evaluates transaction data you provide.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">2. Beta / test-mode notice</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          SolGuard is provided in beta / test mode on an "as is" and "as available" basis, without
          warranties of any kind. Risk scores and findings are heuristic signals, not guarantees of
          safety. Test-mode transactions and checkout flows are not real payments and carry no cash
          value.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">3. No financial advice</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          Nothing on this site is financial, investment, legal, or tax advice. The simulator and
          risk engine do not recommend buying, selling, or holding any token. Consult a qualified
          professional before making financial decisions.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">4. Your responsibility</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          You are responsible for reviewing the full transaction before signing. SolGuard's
          deterministic risk rules may not detect every threat, and a "Safe" verdict does not mean a
          transaction is harmless. Do not sign transactions you do not understand.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">5. Limitation of liability</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          To the fullest extent permitted by law, SolGuard and its contributors are not liable for
          any losses, damages, or claims arising from your use of the simulator, the gateway, or any
          transaction you sign based on its output.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">6. Contact</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          Questions about these terms:
          <a href="/contact" className="text-[#111111] underline hover:text-[#111111]">
            support@solguard-web.vercel.app
          </a>
        </p>
      </section>
    </main>
  );
}
