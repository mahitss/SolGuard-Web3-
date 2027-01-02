import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { LoginForm } from '@/components/LoginForm';
import { SiteLogo } from '@/components/SiteLogo';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Sign In — SolGuard',
  description: 'Sign in to the SolGuard console.',
  path: '/login',
});

export default function LoginPage() {
  return (
    <Layout ariaLabel="Sign in to SolGuard">
      <section className="bg-[#f6f8fb] py-14 sm:py-20">
        <div className="mx-auto w-full max-w-[1040px] px-5 sm:px-8">
          <div className="grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_32px_90px_-32px_rgba(15,23,42,0.3)] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <aside className="relative hidden overflow-hidden bg-[#070b16] p-10 text-white lg:flex lg:flex-col lg:justify-between">
              <div
                className="sg-grid-bg-dark sg-mask-fade pointer-events-none absolute inset-0"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -left-20 top-20 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl"
                aria-hidden="true"
              />
              <div className="relative flex items-center gap-2.5">
                <SiteLogo />
                <span className="text-[15px] font-semibold tracking-[-0.025em]">SolGuard</span>
              </div>

              <div className="relative">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-sky-300">
                  Pre-execution firewall
                </p>
                <p className="mt-4 text-2xl font-semibold leading-snug tracking-[-0.035em] text-white">
                  Know what a transaction does before the wallet asks you to sign.
                </p>
                <ul className="mt-6 space-y-2.5 text-[12.5px] text-slate-400">
                  {[
                    'v0 and legacy wire decoding',
                    '8 deterministic risk rules',
                    'Memory-only API keys',
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <p className="relative text-[11px] text-slate-500">
                Non-custodial · No keys or funds stored
              </p>
            </aside>

            <div className="p-6 sm:p-10">
              <div className="mx-auto w-full max-w-md">
                <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                  Welcome back
                </p>
                <h1 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-[#0b1220]">
                  Sign in
                </h1>
                <p className="mt-2 text-[13px] leading-6 text-slate-500">
                  Welcome back to SolGuard
                </p>

                <div className="mt-7">
                  <LoginForm />
                </div>

                <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[11.5px] leading-5 text-slate-500">
                  Account authentication is not connected in this preview. You can use the{' '}
                  <a
                    href="/simulator"
                    className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 hover:text-sky-900"
                  >
                    simulator
                  </a>{' '}
                  without signing in.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
}
