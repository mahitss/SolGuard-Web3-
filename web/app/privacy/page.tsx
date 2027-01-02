import { Footer } from "../../components/Footer";
import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: {
    canonical: "https://solguard-web.vercel.app/privacy",
  },
};

export default function Privacy() {
  return (
    <main aria-label="Privacy Policy" className="mx-auto w-full max-w-[720px] px-6 py-12">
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
        <span aria-current="page">Privacy Policy</span>
      </nav>
      <h1 id="main-content" className="text-[20px] font-semibold tracking-tight text-[#111111]">
        Privacy Policy
      </h1>
      <p className="mt-2 text-[13px] leading-6 text-[#52525b]">
        Last updated: December 31, 2026
      </p>

      <section aria-labelledby="section-1" className="mt-8">
        <h2 id="section-1" className="text-[15px] font-semibold text-[#111111]">
          1. Information we do not collect or store
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          SolGuard does not collect or store your wallet address, private keys,
          recovery phrase, X-API-Key, or account_id in browser storage
          (localStorage/sessionStorage), cookies, or on our servers. Any API
          key you enter lives only in the current browser tab's memory for that
          session and is cleared on reload.
        </p>
      </section>

      <section aria-labelledby="section-2" className="mt-8">
        <h2 id="section-2" className="text-[15px] font-semibold text-[#111111]">
          2. Minimal telemetry
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          We keep telemetry to a minimum. The console sends only the decoded
          transaction payload you submit to the gateway for risk evaluation.
          No personal data, wallet balances, or transaction history is
          transmitted unless you explicitly paste a transaction into the
          simulator.
        </p>
      </section>

      <section aria-labelledby="section-3" className="mt-8">
        <h2 id="section-3" className="text-[15px] font-semibold text-[#111111]">
          3. Payments (Dodo Payments)
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          If you upgrade to a paid plan, checkout is handled by Dodo Payments.
          SolGuard does not collect, store, or process your payment card
          details, email, or other customer payment data. Dodo Payments'
          privacy practices govern any data you provide during checkout. We
          receive only an event type (for example subscription.active) used to
          update your entitlement status; no payment instrument data reaches
          us.
        </p>
      </section>

      <section aria-labelledby="section-4" className="mt-8">
        <h2 id="section-4" className="text-[15px] font-semibold text-[#111111]">
          4. Your rights
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          Because we do not create accounts or retain personal identifiers,
          there is no account data to export or delete. If you have questions
          about this policy, contact: support@solguard-web.vercel.app.
        </p>
      </section>

      <Footer />
    </main>
  );
}
