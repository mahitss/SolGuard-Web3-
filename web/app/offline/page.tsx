import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';

export const metadata: Metadata = {
  title: 'Offline - SolGuard',
  description: 'Reconnect to run live Solana transaction simulations with SolGuard.',
  robots: {
    index: false,
    follow: false,
  },
};

const TIPS = [
  {
    title: 'Reconnect to simulate',
    description:
      'Live risk reports come from the SolGuard gateway and Rust engine, so simulations resume as soon as you are back online.',
  },
  {
    title: 'Saved pages stay available',
    description:
      'Pages you visited before going offline remain readable from your device. Gateway responses are never cached.',
  },
  {
    title: 'Install for quick access',
    description:
      'Add SolGuard to your Android home screen from the Chrome menu to launch the console full-screen like a native app.',
  },
];

export default function OfflinePage() {
  return (
    <Layout ariaLabel="SolGuard offline">
      <PageHeader
        eyebrow="Offline"
        title="You’re offline"
        description="SolGuard needs a network connection to run live transaction simulations. Check your connection and try again."
        breadcrumb="Offline"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <a
            href="/"
            className="inline-flex h-12 items-center justify-center rounded-xl bg-white px-5 text-sm font-semibold text-[#070b16] transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070b16]"
          >
            Try again
          </a>
          <a
            href="/simulator"
            className="inline-flex h-12 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
          >
            Open simulator
          </a>
        </div>
      </PageHeader>

      <section className="bg-[#f8fafc] py-14 sm:py-20">
        <div className="mx-auto w-full max-w-[1040px] px-5 sm:px-8">
          <div className="grid gap-4 sm:grid-cols-3">
            {TIPS.map((tip, index) => (
              <article
                key={tip.title}
                className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6"
              >
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0b1220] font-mono text-[11px] font-semibold tabular-nums text-sky-300">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h2 className="mt-4 text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]">
                  {tip.title}
                </h2>
                <p className="mt-2 text-[13px] leading-6 text-slate-600">{tip.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </Layout>
  );
}
