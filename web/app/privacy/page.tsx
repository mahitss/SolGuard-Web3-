import type { Metadata } from 'next';
import { LegalPage, LegalSection } from '@/components/LegalPage';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Privacy Policy — SolGuard',
  description:
    'How SolGuard minimizes data collection: no wallet keys, API keys, or account IDs stored in browser storage, and payment checkout handled by Dodo Payments.',
  path: '/privacy',
});

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      currentPath="/privacy"
      eyebrow="Legal · Privacy"
      summary="SolGuard is built around minimal data collection and memory-only credentials. Here is exactly what we do and do not store."
      lastUpdated="December 31, 2026"
    >
      <LegalSection index="01" title="Information we do not collect or store">
        <p>
          SolGuard does not collect or store your wallet address, private keys, recovery phrase,
          X-API-Key, or account_id in browser storage (localStorage/sessionStorage), cookies, or on
          our servers. Any API key you enter lives only in the current browser tab&apos;s memory for
          that session and is cleared on reload.
        </p>
      </LegalSection>

      <LegalSection index="02" title="Minimal telemetry">
        <p>
          We keep telemetry to a minimum. The console sends only the decoded transaction payload you
          submit to the gateway for risk evaluation. No personal data, wallet balances, or
          transaction history is transmitted unless you explicitly paste a transaction into the
          simulator.
        </p>
      </LegalSection>

      <LegalSection index="03" title="Payments (Dodo Payments)">
        <p>
          If you upgrade to a paid plan, checkout is handled by Dodo Payments. SolGuard does not
          collect, store, or process your payment card details, email, or other customer payment
          data. Dodo Payments&apos; privacy practices govern any data you provide during checkout.
          We receive only an event type (for example{' '}
          <code className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[12px] text-slate-700">
            subscription.active
          </code>
          ) used to update your entitlement status; no payment instrument data reaches us.
        </p>
      </LegalSection>

      <LegalSection index="04" title="Your rights">
        <p>
          Because we do not retain personal identifiers in browser storage or our servers, there is
          no account data to export or delete. If you have questions about this policy, visit the{' '}
          <a
            href="/contact"
            className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 transition-colors hover:text-sky-900"
          >
            contact page
          </a>{' '}
          or email{' '}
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
