import type { Metadata } from 'next';

export const metadata: Metadata = {
  alternates: {
    canonical: 'https://solguard-web.vercel.app/refunds',
  },
};

export default function Refunds() {
  return (
    <main
      aria-label="Refund &amp; Cancellation Policy"
      className="mx-auto w-full max-w-[720px] px-6 py-12"
    >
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
        <span aria-current="page">Refund &amp; Cancellation Policy</span>
      </nav>
      <h1 id="main-content" className="sg-text-2xl sg-font-bold mb-4">
        Refund &amp; Cancellation Policy
      </h1>
      <p className="sg-text-sm sg-text-[#52525b] mb-8">Last updated: December 31, 2026</p>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">1. Test-mode note</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          SolGuard's paid plans operate in Dodo Payments test mode. Test-mode checkouts are not real
          payments, carry no cash value, and are not eligible for refunds because no funds are
          collected. Live-mode billing is not yet active.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">2. Cancellation</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          You may cancel a Pro (preview) subscription at any time. Cancellation takes effect at the
          end of the current billing period, and you keep access until that period ends. Because
          test mode does not collect payment, no prorated refunds apply.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">3. Refunds</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          No real charges are processed in test mode, so there is nothing to refund. If live-mode
          billing is enabled in the future, refund requests will be reviewed case by case. Contact:
          <a href="/contact" className="text-[#111111] underline hover:text-[#111111]">
            support@solguard-web.vercel.app
          </a>
          .
        </p>
      </section>

      <section className="mb-8">
        <h2 className="sg-text-lg sg-font-bold mb-2">4. Contact</h2>
        <p className="sg-text-sm sg-text-[#334155] leading-7 mb-4">
          Billing questions:
          <a href="/contact" className="text-[#111111] underline hover:text-[#111111]">
            support@solguard-web.vercel.app
          </a>
          .
        </p>
      </section>
    </main>
  );
}
