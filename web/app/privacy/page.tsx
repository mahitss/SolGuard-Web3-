import type { Metadata } from 'next';

export const metadata: Metadata = {
  alternates: {
    canonical: 'https://solguard-web.vercel.app/privacy',
  },
};

export default function Privacy() {
  return (
    <main aria-label="Privacy Policy" className="mx-auto w-full max-w-[720px] px-6 py-12">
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
        <span aria-current="page">Privacy Policy</span>
      </nav>
      <h1 id="main-content" className="sg-text-2xl sg-font-bold mb-4">
        Privacy Policy
      </h1>
      <p className="sg-text-sm sg-text-[#52525b] mb-8">Last updated: December 31, 2026</p>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">1. Information we do not collect or store</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          SolGuard does not collect or store your wallet address, private keys, recovery phrase,
          X-API-Key, or account_id in browser storage (localStorage/sessionStorage), cookies, or on
          our servers. Any API key you enter lives only in the current browser tab's memory for that
          session and is cleared on reload.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">2. Minimal telemetry</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          We keep telemetry to a minimum. The console sends only the decoded transaction payload you
          submit to the gateway for risk evaluation. No personal data, wallet balances, or
          transaction history is transmitted unless you explicitly paste a transaction into the
          simulator.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">3. Payments (Dodo Payments)</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          If you upgrade to a paid plan, checkout is handled by Dodo Payments. SolGuard does not
          collect, store, or process your payment card details, email, or other customer payment
          data. Dodo Payments' privacy practices govern any data you provide during checkout. We
          receive only an event type (for example subscription.active) used to update your
          entitlement status; no payment instrument data reaches us.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">4. Your rights</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          Because we do not create accounts or retain personal identifiers, there is no account data
          to export or delete. If you have questions about this policy, contact:
          <a href="/contact" className="text-[#111111] underline hover:text-[#111111]">
            support@solguard-web.vercel.app
          </a>
          .
        </p>
      </section>
    </main>
  );
}
