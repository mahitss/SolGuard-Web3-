import { Footer } from "../../components/Footer";
import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: {
    canonical: "https://solguard-web.vercel.app/refunds",
  },
};

export default function Refunds() {
  return (
    <main className="mx-auto w-full max-w-[720px] px-6 py-12">
      <h1 className="text-[20px] font-semibold tracking-tight text-[#111111]">
        Refund &amp; Cancellation Policy
      </h1>
      <p className="mt-2 text-[13px] leading-6 text-[#52525b]">
        Last updated: December 31, 2026
      </p>

      <section className="mt-8">
        <h2 className="text-[15px] font-semibold text-[#111111]">
          1. Test-mode note
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          SolGuard's paid plans operate in Dodo Payments test mode. Test-mode
          checkouts are not real payments, carry no cash value, and are not
          eligible for refunds because no funds are collected. Live-mode
          billing is not yet active.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-[15px] font-semibold text-[#111111]">
          2. Cancellation
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          You may cancel a Pro (preview) subscription at any time. Cancellation
          takes effect at the end of the current billing period, and you keep
          access until that period ends. Because test mode does not collect
          payment, no prorated refunds apply.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-[15px] font-semibold text-[#111111]">
          3. Refunds
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          No real charges are processed in test mode, so there is nothing to
          refund. If live-mode billing is enabled in the future, refund
          requests will be reviewed case by case. Contact:
          contact@example.com (placeholder).
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-[15px] font-semibold text-[#111111]">
          4. Contact
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          Billing questions: contact@example.com (placeholder).
        </p>
      </section>

      <Footer />
    </main>
  );
}
