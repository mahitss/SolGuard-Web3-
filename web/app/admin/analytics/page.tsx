import type { Metadata } from 'next';
import { AdminShell } from '@/components/AdminShell';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Analytics — SolGuard Admin',
  description: 'SolGuard system metrics and simulation analytics.',
  path: '/admin/analytics',
});

const SUMMARY = [
  { label: 'Simulations (30d)', value: '45.7k', detail: '+12.8% vs prior period' },
  { label: 'p95 latency', value: '42ms', detail: 'Gateway + engine combined' },
  { label: 'Block rate', value: '18.4%', detail: 'CriticalBlock verdicts' },
  { label: 'Error rate', value: '0.21%', detail: '4xx and 5xx responses' },
];

const DISTRIBUTION = [
  {
    label: 'Safe',
    count: '23,752',
    percent: 52,
    bar: 'bg-emerald-500',
    width: 'w-[52%]',
  },
  {
    label: 'Caution',
    count: '13,520',
    percent: 29.6,
    bar: 'bg-amber-500',
    width: 'w-[29.6%]',
  },
  {
    label: 'CriticalBlock',
    count: '8,406',
    percent: 18.4,
    bar: 'bg-rose-500',
    width: 'w-[18.4%]',
  },
];

const FINDINGS = [
  {
    rule: 'SET_AUTHORITY_UNAUTHORIZED',
    count: '42',
    severity: 'Critical',
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  },
  {
    rule: 'FULL_SOL_DRAIN',
    count: '18',
    severity: 'Critical',
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  },
  {
    rule: 'UNLIMITED_TOKEN_APPROVE',
    count: '31',
    severity: 'High',
    badge: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  },
  {
    rule: 'CLOSE_ACCOUNT_SWEEP',
    count: '7',
    severity: 'High',
    badge: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  },
];

const VOLUME_WIDTHS = [
  'h-[38%]',
  'h-[52%]',
  'h-[45%]',
  'h-[68%]',
  'h-[61%]',
  'h-[79%]',
  'h-[88%]',
  'h-[72%]',
  'h-[84%]',
  'h-[91%]',
  'h-[76%]',
  'h-[95%]',
];

export default function AdminAnalyticsPage() {
  return (
    <AdminShell
      title="Analytics"
      description="System metrics, simulation volume, and risk distribution across recent traffic."
      active="analytics"
      actions={
        <span className="inline-flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[11.5px] font-medium text-slate-600">
          <svg viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
            <rect
              x="3"
              y="4.5"
              width="14"
              height="12"
              rx="2"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M3 8h14M7 3v3M13 3v3"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          Last 30 days
        </span>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {SUMMARY.map((item) => (
          <article
            key={item.label}
            className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              {item.label}
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold tracking-[-0.04em] text-[#0b1220]">
              {item.value}
            </p>
            <p className="mt-2 text-[11.5px] text-slate-500">{item.detail}</p>
          </article>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]">
                Simulation Volume
              </h2>
              <p className="mt-0.5 text-[12px] text-slate-500">
                Weekly evaluation throughput over the last 12 weeks
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-400">45,678 total</span>
          </div>

          <div
            className="mt-6 flex h-48 items-end gap-2 sm:gap-3"
            role="img"
            aria-label="Simulation volume over the last twelve weeks, trending upward overall."
          >
            {VOLUME_WIDTHS.map((height, index) => (
              <div key={index} className="flex h-full min-w-0 flex-1 items-end">
                <div
                  className={`w-full rounded-t-md bg-gradient-to-t from-[#070b16] to-sky-500 ${height}`}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between font-mono text-[10px] text-slate-400">
            <span>12w ago</span>
            <span>8w ago</span>
            <span>4w ago</span>
            <span>Now</span>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]">
            Risk Distribution
          </h2>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Verdict breakdown across all evaluations
          </p>

          <div className="mt-6 space-y-5">
            {DISTRIBUTION.map((item) => (
              <div key={item.label}>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-[#0b1220]">{item.label}</span>
                  <span className="font-mono text-slate-500">
                    {item.count} · {item.percent}%
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${item.bar} ${item.width}`} />
                </div>
              </div>
            ))}
          </div>

          <p className="mt-6 rounded-xl border border-slate-100 bg-[#f8fafc] px-3.5 py-3 text-[11.5px] leading-5 text-slate-500">
            Scores are deterministic and reproducible. Re-evaluating the same request always yields
            the same verdict.
          </p>
        </section>
      </div>

      <section className="mt-6 min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]">
            Top Risk Findings
          </h2>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Most frequently triggered deterministic rules
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead className="bg-[#f8fafc] text-[10.5px] uppercase tracking-[0.12em] text-slate-500">
              <tr>
                <th scope="col" className="px-6 py-3 font-semibold">
                  Rule
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Count
                </th>
                <th scope="col" className="px-6 py-3 font-semibold">
                  Severity
                </th>
              </tr>
            </thead>
            <tbody>
              {FINDINGS.map((finding) => (
                <tr key={finding.rule} className="border-t border-slate-100">
                  <td className="px-6 py-3.5 font-mono text-[12px] text-[#0b1220]">
                    {finding.rule}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-[12px] tabular-nums text-slate-600">
                    {finding.count}
                  </td>
                  <td className="px-6 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${finding.badge}`}
                    >
                      {finding.severity}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AdminShell>
  );
}
