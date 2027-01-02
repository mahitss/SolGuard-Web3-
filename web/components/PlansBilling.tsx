'use client';

import { useState, type FormEvent } from 'react';
import type { BillingStatus } from '@solguard/sdk';
import { getGatewayClient, toConsoleApiError, type ConsoleApiError } from '../lib/gateway';

const PRO_FEATURES = [
  'Higher gateway rate limits',
  'Priority RPC enrichment',
  'API key SLA',
  'Dodo Payments test-mode checkout',
];

const FREE_FEATURES = [
  'Offline transaction decoding and 8-rule risk engine',
  'Configurable local gateway rate limits',
  'Optional SOLANA_RPC_URL simulation on the engine',
  'No payment method required',
];

function resolveCheckoutUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function CheckMark({ inverted = false }: { inverted?: boolean }) {
  return (
    <span
      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
        inverted
          ? 'border-sky-400/40 bg-sky-400/15 text-sky-300'
          : 'border-[#0b1220] bg-[#0b1220] text-white'
      }`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 12 12" fill="none" className="h-2.5 w-2.5">
        <path
          d="M2.5 6.2l2.2 2.2 4.8-4.9"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

interface PlansBillingProps {
  apiKey?: string;
}

export function PlansBilling({ apiKey = '' }: PlansBillingProps) {
  const checkoutUrl = resolveCheckoutUrl(process.env.NEXT_PUBLIC_DODO_CHECKOUT_URL);
  const guidanceId = 'dodo-checkout-guidance';
  const [accountId, setAccountId] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [billingStatus, setBillingStatus] = useState<BillingStatus | null>(null);
  const [lookupError, setLookupError] = useState<ConsoleApiError | null>(null);

  async function handleCheckStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookupLoading) {
      return;
    }

    const trimmedAccountId = accountId.trim();
    setBillingStatus(null);
    setLookupError(null);
    if (trimmedAccountId.length === 0) {
      setLookupError({
        status: 400,
        code: 'invalid_account_id',
        message: 'Enter an account ID to check plan status.',
      });
      return;
    }

    const { client, configError } = getGatewayClient(apiKey);
    if (!client) {
      setLookupError(
        configError ?? {
          status: 0,
          code: 'invalid_base_url',
          message: 'Gateway client could not be configured.',
        }
      );
      return;
    }

    setLookupLoading(true);
    try {
      const nextStatus = await client.billingStatus(trimmedAccountId);
      setBillingStatus(nextStatus);
    } catch (error) {
      setLookupError(toConsoleApiError(error));
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <section
      id="pricing"
      aria-labelledby="plans-billing-heading"
      data-testid="plans-billing"
      className="scroll-mt-28 border-b border-slate-200/80 bg-white py-16 sm:scroll-mt-20 sm:py-28"
    >
      <div className="mx-auto w-full max-w-[1040px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-600">
            Pricing
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <h2
              id="plans-billing-heading"
              className="text-balance text-3xl font-semibold tracking-[-0.04em] text-[#0b1220] sm:text-4xl"
            >
              Plans &amp; Billing
            </h2>
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10.5px] font-semibold text-amber-700">
              Test Mode / Preview
            </span>
          </div>
          <p className="mt-4 text-pretty text-sm leading-6 text-slate-600 sm:text-base">
            Optional — the console and Free tier work without payment keys.
          </p>
        </div>

        <div className="mt-12 grid min-w-0 gap-5 md:grid-cols-2">
          <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-lg font-semibold tracking-[-0.03em] text-[#0b1220]">Free</h3>
              <span className="font-mono text-3xl font-semibold tabular-nums tracking-[-0.04em] text-[#0b1220]">
                $0
              </span>
            </div>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Local / Developer
            </p>
            <ul className="mt-6 flex flex-1 flex-col gap-3 text-[13px] leading-5 text-slate-600">
              {FREE_FEATURES.map((feature) => (
                <li key={feature} className="flex min-w-0 items-start gap-2.5">
                  <CheckMark />
                  <span className="min-w-0 break-words">{feature}</span>
                </li>
              ))}
            </ul>
          </article>

          <article className="relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#070b16] p-6 text-white shadow-[0_28px_70px_-24px_rgba(7,11,22,0.55)] sm:p-8">
            <div
              className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold tracking-[-0.03em] text-white">Pro</h3>
                <span className="rounded-full border border-sky-400/30 bg-sky-400/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                  Test Mode
                </span>
              </div>
              <span className="font-mono text-lg font-semibold tracking-[-0.03em] text-white">
                Preview
              </span>
            </div>
            <p className="relative mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Hosted tier
            </p>
            <ul className="relative mt-6 flex flex-1 flex-col gap-3 text-[13px] leading-5 text-slate-300">
              {PRO_FEATURES.map((feature) => (
                <li key={feature} className="flex min-w-0 items-start gap-2.5">
                  <CheckMark inverted />
                  <span className="min-w-0 break-words">{feature}</span>
                </li>
              ))}
            </ul>
            <div className="relative mt-7 flex flex-col gap-2.5">
              {checkoutUrl ? (
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-white px-4 text-[13px] font-semibold text-[#070b16] transition-colors duration-150 hover:bg-sky-100 sm:h-10"
                >
                  Continue to Test-Mode Checkout
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-describedby={guidanceId}
                  className="inline-flex h-11 w-full cursor-not-allowed items-center justify-center rounded-xl border border-white/10 bg-white/5 px-4 text-[13px] font-medium text-slate-400 sm:h-10"
                >
                  Upgrade to Pro (Test Mode)
                </button>
              )}
              <p id={guidanceId} className="break-words text-[11px] leading-5 text-slate-400">
                {checkoutUrl
                  ? 'Opens the configured public Dodo Payments test-mode checkout link. No real charges are made while the integration is in preview.'
                  : 'Test-mode checkout is not configured. Set NEXT_PUBLIC_DODO_CHECKOUT_URL in web/ to enable the upgrade link.'}
              </p>
            </div>
          </article>
        </div>

        <div
          aria-labelledby="check-plan-status-heading"
          className="mt-8 min-w-0 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-7"
        >
          <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <h3
                id="check-plan-status-heading"
                className="text-base font-semibold tracking-[-0.02em] text-[#0b1220]"
              >
                Check Plan Status
              </h3>
              <p className="mt-1 max-w-md text-xs leading-5 text-slate-500">
                Look up an account_id&apos;s live plan through the gateway. Uses the in-memory API
                key if entered; keys and account IDs are never persisted.
              </p>
            </div>

            <form
              onSubmit={handleCheckStatus}
              className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-end md:w-auto"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1 md:flex-none">
                <label
                  htmlFor="billing-account-id"
                  className="text-[11px] font-medium text-slate-600"
                >
                  Account ID
                </label>
                <input
                  id="billing-account-id"
                  name="account_id"
                  type="text"
                  value={accountId}
                  onChange={(event) => setAccountId(event.target.value)}
                  maxLength={256}
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="acct_..."
                  className="h-11 min-w-0 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-base text-[#0b1220] placeholder:text-slate-400 transition-colors duration-150 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/15 sm:h-9 sm:text-xs md:w-56"
                />
              </div>
              <button
                type="submit"
                disabled={lookupLoading}
                className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-[#0b1220] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#1b2b4d] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 sm:h-9"
              >
                {lookupLoading ? 'Checking...' : 'Check Plan Status'}
              </button>
            </form>
          </div>

          <div aria-live="polite" className="mt-3 min-w-0">
            {billingStatus ? (
              <div
                role="status"
                data-testid="billing-status-result"
                className="flex flex-wrap items-center gap-2 text-xs text-slate-600"
              >
                <span>Plan status:</span>
                <span
                  data-testid="billing-plan-badge"
                  className="rounded-full bg-[#0b1220] px-2.5 py-0.5 text-[10.5px] font-semibold text-white"
                >
                  {billingStatus.plan === 'pro' ? 'Pro' : 'Free'}
                </span>
                <span
                  data-testid="billing-status-badge"
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-medium ${
                    billingStatus.status === 'active'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : 'bg-white text-slate-500 ring-1 ring-slate-200'
                  }`}
                >
                  {billingStatus.status === 'active' ? 'active' : 'cancelled'}
                </span>
              </div>
            ) : null}
            {lookupError ? (
              <p
                role="alert"
                data-testid="billing-status-error"
                className="min-w-0 break-words rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium leading-5 text-rose-800"
              >
                {lookupError.status === 401
                  ? 'Unauthorized (401). Enter a valid API key in the simulator toolbar if API_KEYS_SHA256 is configured, then check plan status again.'
                  : lookupError.message}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
