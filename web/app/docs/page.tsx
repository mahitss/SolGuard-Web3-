import type { Metadata } from 'next';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Documentation — SolGuard',
  description:
    'SolGuard API and integration documentation: install the TypeScript SDK, call the gateway, and handle error codes.',
  path: '/docs',
});

const DOC_NAV = [
  { href: '#getting-started', label: 'Getting Started' },
  { href: '#api-reference', label: 'API Reference' },
  { href: '#sdk-installation', label: 'SDK Installation' },
  { href: '#webhook-integration', label: 'Webhook Integration' },
  { href: '#error-handling', label: 'Error Handling' },
];

const ENDPOINTS = [
  {
    method: 'GET',
    path: '/health',
    description: 'Gateway and engine health probe. Never requires an API key.',
  },
  {
    method: 'POST',
    path: '/v1/simulate',
    description: 'Evaluate an EvaluateRequest snapshot and return a deterministic RiskReport.',
  },
  {
    method: 'POST',
    path: '/v1/decode-evaluate',
    description: 'Decode base64 wire bytes, optionally enrich via RPC, and evaluate.',
  },
  {
    method: 'GET',
    path: '/v1/billing/status',
    description: 'Look up the plan and entitlement status for an account_id.',
  },
];

const ERROR_CODES = [
  { code: '400', meaning: 'Malformed request body, enum value, or base64 transaction.' },
  { code: '401', meaning: 'Gateway requires a valid X-API-Key matching API_KEYS_SHA256.' },
  { code: '413', meaning: 'Request body exceeds the gateway 1 MiB limit.' },
  { code: '429', meaning: 'Sliding-window rate limit exceeded; retry after the window resets.' },
  {
    code: '502',
    meaning: 'Engine or RPC request failed (for example rpc_request_failed).',
  },
  {
    code: '503',
    meaning: 'Engine unavailable or rpc_not_configured when simulate_rpc is enabled.',
  },
  { code: '504', meaning: 'Engine did not respond within the gateway timeout.' },
];

const GETTING_STARTED_CODE = `# 1. Start the console locally (gateway + engine required for live calls)
cd web
pnpm install
pnpm dev

# 2. Point the web app at your gateway
NEXT_PUBLIC_GATEWAY_URL=http://127.0.0.1:8080`;

const SDK_CODE = `import { SolGuardClient } from '@solguard/sdk';

const client = new SolGuardClient({
  baseUrl: process.env.NEXT_PUBLIC_GATEWAY_URL!,
});

const report = await client.simulate(snapshot);

if (report.severity === 'CriticalBlock') {
  throw new Error('Transaction blocked by SolGuard');
}`;

const DECODE_CODE = `const report = await client.decodeEvaluate({
  tx_base64: 'AQIDBAUGBwgJCgsMDQ4PEA==',
  allowlist: [],
  // simulate_rpc: true, // requires SOLANA_RPC_URL on the engine
});`;

const WEBHOOK_CODE = `// Dodo Payments test-mode webhook events update entitlements.
// Only the event type and subscription reference are persisted —
// no payment instrument data reaches SolGuard.
type BillingEvent = {
  type: 'subscription.active' | 'subscription.cancelled';
  account_id: string;
};`;

export default function DocsPage() {
  return (
    <Layout ariaLabel="SolGuard documentation">
      <PageHeader
        eyebrow="Documentation"
        title="Documentation"
        description="Everything you need to install the SDK, call the gateway, decode wire transactions, and handle deterministic risk reports."
        breadcrumb="Documentation"
      />

      <div className="bg-[#f8fafc] py-12 sm:py-16">
        <div className="mx-auto grid w-full max-w-[1200px] gap-8 px-5 sm:px-8 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-12">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <nav
              aria-label="Documentation sections"
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <p className="px-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                On this page
              </p>
              <ul className="mt-2.5 flex flex-col gap-0.5">
                {DOC_NAV.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      className="block rounded-lg px-2.5 py-2 text-[12.5px] text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#0b1220]"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
              <div className="mt-4 border-t border-slate-100 pt-4">
                <a
                  href="/simulator"
                  className="flex h-9 items-center justify-center rounded-lg bg-[#070b16] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1b2b4d]"
                >
                  Open simulator
                </a>
              </div>
            </nav>
          </aside>

          <div className="min-w-0 space-y-6">
            <section
              id="getting-started"
              className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_24px_70px_-40px_rgba(15,23,42,0.25)] sm:p-8"
            >
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-sky-600">
                01 · Guide
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[#0b1220]">
                Getting Started
              </h2>
              <p className="mt-3 text-[13.5px] leading-7 text-slate-600">
                SolGuard helps you simulate and evaluate Solana transactions before signing. The web
                console talks to the Go gateway through the TypeScript SDK; the gateway forwards
                requests to the Rust risk engine.
              </p>
              <pre className="sg-code-block mt-5">
                <code>{GETTING_STARTED_CODE}</code>
              </pre>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {[
                  { label: 'Web console', value: 'Next.js App Router' },
                  { label: 'Gateway', value: 'Go HTTP service' },
                  { label: 'Risk engine', value: 'Rust deterministic rules' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-slate-200 bg-[#f8fafc] px-3.5 py-3"
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                      {item.label}
                    </p>
                    <p className="mt-1 text-[12.5px] font-medium text-[#0b1220]">{item.value}</p>
                  </div>
                ))}
              </div>
            </section>

            <section
              id="api-reference"
              className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8"
            >
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-sky-600">
                02 · Reference
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[#0b1220]">
                API Reference
              </h2>
              <p className="mt-3 text-[13.5px] leading-7 text-slate-600">
                All mutating requests accept an optional{' '}
                <code className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[12px] text-slate-700">
                  X-API-Key
                </code>{' '}
                header. The key is never sent to{' '}
                <code className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[12px] text-slate-700">
                  GET /health
                </code>{' '}
                and is never persisted by the console.
              </p>
              <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[560px] border-collapse text-left">
                  <thead className="bg-[#f8fafc] text-[10.5px] uppercase tracking-[0.12em] text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Method
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Endpoint
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Purpose
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ENDPOINTS.map((endpoint) => (
                      <tr key={endpoint.path} className="border-t border-slate-100">
                        <td className="px-4 py-3 align-top">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                              endpoint.method === 'GET'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-sky-50 text-sky-700'
                            }`}
                          >
                            {endpoint.method}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top font-mono text-[12px] text-[#0b1220]">
                          {endpoint.path}
                        </td>
                        <td className="px-4 py-3 align-top text-[12.5px] leading-5 text-slate-600">
                          {endpoint.description}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section
              id="sdk-installation"
              className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8"
            >
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-sky-600">
                03 · SDK
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[#0b1220]">
                SDK Installation
              </h2>
              <p className="mt-3 text-[13.5px] leading-7 text-slate-600">
                Install the typed client from the workspace and configure the gateway base URL. The
                SDK validates requests and normalizes gateway errors into structured objects.
              </p>
              <pre className="mt-5 overflow-x-auto rounded-xl border border-white/10 bg-[#0b1120] p-4 font-mono text-[12px] leading-6 text-slate-200">
                <code>npm install @solguard/sdk</code>
              </pre>
              <pre className="mt-3 overflow-x-auto rounded-xl border border-white/10 bg-[#0b1120] p-4 font-mono text-[12px] leading-6 text-slate-200">
                <code>{SDK_CODE}</code>
              </pre>
              <p className="mt-5 text-[13px] font-medium text-slate-700">Raw wire decoding</p>
              <pre className="mt-2 overflow-x-auto rounded-xl border border-white/10 bg-[#0b1120] p-4 font-mono text-[12px] leading-6 text-slate-200">
                <code>{DECODE_CODE}</code>
              </pre>
            </section>

            <section
              id="webhook-integration"
              className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8"
            >
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-sky-600">
                04 · Billing
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[#0b1220]">
                Webhook Integration
              </h2>
              <p className="mt-3 text-[13.5px] leading-7 text-slate-600">
                Paid plans currently run in Dodo Payments test mode. Entitlements are updated from
                subscription webhook events and persisted in PostgreSQL; payment instrument data is
                never stored by SolGuard.
              </p>
              <pre className="sg-code-block mt-5">
                <code>{WEBHOOK_CODE}</code>
              </pre>
              <div className="mt-4 rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-[12.5px] leading-6 text-sky-900">
                Check an entitlement from the console or through{' '}
                <code className="font-mono text-[12px]">GET /v1/billing/status</code> with an{' '}
                <code className="font-mono text-[12px]">account_id</code>.
              </div>
            </section>

            <section
              id="error-handling"
              className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8"
            >
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-sky-600">
                05 · Errors
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[#0b1220]">
                Error Handling
              </h2>
              <p className="mt-3 text-[13.5px] leading-7 text-slate-600">
                Errors return a stable JSON envelope with{' '}
                <code className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[12px] text-slate-700">
                  error.code
                </code>{' '}
                and{' '}
                <code className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[12px] text-slate-700">
                  error.message
                </code>
                .
              </p>
              <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[480px] border-collapse text-left">
                  <thead className="bg-[#f8fafc] text-[10.5px] uppercase tracking-[0.12em] text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Meaning
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ERROR_CODES.map((error) => (
                      <tr key={error.code} className="border-t border-slate-100">
                        <td className="px-4 py-3 align-top font-mono text-[12px] font-semibold text-[#0b1220]">
                          {error.code}
                        </td>
                        <td className="px-4 py-3 align-top text-[12.5px] leading-5 text-slate-600">
                          {error.meaning}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      </div>
    </Layout>
  );
}
