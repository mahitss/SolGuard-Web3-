import type { Metadata } from 'next';
import { LegalPage, LegalSection } from '@/components/LegalPage';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Terms of Service — SolGuard',
  description:
    'SolGuard terms of service covering the non-custodial transaction simulator, beta test-mode notices, and limitation of liability.',
  path: '/terms',
});

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      currentPath="/terms"
      eyebrow="Legal · Terms"
      summary="The rules for using SolGuard's non-custodial Solana transaction simulator and security firewall."
      lastUpdated="December 31, 2026"
    >
      <LegalSection index="01" title="Non-custodial simulator">
        <p>
          SolGuard is a non-custodial transaction simulator and security firewall for Solana. We do
          not hold custody of your wallet, private keys, funds, or SPL tokens. You remain solely
          responsible for every transaction you sign. SolGuard never submits transactions on your
          behalf; it only decodes and evaluates transaction data you provide.
        </p>
      </LegalSection>

      <LegalSection index="02" title="Beta / test-mode notice">
        <p>
          SolGuard is provided in beta / test mode on an &quot;as is&quot; and &quot;as
          available&quot; basis, without warranties of any kind. Risk scores and findings are
          heuristic signals, not guarantees of safety. Test-mode transactions and checkout flows are
          not real payments and carry no cash value.
        </p>
      </LegalSection>

      <LegalSection index="03" title="No financial advice">
        <p>
          Nothing on this site is financial, investment, legal, or tax advice. The simulator and
          risk engine do not recommend buying, selling, or holding any token. Consult a qualified
          professional before making financial decisions.
        </p>
      </LegalSection>

      <LegalSection index="04" title="Your responsibility">
        <p>
          You are responsible for reviewing the full transaction before signing. SolGuard&apos;s
          deterministic risk rules may not detect every threat, and a &ldquo;Safe&rdquo; verdict
          does not mean a transaction is harmless. Do not sign transactions you do not understand.
        </p>
      </LegalSection>

      <LegalSection index="05" title="Limitation of liability">
        <p>
          To the fullest extent permitted by law, SolGuard and its contributors are not liable for
          any losses, damages, or claims arising from your use of the simulator, the gateway, or any
          transaction you sign based on its output.
        </p>
      </LegalSection>

      <LegalSection index="06" title="Contact">
        <p>
          Questions about these terms? Visit the{' '}
          <a
            href="/contact"
            className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 transition-colors hover:text-sky-900"
          >
            contact page
          </a>{' '}
          or reach us at{' '}
          <a
            href="/contact"
            className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 transition-colors hover:text-sky-900"
          >
            support@solguard-web.vercel.app
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
