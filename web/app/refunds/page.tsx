import type { Metadata } from 'next';
import { LegalPage, LegalSection } from '@/components/LegalPage';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Refund & Cancellation Policy — SolGuard',
  description:
    'SolGuard billing operates in Dodo Payments test mode. Learn about cancellation timing, test-mode refunds, and how to get in touch.',
  path: '/refunds',
});

export default function RefundsPage() {
  return (
    <LegalPage
      title="Refund & Cancellation Policy"
      currentPath="/refunds"
      eyebrow="Legal · Billing"
      summary="How cancellations and refunds work while SolGuard plans operate in Dodo Payments test mode."
      lastUpdated="December 31, 2026"
    >
      <LegalSection index="01" title="Test-mode note">
        <p>
          SolGuard&apos;s paid plans operate in Dodo Payments test mode. Test-mode checkouts are not
          real payments, carry no cash value, and are not eligible for refunds because no funds are
          collected. Live-mode billing is not yet active.
        </p>
      </LegalSection>

      <LegalSection index="02" title="Cancellation">
        <p>
          You may cancel a Pro (preview) subscription at any time. Cancellation takes effect at the
          end of the current billing period, and you keep access until that period ends. Because
          test mode does not collect payment, no prorated refunds apply.
        </p>
      </LegalSection>

      <LegalSection index="03" title="Refunds">
        <p>
          No real charges are processed in test mode, so there is nothing to refund. If live-mode
          billing is enabled in the future, refund requests will be reviewed case by case. Visit the{' '}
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

      <LegalSection index="04" title="Contact">
        <p>
          Billing questions? Reach the team through the{' '}
          <a
            href="/contact"
            className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 transition-colors hover:text-sky-900"
          >
            contact form
          </a>{' '}
          and include the email used for your preview checkout.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
