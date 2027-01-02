import type { Metadata } from 'next';
import { AdminShell } from '@/components/AdminShell';
import { AdminUsersTable } from '@/components/AdminUsersTable';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'User Management — SolGuard Admin',
  description: 'Manage SolGuard users and entitlements.',
  path: '/admin/users',
});

export default function AdminUsersPage() {
  return (
    <AdminShell
      title="User Management"
      description="Manage users, roles, and entitlements across the SolGuard preview."
      active="users"
      actions={
        <a href="/admin/analytics" className="sg-btn sg-btn-secondary sg-btn-sm">
          View analytics
        </a>
      }
    >
      <AdminUsersTable />

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          { label: 'Active accounts', value: '3', detail: 'out of 5 preview users' },
          { label: 'Admins', value: '1', detail: 'elevated dashboard access' },
          { label: 'Suspended', value: '1', detail: 'blocked from API usage' },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              {item.label}
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tracking-[-0.04em] text-[#0b1220]">
              {item.value}
            </p>
            <p className="mt-1.5 text-[11.5px] text-slate-500">{item.detail}</p>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
