import type { ReactNode } from 'react';
import { Layout } from './Layout';
import { PageHeader } from './PageHeader';

const LEGAL_LINKS = [
  { href: '/terms', label: 'Terms of Service' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/refunds', label: 'Refund & Cancellation Policy' },
];

interface LegalPageProps {
  title: string;
  currentPath: string;
  eyebrow: string;
  summary: string;
  lastUpdated: string;
  children: ReactNode;
}

export function LegalPage({
  title,
  currentPath,
  eyebrow,
  summary,
  lastUpdated,
  children,
}: LegalPageProps) {
  return (
    <Layout ariaLabel={`${title} — SolGuard legal`}>
      <PageHeader eyebrow={eyebrow} title={title} description={summary} breadcrumb={title} />

      <div className="mx-auto w-full max-w-[1200px] px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-8 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-14">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                Last updated
              </p>
              <p className="mt-1.5 text-sm font-medium text-[#0b1220]">{lastUpdated}</p>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                  Legal documents
                </p>
                <nav aria-label="Legal documents" className="mt-3 flex flex-col gap-1">
                  {LEGAL_LINKS.map((link) => {
                    const active = link.href === currentPath;
                    return (
                      <a
                        key={link.href}
                        href={link.href}
                        aria-current={active ? 'page' : undefined}
                        className={`inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-[13px] transition-colors sm:min-h-0 ${
                          active
                            ? 'bg-[#070b16] font-medium text-white'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-[#0b1220]'
                        }`}
                      >
                        {link.label}
                      </a>
                    );
                  })}
                </nav>
              </div>

              <div className="mt-5 rounded-xl border border-sky-100 bg-sky-50 p-4">
                <p className="text-[11.5px] font-semibold text-sky-900">Questions?</p>
                <p className="mt-1 text-[11.5px] leading-5 text-sky-800/80">
                  Reach the team through the contact form and we will follow up.
                </p>
                <a
                  href="/contact"
                  className="mt-1 inline-flex min-h-10 items-center gap-1.5 text-[11.5px] font-semibold text-sky-700 hover:text-sky-900 sm:min-h-0 sm:mt-2.5"
                >
                  Contact support
                  <svg viewBox="0 0 20 20" fill="none" className="h-3 w-3" aria-hidden="true">
                    <path
                      d="M4.5 10h11m-4-4l4 4-4 4"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </a>
              </div>
            </div>
          </aside>

          <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_24px_70px_-40px_rgba(15,23,42,0.25)] sm:p-10">
            <div className="space-y-10">{children}</div>
          </article>
        </div>
      </div>
    </Layout>
  );
}

interface LegalSectionProps {
  index: string;
  title: string;
  children: ReactNode;
}

export function LegalSection({ index, title, children }: LegalSectionProps) {
  return (
    <section aria-labelledby={`legal-section-${index}`}>
      <div className="flex items-start gap-3.5">
        <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#070b16] font-mono text-[10.5px] font-semibold text-sky-300">
          {index}
        </span>
        <h2
          id={`legal-section-${index}`}
          className="text-[17px] font-semibold tracking-[-0.025em] text-[#0b1220] sm:text-lg"
        >
          {title}
        </h2>
      </div>
      <div className="mt-3 text-[13.5px] leading-7 text-slate-600 sm:pl-[42px]">{children}</div>
    </section>
  );
}

export default LegalPage;
