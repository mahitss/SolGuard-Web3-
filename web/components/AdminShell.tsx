import type { ReactNode } from 'react';
import { Layout } from './Layout';

const ADMIN_NAV = [
  { key: 'overview', href: '/admin', label: 'Overview' },
  { key: 'users', href: '/admin/users', label: 'Users' },
  { key: 'analytics', href: '/admin/analytics', label: 'Analytics' },
];

interface AdminShellProps {
  title: string;
  description: string;
  active: 'overview' | 'users' | 'analytics';
  actions?: ReactNode;
  children: ReactNode;
}

export function AdminShell({ title, description, active, actions, children }: AdminShellProps) {
  return (
    <Layout ariaLabel={`SolGuard admin — ${title}`}>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto w-full max-w-[1280px] px-5 pb-0 pt-8 sm:px-8 sm:pt-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500" aria-hidden="true" />
                Admin
              </p>
              <h1 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-[#0b1220] sm:text-4xl">
                {title}
              </h1>
              <p className="mt-2 max-w-xl text-[13px] leading-6 text-slate-500">{description}</p>
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
          </div>

          <nav aria-label="Admin sections" className="mt-8 flex flex-wrap gap-1">
            {ADMIN_NAV.map((item) => {
              const isActive = item.key === active;
              return (
                <a
                  key={item.key}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`-mb-px inline-flex min-h-11 items-center rounded-t-lg border-b-2 px-3.5 py-2.5 text-[12.5px] font-medium transition-colors sm:min-h-0 ${
                    isActive
                      ? 'border-sky-500 text-[#0b1220]'
                      : 'border-transparent text-slate-500 hover:text-[#0b1220]'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
        </div>
      </section>

      <div className="bg-[#f6f8fb] py-8 sm:py-10">
        <div className="mx-auto w-full max-w-[1280px] px-5 sm:px-8">{children}</div>
      </div>
    </Layout>
  );
}

export default AdminShell;
