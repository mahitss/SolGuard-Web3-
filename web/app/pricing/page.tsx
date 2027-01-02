import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Pricing — SolGuard',
  description:
    'SolGuard pricing plans for individual developers, growing teams, and production deployments. Billing runs in Dodo Payments test mode.',
  path: '/pricing',
});

const PLANS = [
  {
    name: 'Free',
    price: '$0',
    cadence: 'forever',
    description: 'For individual developers exploring Solana transaction safety.',
    features: [
      'Offline transaction decoding',
      '8 deterministic risk rules',
      'Local rate limits',
      'v0 + legacy wire decoding',
      'No payment method required',
    ],
    cta: { label: 'Start simulating', href: '/simulator' },
    highlighted: false,
  },
  {
    name: 'Pro',
    price: '$49',
    cadence: 'per month',
    description: 'For growing teams that need higher limits and RPC enrichment.',
    features: [
      'Everything in Free',
      'Higher gateway rate limits',
      'Priority RPC enrichment',
      'API key SLA',
      'Dodo Payments test-mode checkout',
    ],
    cta: { label: 'Try the console', href: '/simulator#pricing' },
    highlighted: true,
  },
  {
    name: 'Enterprise',
    price: '$499',
    cadence: 'per month',
    description: 'For production teams with custom compliance and throughput needs.',
    features: [
      'Everything in Pro',
      'Custom rate limits',
      'Dedicated support',
      'SLA guarantees',
      'Custom integration review',
    ],
    cta: { label: 'Contact us', href: '/contact' },
    highlighted: false,
  },
];

const FAQS = [
  {
    question: 'Is billing live yet?',
    answer:
      'Paid plans operate in Dodo Payments test mode while the integration is in preview. Test-mode checkouts are not real payments, carry no cash value, and are not eligible for refunds.',
  },
  {
    question: 'Can I use SolGuard without an API key?',
    answer:
      'Yes. The console and the Free tier work without payment keys or authentication. If the gateway is configured with API_KEYS_SHA256, you can enter a key in the console toolbar. It stays in memory only for that tab.',
  },
  {
    question: 'What happens when I enable simulate_rpc?',
    answer:
      'The engine fetches pre/post SOL lamports and SPL token balance diffs from its configured SOLANA_RPC_URL. If the RPC URL is not configured, the gateway returns a 503 with the rpc_not_configured error code.',
  },
  {
    question: 'Does SolGuard ever hold my keys or funds?',
    answer:
      'No. SolGuard is non-custodial. It decodes and evaluates transaction data you provide and never signs or submits transactions on your behalf.',
  },
];

export default function PricingPage() {
  return (
    <Layout ariaLabel="SolGuard pricing">
      <PageHeader
        eyebrow="Pricing"
        title="Simple, transparent pricing"
        description="Start free with deterministic decoding and risk scoring. Upgrade when you need higher gateway limits and priority RPC enrichment."
        breadcrumb="Pricing"
      >
        <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-slate-300">
          <span className="rounded-full bg-amber-400/15 px-2 py-0.5 font-semibold text-amber-200">
            Test Mode / Preview
          </span>
          Paid tiers use Dodo Payments test mode. No real charges are collected.
        </div>
      </PageHeader>

      <section className="bg-[#f8fafc] py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8">
          <div className="grid gap-5 lg:grid-cols-3">
            {PLANS.map((plan) => (
              <article
                key={plan.name}
                className={`relative flex min-w-0 flex-col overflow-hidden rounded-2xl p-6 sm:p-7 ${
                  plan.highlighted
                    ? 'border border-white/10 bg-[#070b16] text-white shadow-[0_32px_80px_-30px_rgba(7,11,22,0.65)]'
                    : 'border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                }`}
              >
                {plan.highlighted ? (
                  <>
                    <div
                      className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl"
                      aria-hidden="true"
                    />
                    <div className="absolute right-5 top-5 rounded-full border border-sky-400/30 bg-sky-400/15 px-2.5 py-1 text-[10px] font-semibold text-sky-200">
                      Most popular
                    </div>
                  </>
                ) : null}

                <div className="relative">
                  <h2
                    className={`text-lg font-semibold tracking-[-0.03em] ${
                      plan.highlighted ? 'text-white' : 'text-[#0b1220]'
                    }`}
                  >
                    {plan.name}
                  </h2>
                  <p
                    className={`mt-1.5 max-w-xs text-[12.5px] leading-5 ${
                      plan.highlighted ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {plan.description}
                  </p>

                  <div className="mt-6 flex items-baseline gap-1.5">
                    <span
                      className={`font-mono text-4xl font-semibold tracking-[-0.05em] ${
                        plan.highlighted ? 'text-white' : 'text-[#0b1220]'
                      }`}
                    >
                      {plan.price}
                    </span>
                    <span
                      className={`text-[12px] ${
                        plan.highlighted ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {plan.cadence}
                    </span>
                  </div>

                  <a
                    href={plan.cta.href}
                    className={`mt-6 inline-flex h-10 w-full items-center justify-center rounded-xl px-4 text-[13px] font-semibold transition-colors ${
                      plan.highlighted
                        ? 'bg-white text-[#070b16] hover:bg-sky-100'
                        : 'border border-slate-200 bg-white text-[#0b1220] hover:bg-slate-50'
                    }`}
                  >
                    {plan.cta.label}
                  </a>

                  <ul
                    className={`mt-7 flex flex-col gap-3 border-t pt-6 text-[12.5px] leading-5 ${
                      plan.highlighted
                        ? 'border-white/10 text-slate-300'
                        : 'border-slate-100 text-slate-600'
                    }`}
                  >
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                            plan.highlighted
                              ? 'border border-sky-400/40 bg-sky-400/15 text-sky-300'
                              : 'bg-[#0b1220] text-white'
                          }`}
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 12 12" fill="none" className="h-2.5 w-2.5">
                            <path
                              d="M2.5 6.2l2.2 2.2 4.8-4.9"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                        <span className="min-w-0 break-words">{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>

          <p className="mt-6 text-center text-[11.5px] leading-5 text-slate-500">
            Paid tiers are shown in preview. Read the{' '}
            <a
              href="/refunds"
              className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 hover:text-sky-900"
            >
              Refund &amp; Cancellation Policy
            </a>{' '}
            for test-mode billing details.
          </p>
        </div>
      </section>

      <section className="border-t border-slate-200/80 bg-white py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[880px] px-5 sm:px-8">
          <div className="text-center">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-600">
              FAQ
            </p>
            <h2 className="mt-4 text-balance text-3xl font-semibold tracking-[-0.04em] text-[#0b1220]">
              Questions before you upgrade?
            </h2>
          </div>

          <div className="mt-10 space-y-3">
            {FAQS.map((faq) => (
              <details
                key={faq.question}
                className="group rounded-2xl border border-slate-200 bg-[#f8fafc] px-5 py-4 open:bg-white"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left text-[13.5px] font-semibold text-[#0b1220]">
                  {faq.question}
                  <svg
                    viewBox="0 0 20 20"
                    fill="none"
                    className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  >
                    <path
                      d="M5 7.5l5 5 5-5"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </summary>
                <p className="mt-3 text-[13px] leading-6 text-slate-600">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </Layout>
  );
}
