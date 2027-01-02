import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'About — SolGuard',
  description:
    'About SolGuard — a pre-execution transaction simulator and deterministic security firewall for Solana.',
  path: '/about',
});

const STATS = [
  { value: '8', label: 'Deterministic risk rules' },
  { value: 'v0 + legacy', label: 'Wire transaction decoders' },
  { value: '0', label: 'Keys or funds held' },
  { value: '100%', label: 'Deterministic verdicts' },
];

const PRINCIPLES = [
  {
    title: 'Non-custodial by design',
    description:
      'SolGuard never holds wallets, private keys, or funds and never signs or submits transactions on your behalf.',
  },
  {
    title: 'Deterministic over probabilistic',
    description:
      'The same request always produces the same score and findings. No LLM guesswork, no hidden heuristics.',
  },
  {
    title: 'Explainable findings',
    description:
      'Every rule returns a stable identifier, score impact, and human-readable reason that can be audited.',
  },
  {
    title: 'Local-first where possible',
    description:
      'Offline decoding and evaluation work without RPC. Live enrichment is an explicit opt-in through simulate_rpc.',
  },
];

const PIPELINE = [
  {
    step: '01',
    title: 'Decode',
    description:
      'Parse legacy and v0 wire transactions into a deterministic snapshot of accounts, instructions, and authorities.',
  },
  {
    step: '02',
    title: 'Resolve',
    description:
      'Resolve Address Lookup Tables via RPC and reject deactivated or unresolved accounts before scoring.',
  },
  {
    step: '03',
    title: 'Enrich',
    description:
      'Optionally fetch pre/post SOL lamports and SPL token balance diffs with getBalance and simulateTransaction.',
  },
  {
    step: '04',
    title: 'Enforce',
    description:
      'Run eight deterministic risk rules and return a 0–100 score with Safe, Caution, or CriticalBlock verdict.',
  },
];

export default function AboutPage() {
  return (
    <Layout ariaLabel="About SolGuard">
      <PageHeader
        eyebrow="About SolGuard"
        title="Built for security."
        description="SolGuard is a pre-execution transaction simulator and security firewall for Solana. We help teams decode, enrich, and enforce deterministic verdicts before a wallet signs."
        breadcrumb="About"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <a
            href="/simulator"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#070b16] transition-colors hover:bg-sky-100"
          >
            Open the simulator
            <svg viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
              <path
                d="M4.5 10h11m-4-4l4 4-4 4"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
          <a
            href="/docs"
            className="inline-flex h-11 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
          >
            Read the documentation
          </a>
        </div>
      </PageHeader>

      <section className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto grid w-full max-w-[1200px] grid-cols-2 gap-px overflow-hidden rounded-none bg-slate-200 px-0 sm:px-8 lg:grid-cols-4">
          {STATS.map((stat) => (
            <div key={stat.label} className="bg-white px-5 py-8 sm:px-7 sm:py-10">
              <p className="font-mono text-2xl font-semibold tracking-[-0.04em] text-[#0b1220] sm:text-3xl">
                {stat.value}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-5 text-slate-500">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#f8fafc] py-16 sm:py-24">
        <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-5 sm:px-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-600">
              Why SolGuard exists
            </p>
            <h2 className="mt-4 text-balance text-3xl font-semibold tracking-[-0.04em] text-[#0b1220] sm:text-4xl">
              Wallets show you what a transaction claims to do. SolGuard shows what it actually
              does.
            </h2>
            <div className="mt-5 space-y-4 text-sm leading-7 text-slate-600">
              <p>
                Solana transactions can hide authority changes, delegate approvals, closed-account
                sweeps, and nested CPI calls behind opaque instruction data. Signing without
                decoding is a blind trust exercise.
              </p>
              <p>
                SolGuard sits between your application and the wallet signature. It decodes wire
                bytes, resolves lookup tables, enriches balances when RPC is configured, and returns
                a structured risk report your interface can enforce on.
              </p>
            </div>
            <div className="mt-7 flex flex-wrap gap-2.5">
              {['Rust engine', 'Go gateway', 'TypeScript SDK', 'Prometheus metrics'].map((item) => (
                <span
                  key={item}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11.5px] font-medium text-slate-600"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            {PRINCIPLES.map((principle) => (
              <article
                key={principle.title}
                className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#070b16] text-sky-300">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    className="h-[18px] w-[18px]"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 3.5l7 2.8v5c0 4.2-2.7 7.1-7 9.2-4.3-2.1-7-5-7-9.2v-5l7-2.8z"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M8.8 12.1l2 2 4.2-4.3"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <h3 className="mt-4 text-[14.5px] font-semibold tracking-[-0.015em] text-[#0b1220]">
                  {principle.title}
                </h3>
                <p className="mt-1.5 text-[12.5px] leading-6 text-slate-600">
                  {principle.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-slate-200/80 bg-white py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-600">
              Pipeline
            </p>
            <h2 className="mt-4 text-balance text-3xl font-semibold tracking-[-0.04em] text-[#0b1220] sm:text-4xl">
              From raw bytes to an enforceable verdict.
            </h2>
          </div>
          <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PIPELINE.map((stage) => (
              <li
                key={stage.step}
                className="min-w-0 rounded-2xl border border-slate-200 bg-[#f8fafc] p-5"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#0b1220] font-mono text-[10.5px] font-semibold text-sky-300">
                  {stage.step}
                </span>
                <h3 className="mt-4 text-[14.5px] font-semibold text-[#0b1220]">{stage.title}</h3>
                <p className="mt-1.5 text-[12.5px] leading-6 text-slate-600">{stage.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-[#f8fafc] py-16 sm:py-20">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-[#070b16] px-6 py-10 text-white shadow-[0_32px_90px_-32px_rgba(7,11,22,0.6)] sm:px-10 sm:py-12">
            <div
              className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-xl">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-sky-300">
                  Try it with a real payload
                </p>
                <h2 className="mt-3 text-balance text-2xl font-semibold tracking-[-0.035em] text-white sm:text-3xl">
                  Run a deterministic evaluation in under a second.
                </h2>
                <p className="mt-2.5 text-[13px] leading-6 text-slate-400">
                  No account required. Paste raw wire bytes or start from a sample snapshot and see
                  the full risk report.
                </p>
              </div>
              <a
                href="/simulator"
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#070b16] transition-colors hover:bg-sky-100"
              >
                Launch Console
                <svg viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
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
        </div>
      </section>
    </Layout>
  );
}
