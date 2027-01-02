import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';

export const metadata: Metadata = {
  title: 'Page Not Found — SolGuard',
  description: 'The page you are looking for does not exist.',
};

export default function NotFound() {
  return (
    <Layout ariaLabel="Page not found">
      <section className="relative flex flex-1 items-center overflow-hidden bg-[#070b16] py-24 text-white sm:py-32">
        <div
          className="sg-grid-bg-dark sg-mask-fade pointer-events-none absolute inset-0"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[680px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#0ea5e9]/15 blur-[120px]"
          aria-hidden="true"
        />
        <div className="relative mx-auto w-full max-w-[640px] px-5 text-center sm:px-8">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-300">
            404 · Route not found
          </p>
          <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.04em] text-white sm:text-5xl">
            Page not found
          </h1>
          <p className="mx-auto mt-5 max-w-md text-pretty text-sm leading-7 text-slate-400">
            The page you are looking for does not exist or may have been moved. Head back to the
            console to keep simulating transactions.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href="/"
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-white px-5 text-sm font-semibold text-[#070b16] transition-colors hover:bg-sky-100 sm:w-auto"
            >
              Go home
            </a>
            <a
              href="/docs"
              className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10 sm:w-auto"
            >
              Read the docs
            </a>
          </div>
        </div>
      </section>
    </Layout>
  );
}
