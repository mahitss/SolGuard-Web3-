import type { Metadata } from 'next';
import { ContactForm } from '@/components/ContactForm';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Contact — SolGuard',
  description: 'Get in touch with the SolGuard team about the simulator, API, or paid plans.',
  path: '/contact',
});

const SUPPORT_POINTS = [
  {
    title: 'Technical or API questions',
    description: 'Include the endpoint, error code, and a redacted request body if possible.',
  },
  {
    title: 'Billing in test mode',
    description: 'Share the account ID used for the preview checkout lookup — never an API key.',
  },
  {
    title: 'Security reports',
    description: 'Describe the affected surface and reproduction steps. Do not include secrets.',
  },
];

export default function ContactPage() {
  return (
    <Layout ariaLabel="Contact SolGuard">
      <PageHeader
        eyebrow="Contact"
        title="Contact Us"
        description="Have questions about SolGuard, our transaction simulator, or our paid plans? Send us a message and we'll get back to you."
        breadcrumb="Contact"
      />

      <section className="bg-[#f8fafc] py-14 sm:py-20">
        <div className="mx-auto grid w-full max-w-[1120px] gap-8 px-5 sm:px-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-10">
          <aside className="flex min-w-0 flex-col justify-between gap-8 overflow-hidden rounded-2xl bg-[#070b16] p-6 text-white shadow-[0_28px_70px_-30px_rgba(7,11,22,0.55)] sm:p-8">
            <div className="relative">
              <div
                className="pointer-events-none absolute -right-20 -top-24 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl"
                aria-hidden="true"
              />
              <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-sky-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                Support channels
              </p>
              <h2 className="mt-5 text-2xl font-semibold tracking-[-0.035em] text-white">
                Talk to the team behind the firewall.
              </h2>
              <p className="mt-3 text-[13px] leading-6 text-slate-400">
                SolGuard is maintained by a small team focused on pre-execution transaction
                security. Messages are typically reviewed within one business day.
              </p>

              <ul className="mt-7 space-y-4">
                {SUPPORT_POINTS.map((point) => (
                  <li key={point.title} className="flex min-w-0 items-start gap-3">
                    <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-sky-400/30 bg-sky-400/10 text-sky-300">
                      <svg
                        viewBox="0 0 12 12"
                        fill="none"
                        className="h-2.5 w-2.5"
                        aria-hidden="true"
                      >
                        <path
                          d="M2.5 6.2l2.2 2.2 4.8-4.9"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-slate-100">{point.title}</p>
                      <p className="mt-0.5 text-[12px] leading-5 text-slate-400">
                        {point.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <p className="text-[12px] font-medium text-slate-200">Prefer self-serve?</p>
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-[12px]">
                <a href="/docs" className="text-sky-300 transition-colors hover:text-sky-200">
                  Read the docs
                </a>
                <a href="/status" className="text-sky-300 transition-colors hover:text-sky-200">
                  Check system status
                </a>
                <a href="/refunds" className="text-sky-300 transition-colors hover:text-sky-200">
                  Billing policy
                </a>
              </div>
            </div>
          </aside>

          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_24px_70px_-40px_rgba(15,23,42,0.25)] sm:p-8">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              Send a message
            </p>
            <h2 className="mt-2 text-xl font-semibold tracking-[-0.03em] text-[#0b1220]">
              How can we help?
            </h2>
            <p className="mt-1.5 text-[13px] leading-6 text-slate-500">
              Fill in the form and we&rsquo;ll route your note to the right person.
            </p>
            <div className="mt-6">
              <ContactForm />
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
}
