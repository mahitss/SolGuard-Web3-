import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { RegisterForm } from '@/components/RegisterForm';
import { SiteLogo } from '@/components/SiteLogo';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Create Account — SolGuard',
  description: 'Create a SolGuard account to manage API keys and billing.',
  path: '/register',
});

export default function RegisterPage() {
  return (
    <Layout ariaLabel="Create a SolGuard account">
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
                  Start in minutes
                </p>
                <p className="mt-4 text-2xl font-semibold leading-snug tracking-[-0.035em] text-white">
                  Decode, enrich, and enforce deterministic verdicts before every signature.
                </p>
                <ul className="mt-6 space-y-2.5 text-[12.5px] text-slate-400">
                  {[
                    'Free tier with no payment method',
                    'Typed @solguard/sdk client',
                    'RPC SOL and SPL balance diffs',
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <p className="relative text-[11px] text-slate-500">
                Preview signup · No payment details required
              </p>
            </aside>

            <div className="p-6 sm:p-10">
              <div className="mx-auto w-full max-w-md">
                <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                  Get started
                </p>
                <h1 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-[#0b1220]">
                  Create account
                </h1>
                <p className="mt-2 text-[13px] leading-6 text-slate-500">Join SolGuard today</p>

                <div className="mt-7">
                  <RegisterForm />
                </div>

                <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[11.5px] leading-5 text-slate-500">
                  Account registration is not connected in this preview. You can use the{' '}
                  <a
                    href="/simulator"
                    className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-4 hover:text-sky-900"
                  >
                    simulator
                  </a>{' '}
                  without an account.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
}
