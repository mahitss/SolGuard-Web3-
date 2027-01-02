import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Changelog — SolGuard',
  description:
    'SolGuard release notes and changelog: decoder upgrades, deterministic risk rules, billing, and observability.',
  path: '/changelog',
});

const RELEASES = [
  {
    version: 'v0.2.0',
    date: 'December 31, 2026',
    status: 'Current',
    summary:
      'The decoder, enrichment, and risk engine reach feature parity with the console and SDK.',
    changes: [
      'Added v0 transaction decoder with Address Lookup Table resolution',
      'Added RPC SOL and SPL balance diffs via getBalance and simulateTransaction',
      'Added 8 deterministic risk rules with stable rule identifiers',
      'Added Dodo Payments test-mode webhook and entitlement lookup',
      'Added Prometheus metrics endpoint and PostgreSQL billing persistence',
    ],
  },
  {
    version: 'v0.1.0',
    date: 'December 18, 2026',
    status: 'Initial preview',
    summary: 'First public preview of the non-custodial Solana transaction firewall.',
    changes: [
      'Shipped the Rust risk engine and Go gateway boundary',
      'Published the TypeScript SDK with typed EvaluateRequest and RiskReport contracts',
      'Launched the interactive console with snapshot JSON presets',
      'Added raw base64 wire transaction evaluation',
    ],
  },
];

export default function ChangelogPage() {
  return (
    <Layout ariaLabel="SolGuard changelog">
      <PageHeader
        eyebrow="Changelog"
        title="Changelog"
        description="Every meaningful change to the SolGuard engine, gateway, SDK, and web console."
        breadcrumb="Changelog"
      />

      <section className="bg-[#f8fafc] py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[920px] px-5 sm:px-8">
          <ol className="relative space-y-5 border-l border-slate-200 pl-5 sm:space-y-6 sm:pl-8">
            {RELEASES.map((release) => (
              <li key={release.version} className="relative min-w-0">
                <span
                  className="absolute -left-[27px] top-6 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-[#f8fafc] bg-sky-500 sm:-left-[39px]"
                  aria-hidden="true"
                />
                <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_24px_70px_-40px_rgba(15,23,42,0.25)] sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="rounded-lg bg-[#070b16] px-2.5 py-1 font-mono text-[11.5px] font-semibold text-sky-300">
                        {release.version}
                      </span>
                      <span className="text-[12px] text-slate-500">{release.date}</span>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
                        release.status === 'Current'
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                          : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200'
                      }`}
                    >
                      {release.status}
                    </span>
                  </div>

                  <p className="mt-4 text-[14px] font-medium leading-6 text-[#0b1220]">
                    {release.summary}
                  </p>

                  <ul className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                    {release.changes.map((change) => (
                      <li
                        key={change}
                        className="flex min-w-0 items-start gap-2.5 text-[13px] leading-6 text-slate-600"
                      >
                        <span
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500"
                          aria-hidden="true"
                        />
                        <span className="min-w-0">{change}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              </li>
            ))}
          </ol>

          <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-5 sm:flex-row sm:items-center sm:px-6">
            <p className="text-[12.5px] leading-5 text-slate-500">
              Looking for usage details? The documentation covers every endpoint and error code.
            </p>
            <a href="/docs" className="sg-btn sg-btn-secondary sg-btn-sm shrink-0">
              Read documentation
            </a>
          </div>
        </div>
      </section>
    </Layout>
  );
}
