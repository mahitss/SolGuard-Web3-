import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Blog — SolGuard',
  description:
    'SolGuard blog and security announcements: release notes, deterministic risk rules, and integration updates.',
  path: '/blog',
});

const FEATURED_POST = {
  category: 'Release',
  date: 'Dec 31, 2026',
  readTime: '4 min read',
  title: 'Announcing SolGuard v0.2.0',
  excerpt:
    'A new wire decoder with Lookup Table resolution, RPC SOL and SPL balance diffs, eight deterministic risk rules, and a test-mode billing flow powered by Dodo Payments.',
  highlights: ['v0 + legacy wire decoding', 'RPC balance enrichment', '8 deterministic rules'],
};

const POSTS = [
  {
    category: 'Risk engine',
    date: 'Dec 30, 2026',
    readTime: '6 min read',
    title: '8 Deterministic Risk Rules Explained',
    excerpt:
      'How the risk engine detects authority takeovers, unlimited approvals, closed-account sweeps, and unknown CPI programs before a wallet signs.',
  },
  {
    category: 'Billing',
    date: 'Dec 29, 2026',
    readTime: '3 min read',
    title: 'Dodo Payments Integration',
    excerpt:
      'Test-mode checkout and entitlement webhooks for the Pro preview plan, with no card data touching SolGuard infrastructure.',
  },
];

export default function BlogPage() {
  return (
    <Layout ariaLabel="SolGuard blog and announcements">
      <PageHeader
        eyebrow="Blog"
        title="Blog & Announcements"
        description="Release notes, security research, and engineering updates from the team building SolGuard's transaction firewall."
        breadcrumb="Blog"
      />

      <section className="bg-[#f8fafc] py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8">
          <article className="relative overflow-hidden rounded-3xl bg-[#070b16] p-6 text-white shadow-[0_32px_90px_-32px_rgba(7,11,22,0.6)] sm:p-10">
            <div
              className="sg-grid-bg-dark pointer-events-none absolute inset-0 opacity-60"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-end">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-full border border-sky-400/30 bg-sky-400/15 px-2.5 py-1 font-semibold text-sky-200">
                    {FEATURED_POST.category}
                  </span>
                  <span className="text-slate-400">{FEATURED_POST.date}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">{FEATURED_POST.readTime}</span>
                </div>
                <h2 className="mt-5 max-w-2xl text-balance text-3xl font-semibold leading-[1.1] tracking-[-0.04em] text-white sm:text-4xl">
                  {FEATURED_POST.title}
                </h2>
                <p className="mt-4 max-w-xl text-pretty text-[13.5px] leading-7 text-slate-400">
                  {FEATURED_POST.excerpt}
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {FEATURED_POST.highlights.map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-slate-300"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <span className="font-mono text-[10.5px] text-slate-400">release · v0.2.0</span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                    shipped
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    ['Decoder', 'v0 + legacy'],
                    ['Risk rules', '8 deterministic'],
                    ['Enrichment', 'SOL + SPL diffs'],
                    ['Billing', 'Test mode'],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5"
                    >
                      <dt className="text-[10px] uppercase tracking-[0.12em] text-slate-500">
                        {label}
                      </dt>
                      <dd className="mt-1 text-[11.5px] font-medium text-slate-200">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </article>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {POSTS.map((post) => (
              <article
                key={post.title}
                className="group flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_20px_45px_-24px_rgba(15,23,42,0.25)] sm:p-7"
              >
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-600">
                    {post.category}
                  </span>
                  <span className="text-slate-400">{post.date}</span>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-400">{post.readTime}</span>
                </div>
                <h2 className="mt-4 text-xl font-semibold leading-snug tracking-[-0.03em] text-[#0b1220]">
                  {post.title}
                </h2>
                <p className="mt-2.5 flex-1 text-[13px] leading-6 text-slate-600">{post.excerpt}</p>
                <a
                  href="/changelog"
                  className="mt-5 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-sky-700 transition-colors hover:text-sky-900"
                >
                  Read the changelog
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
              </article>
            ))}
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-5 sm:flex-row sm:items-center sm:px-6">
            <div>
              <p className="text-[13.5px] font-semibold text-[#0b1220]">
                Want to see the release in action?
              </p>
              <p className="mt-1 text-[12.5px] leading-5 text-slate-500">
                Try the live workbench or read the integration docs.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <a href="/simulator" className="sg-btn sg-btn-primary sg-btn-sm">
                Open simulator
              </a>
              <a href="/docs" className="sg-btn sg-btn-secondary sg-btn-sm">
                Read docs
              </a>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
}
