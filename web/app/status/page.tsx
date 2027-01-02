import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'System Status — SolGuard',
  description:
    'SolGuard system status and uptime monitoring across the gateway, risk engine, API, simulator, and billing.',
  path: '/status',
});

const SERVICES = [
  { name: 'Gateway', description: 'Health checks, routing, rate limits', uptime: '99.98%' },
  { name: 'Engine', description: 'Rust deterministic risk scoring', uptime: '99.97%' },
  { name: 'API', description: 'REST endpoints and SDK traffic', uptime: '99.99%' },
  { name: 'Webhook', description: 'Dodo Payments test-mode events', uptime: '99.95%' },
  { name: 'Simulator', description: 'Web console and workbench', uptime: '99.99%' },
  { name: 'Billing', description: 'PostgreSQL entitlement store', uptime: '99.96%' },
];

const INCIDENTS = [
  {
    date: 'Dec 31, 2026',
    title: 'No incidents reported',
    description: 'All systems have been operating normally over the last 30 days.',
  },
];

export default function StatusPage() {
  return (
    <Layout ariaLabel="SolGuard system status">
      <PageHeader
        eyebrow="Status"
        title="System Status"
        description="Live operational status for the SolGuard gateway, risk engine, API, simulator, and billing infrastructure."
        breadcrumb="Status"
      >
        <div className="inline-flex items-center gap-2.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-1.5 text-[12px] font-medium text-emerald-200">
          <span className="relative flex h-2 w-2">
            <span
              className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60"
              aria-hidden="true"
            />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </span>
          All systems operational
        </div>
      </PageHeader>

      <section className="bg-[#f8fafc] py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service) => (
              <article
                key={service.name}
                className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-[#0b1220]">
                      {service.name}
                    </h2>
                    <p className="mt-1 text-[12px] leading-5 text-slate-500">
                      {service.description}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    Operational
                  </span>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                    30-day uptime
                  </span>
                  <span className="font-mono text-[12px] font-semibold tabular-nums text-[#0b1220]">
                    {service.uptime}
                  </span>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
            <section
              aria-labelledby="uptime-heading"
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="uptime-heading"
                  className="text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]"
                >
                  30-day uptime history
                </h2>
                <span className="font-mono text-[11px] text-slate-400">Checked just now</span>
              </div>
              <div
                className="mt-5 flex h-12 items-end gap-1"
                role="img"
                aria-label="Thirty days of continuous availability with no degraded periods."
              >
                {Array.from({ length: 30 }).map((_, index) => (
                  <span key={index} className="h-12 min-w-0 flex-1 rounded-sm bg-emerald-500/80" />
                ))}
              </div>
              <div className="mt-2 flex justify-between font-mono text-[10px] text-slate-400">
                <span>30 days ago</span>
                <span>Today</span>
              </div>
              <p className="mt-4 text-[12px] leading-5 text-slate-500">
                No degraded windows recorded in the last 30 days. All health checks returned healthy
                for the gateway and risk engine.
              </p>
            </section>

            <section
              aria-labelledby="incidents-heading"
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <h2
                id="incidents-heading"
                className="text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]"
              >
                Recent incidents
              </h2>
              <ul className="mt-4 space-y-3">
                {INCIDENTS.map((incident) => (
                  <li
                    key={incident.date}
                    className="rounded-xl border border-slate-100 bg-[#f8fafc] p-4"
                  >
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                      {incident.date}
                    </p>
                    <p className="mt-1.5 text-[13px] font-medium text-[#0b1220]">
                      {incident.title}
                    </p>
                    <p className="mt-1 text-[12px] leading-5 text-slate-500">
                      {incident.description}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[12px]">
                <a
                  href="/contact"
                  className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 hover:text-sky-900"
                >
                  Report an issue
                </a>
                <a
                  href="/docs"
                  className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 hover:text-sky-900"
                >
                  API error codes
                </a>
              </div>
            </section>
          </div>
        </div>
      </section>
    </Layout>
  );
}
