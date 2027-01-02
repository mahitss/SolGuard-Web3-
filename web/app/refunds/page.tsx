import { Footer } from "../../components/Footer";
import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: {
    canonical: "https://solguard-web.vercel.app/refunds",
  },
};

export default function Refunds() {
  return (
    <main aria-label="Refund &amp; Cancellation Policy" className="mx-auto w-full max-w-[720px] px-6 py-12">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#111111] focus:text-white focus:rounded"
      >
        Skip to content
      </a>
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1 text-[11px] text-[#52525b]/70 no-print">
        <a
          href="/"
          className="rounded transition-colors hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
        >
          Home
        </a>
        <span className="mx-0.5">›</span>
        <span aria-current="page">Refund &amp; Cancellation Policy</span>
      </nav>
      <h1 id="main-content" className="text-[20px] font-semibold tracking-tight text-[#111111]">
        Refund &amp; Cancellation Policy
      </h1>
      <p className="mt-2 text-[13px] leading-6 text-[#52525b]">
        Last updated: December 31, 2026
      </p>

      <section aria-labelledby="section-1" className="mt-8">
        <h2 id="section-1" className="text-[15px] font-semibold text-[#111111]">
          1. Test-mode note
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          SolGuard's paid plans operate in Dodo Payments test mode. Test-mode
          checkouts are not real payments, carry no cash value, and are not
          eligible for refunds because no funds are collected. Live-mode
          billing is not yet active.
        </p>
      </section>

      <section aria-labelledby="section-2" className="mt-8">
        <h2 id="section-2" className="text-[15px] font-semibold text-[#111111]">
          2. Cancellation
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          You may cancel a Pro (preview) subscription at any time. Cancellation
          takes effect at the end of the current billing period, and you keep
          access until that period ends. Because test mode does not collect
          payment, no prorated refunds apply.
        </p>
      </section>

      <section aria-labelledby="section-3" className="mt-8">
        <h2 id="section-3" className="text-[15px] font-semibold text-[#111111]">
          3. Refunds
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          No real charges are processed in test mode, so there is nothing to
          refund. If live-mode billing is enabled in the future, refund
          requests will be reviewed case by case. Contact:
          support@solguard-web.vercel.app.
        </p>
      </section>

      <section aria-labelledby="section-4" className="mt-8">
        <h2 id="section-4" className="text-[15px] font-semibold text-[#111111]">
          4. Contact
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          Billing questions: support@solguard-web.vercel.app.
        </p>
      </section>

      <Footer />
    </main>
  );
}
