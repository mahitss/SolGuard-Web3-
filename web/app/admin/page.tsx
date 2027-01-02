import type { Metadata } from 'next';
import { AdminShell } from '@/components/AdminShell';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Admin Dashboard — SolGuard',
  description: 'SolGuard admin dashboard for system overview and management.',
  path: '/admin',
});

const METRICS = [
  {
    label: 'Total Users',
    value: '1,234',
    detail: '+4.2% this month',
    tone: 'text-emerald-600',
  },
  {
    label: 'Transactions Simulated',
    value: '45,678',
    detail: '+12.8% this month',
    tone: 'text-emerald-600',
  },
  {
    label: 'Critical Threats',
    value: '12',
    detail: 'Flagged in the last 24h',
    tone: 'text-rose-600',
  },
  {
    label: 'System Uptime',
    value: '99.9%',
    detail: 'Rolling 30-day average',
    tone: 'text-emerald-600',
  },
];

const ACTIVITY = [
  {
    time: '2m ago',
    user: 'alice@example.com',
    action: 'Simulated transaction',
    status: 'Safe',
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  },
  {
    time: '15m ago',
    user: 'bob@example.com',
    action: 'CriticalBlock detected',
    status: 'Blocked',
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  },
  {
    time: '1h ago',
    user: 'carol@example.com',
    action: 'API key created',
    status: 'Success',
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  },
];

const HEALTH = [
  { name: 'Gateway', detail: 'HTTP routing + rate limits' },
  { name: 'Engine', detail: 'Rust deterministic scorer' },
  { name: 'Database', detail: 'PostgreSQL entitlements' },
  { name: 'Webhooks', detail: 'Dodo Payments test mode' },
];

export default function AdminDashboard() {
  return (
    <AdminShell
      title="Admin Dashboard"
      description="System overview and management for the SolGuard gateway, risk engine, and billing stack."
      active="overview"
      actions={
        <>
          <a href="/admin/analytics" className="sg-btn sg-btn-secondary sg-btn-sm">
            View analytics
          </a>
          <a href="/simulator" className="sg-btn sg-btn-primary sg-btn-sm">
            Open console
          </a>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {METRICS.map((metric) => (
          <article
            key={metric.label}
            className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              {metric.label}
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold tracking-[-0.04em] text-[#0b1220]">
              {metric.value}
            </p>
            <p className={`mt-2 text-[11.5px] font-medium ${metric.tone}`}>{metric.detail}</p>
          </article>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,0.85fr)]">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]">
                Recent Activity
              </h2>
              <p className="mt-0.5 text-[12px] text-slate-500">
                Latest evaluation and account events
              </p>
            </div>
            <a
              href="/admin/users"
              className="text-[12px] font-semibold text-sky-700 hover:text-sky-900"
            >
              View users
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead className="bg-[#f8fafc] text-[10.5px] uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th scope="col" className="px-6 py-3 font-semibold">
                    Time
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    User
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Action
                  </th>
                  <th scope="col" className="px-6 py-3 font-semibold">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {ACTIVITY.map((row) => (
                  <tr key={`${row.user}-${row.action}`} className="border-t border-slate-100">
                    <td className="px-6 py-3.5 text-[12px] text-slate-500">{row.time}</td>
                    <td className="px-4 py-3.5 text-[12.5px] text-slate-700">{row.user}</td>
                    <td className="px-4 py-3.5 text-[12.5px] text-slate-700">{row.action}</td>
                    <td className="px-6 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${row.badge}`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]">
            System Health
          </h2>
          <p className="mt-0.5 text-[12px] text-slate-500">Service-level health snapshot</p>

          <ul className="mt-5 space-y-3">
            {HEALTH.map((service) => (
              <li
                key={service.name}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#f8fafc] px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium text-[#0b1220]">{service.name}</p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{service.detail}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  Healthy
                </span>
              </li>
            ))}
          </ul>

          <a
            href="/status"
            className="mt-5 inline-flex h-9 w-full items-center justify-center rounded-lg border border-slate-200 bg-white text-[12px] font-semibold text-[#0b1220] transition-colors hover:bg-slate-50"
          >
            View public status page
          </a>
        </section>
      </div>
    </AdminShell>
  );
}
