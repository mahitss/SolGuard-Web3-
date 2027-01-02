import type { ReactNode } from 'react';

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  breadcrumb?: string;
  children?: ReactNode;
};

export function PageHeader({ eyebrow, title, description, breadcrumb, children }: PageHeaderProps) {
  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-[#070b16] text-white">
      <div
        className="sg-grid-bg-dark sg-mask-fade pointer-events-none absolute inset-0"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-[#0ea5e9]/15 blur-[120px]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-32 top-10 h-72 w-72 rounded-full bg-indigo-500/10 blur-[100px]"
        aria-hidden
      />
      <div className="relative mx-auto w-full max-w-[1200px] px-5 pb-14 pt-9 sm:px-8 sm:pb-20 sm:pt-12">
        {breadcrumb ? (
          <nav
            aria-label="Breadcrumb"
            className="mb-8 flex flex-wrap items-center gap-1.5 text-xs text-slate-400"
          >
            <a
              href="/"
              className="inline-flex min-h-10 items-center rounded px-1 transition-colors hover:text-white"
            >
              Home
            </a>
            <span aria-hidden="true" className="text-slate-600">
              /
            </span>
            <span aria-current="page" className="font-medium text-slate-200">
              {breadcrumb}
            </span>
          </nav>
        ) : null}

        {eyebrow ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-sky-200">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-hidden="true" />
            {eyebrow}
          </div>
        ) : null}

        <h1 className="mt-5 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.04em] text-white sm:text-5xl lg:text-[3.5rem]">
          {title}
        </h1>

        {description ? (
          <p className="mt-5 max-w-2xl text-pretty text-sm leading-7 text-slate-400 sm:text-base">
            {description}
          </p>
        ) : null}

        {children ? <div className="mt-8">{children}</div> : null}
      </div>
    </section>
  );
}

export default PageHeader;
