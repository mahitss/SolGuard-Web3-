import { Footer } from "../../components/Footer";
import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: {
    canonical: "https://solguard-web.vercel.app/terms",
  },
};

export default function Terms() {
  return (
    <main aria-label="Terms of Service" className="mx-auto w-full max-w-[720px] px-6 py-12">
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
        <span aria-current="page">Terms of Service</span>
      </nav>
      <h1 id="main-content" className="text-[20px] font-semibold tracking-tight text-[#111111]">
        Terms of Service
      </h1>
      <p className="mt-2 text-[13px] leading-6 text-[#52525b]">
        Last updated: December 31, 2026
      </p>

      <section aria-labelledby="section-1" className="mt-8">
        <h2 id="section-1" className="text-[15px] font-semibold text-[#111111]">
          1. Non-custodial simulator
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          SolGuard is a non-custodial transaction simulator and security
          firewall for Solana. We do not hold custody of your wallet, private
          keys, funds, or SPL tokens. You remain solely responsible for every
          transaction you sign. SolGuard never submits transactions on your
          behalf; it only decodes and evaluates transaction data you provide.
        </p>
      </section>

      <section aria-labelledby="section-2" className="mt-8">
        <h2 id="section-2" className="text-[15px] font-semibold text-[#111111]">
          2. Beta / test-mode notice
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          SolGuard is provided in beta / test mode on an "as is" and "as
          available" basis, without warranties of any kind. Risk scores and
          findings are heuristic signals, not guarantees of safety. Test-mode
          transactions and checkout flows are not real payments and carry no
          cash value.
        </p>
      </section>

      <section aria-labelledby="section-3" className="mt-8">
        <h2 id="section-3" className="text-[15px] font-semibold text-[#111111]">
          3. No financial advice
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          Nothing on this site is financial, investment, legal, or tax advice.
          The simulator and risk engine do not recommend buying, selling, or
          holding any token. Consult a qualified professional before making
          financial decisions.
        </p>
      </section>

      <section aria-labelledby="section-4" className="mt-8">
        <h2 id="section-4" className="text-[15px] font-semibold text-[#111111]">
          4. Your responsibility
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          You are responsible for reviewing the full transaction before signing.
          SolGuard's deterministic risk rules may not detect every threat, and
          a "Safe" verdict does not mean a transaction is harmless. Do not sign
          transactions you do not understand.
        </p>
      </section>

      <section aria-labelledby="section-5" className="mt-8">
        <h2 id="section-5" className="text-[15px] font-semibold text-[#111111]">
          5. Limitation of liability
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          To the fullest extent permitted by law, SolGuard and its
          contributors are not liable for any losses, damages, or claims
          arising from your use of the simulator, the gateway, or any
          transaction you sign based on its output.
        </p>
      </section>

      <section aria-labelledby="section-6" className="mt-8">
        <h2 id="section-6" className="text-[15px] font-semibold text-[#111111]">
          6. Contact
        </h2>
        <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
          Questions about these terms: support@solguard-web.vercel.app
        </p>
      </section>

      <Footer />
    </main>
  );
}
