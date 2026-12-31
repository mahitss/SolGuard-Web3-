"use client";

import { useState, type FormEvent } from "react";
import type { BillingStatus } from "@solguard/sdk";
import {
  getGatewayClient,
  toConsoleApiError,
  type ConsoleApiError,
} from "../lib/gateway";

const PRO_FEATURES = [
  "Higher gateway rate limits",
  "Priority RPC enrichment",
  "API key SLA",
  "Dodo Payments test-mode checkout",
];

const FREE_FEATURES = [
  "Offline transaction decoding and 8-rule risk engine",
  "Configurable local gateway rate limits",
  "Optional SOLANA_RPC_URL simulation on the engine",
  "No payment method required",
];

function resolveCheckoutUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function CheckMark({ muted = false }: { muted?: boolean }) {
  return (
    <span
      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
        muted
          ? "border-[#e4e4e7] bg-[#fafafa] text-[#52525b]"
          : "border-[#111111] bg-[#111111] text-white"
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

export function PlansBilling({ apiKey = "" }: PlansBillingProps) {
  const checkoutUrl = resolveCheckoutUrl(
    process.env.NEXT_PUBLIC_DODO_CHECKOUT_URL,
  );
  const guidanceId = "dodo-checkout-guidance";
  const [accountId, setAccountId] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [billingStatus, setBillingStatus] = useState<BillingStatus | null>(
    null,
  );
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
        code: "invalid_account_id",
        message: "Enter an account ID to check plan status.",
      });
      return;
    }

    const { client, configError } = getGatewayClient(apiKey);
    if (!client) {
      setLookupError(
        configError ?? {
          status: 0,
          code: "invalid_base_url",
          message: "Gateway client could not be configured.",
        },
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
      className="scroll-mt-24 border-b border-[#e4e4e7] bg-white py-16 sm:scroll-mt-20 sm:py-24"
    >
      <div className="mx-auto w-full max-w-[1000px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#52525b]">
            Pricing
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
            <h2
              id="plans-billing-heading"
              className="text-balance text-3xl font-semibold tracking-[-0.04em] text-[#111111] sm:text-4xl"
            >
              Plans &amp; Billing
            </h2>
            <span className="rounded-full border border-[#e4e4e7] bg-[#fafafa] px-2.5 py-1 text-[10.5px] font-medium text-[#52525b]">
              Test Mode / Preview
            </span>
          </div>
          <p className="mt-3 text-sm leading-6 text-[#52525b] sm:text-base">
            Optional — the console and Free tier work without payment keys.
          </p>
        </div>

        <div className="mt-10 grid min-w-0 gap-5 md:grid-cols-2">
          <article className="flex min-w-0 flex-col rounded-2xl border border-[#e4e4e7] bg-white p-5 shadow-[0_1px_2px_rgba(17,17,17,0.03)] sm:p-7">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-lg font-semibold tracking-[-0.03em] text-[#111111]">
                Free
              </h3>
              <span className="font-mono text-2xl font-semibold tabular-nums tracking-[-0.04em] text-[#111111]">
                $0
              </span>
            </div>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#71717a]">
              Local / Developer
            </p>
            <ul className="mt-5 flex flex-1 flex-col gap-2.5 text-[13px] leading-5 text-[#52525b]">
              {FREE_FEATURES.map((feature) => (
                <li key={feature} className="flex min-w-0 items-start gap-2">
                  <CheckMark muted />
                  <span className="min-w-0 break-words">{feature}</span>
                </li>
              ))}
            </ul>
          </article>

          <article className="relative flex min-w-0 flex-col rounded-2xl border border-[#111111] bg-white p-5 shadow-[0_12px_40px_rgba(17,17,17,0.07)] sm:p-7">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold tracking-[-0.03em] text-[#111111]">
                  Pro
                </h3>
                <span className="rounded-full bg-[#111111] px-2 py-0.5 text-[10px] font-semibold text-white">
                  Test Mode
                </span>
              </div>
              <span className="font-mono text-lg font-semibold tracking-[-0.03em] text-[#111111]">
                Preview
              </span>
            </div>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#71717a]">
              Hosted tier
            </p>
            <ul className="mt-5 flex flex-1 flex-col gap-2.5 text-[13px] leading-5 text-[#52525b]">
              {PRO_FEATURES.map((feature) => (
                <li key={feature} className="flex min-w-0 items-start gap-2">
                  <CheckMark />
                  <span className="min-w-0 break-words">{feature}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-col gap-2.5">
              {checkoutUrl ? (
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#111111] px-4 text-[13px] font-semibold text-white transition-colors duration-150 hover:bg-[#27272a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-white"
                >
                  Continue to Test-Mode Checkout
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-describedby={guidanceId}
                  className="inline-flex h-10 w-full cursor-not-allowed items-center justify-center rounded-lg border border-[#e4e4e7] bg-[#f4f4f5] px-4 text-[13px] font-medium text-[#71717a]"
                >
                  Upgrade to Pro (Test Mode)
                </button>
              )}
              <p
                id={guidanceId}
                className="break-words text-[11px] leading-5 text-[#71717a]"
              >
                {checkoutUrl
                  ? "Opens the configured public Dodo Payments test-mode checkout link. No real charges are made while the integration is in preview."
                  : "Test-mode checkout is not configured. Set NEXT_PUBLIC_DODO_CHECKOUT_URL in web/ to enable the upgrade link."}
              </p>
            </div>
          </article>
        </div>

        <div
          aria-labelledby="check-plan-status-heading"
          className="mt-8 min-w-0 rounded-2xl border border-[#e4e4e7] bg-[#fafafa] p-4 sm:p-6"
        >
          <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <h3
                id="check-plan-status-heading"
                className="text-base font-semibold tracking-[-0.02em] text-[#111111]"
              >
                Check Plan Status
              </h3>
              <p className="mt-1 max-w-md text-xs leading-5 text-[#52525b]">
                Look up an account_id&apos;s live plan through the gateway. Uses
                the in-memory API key if entered; keys and account IDs are never
                persisted.
              </p>
            </div>

            <form
              onSubmit={handleCheckStatus}
              className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-end md:w-auto"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1 md:flex-none">
                <label
                  htmlFor="billing-account-id"
                  className="text-[11px] font-medium text-[#52525b]"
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
                  className="h-9 min-w-0 w-full rounded-lg border border-[#e4e4e7] bg-white px-2.5 font-mono text-xs text-[#111111] placeholder:text-[#a1a1aa] transition-colors duration-150 focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10 md:w-56"
                />
              </div>
              <button
                type="submit"
                disabled={lookupLoading}
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-[#111111] px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#27272a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:bg-[#e4e4e7] disabled:text-[#71717a]"
              >
                {lookupLoading ? "Checking..." : "Check Plan Status"}
              </button>
            </form>
          </div>

          <div aria-live="polite" className="mt-3 min-w-0">
            {billingStatus ? (
              <div
                role="status"
                data-testid="billing-status-result"
                className="flex flex-wrap items-center gap-2 text-xs text-[#52525b]"
              >
                <span>Plan status:</span>
                <span
                  data-testid="billing-plan-badge"
                  className="rounded-full border border-[#111111] bg-[#111111] px-2 py-0.5 text-[10.5px] font-semibold text-white"
                >
                  {billingStatus.plan === "pro" ? "Pro" : "Free"}
                </span>
                <span
                  data-testid="billing-status-badge"
                  className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                    billingStatus.status === "active"
                      ? "border-[#111111] bg-[#111111] text-white"
                      : "border-[#d4d4d8] bg-white text-[#52525b]"
                  }`}
                >
                  {billingStatus.status === "active" ? "active" : "cancelled"}
                </span>
              </div>
            ) : null}
            {lookupError ? (
              <p
                role="alert"
                data-testid="billing-status-error"
                className="min-w-0 break-words rounded-lg border border-[#e4e4e7] bg-white px-3 py-2 text-xs font-medium leading-5 text-[#111111]"
              >
                {lookupError.status === 401
                  ? "Unauthorized (401). Enter a valid API key in the simulator toolbar if API_KEYS_SHA256 is configured, then check plan status again."
                  : lookupError.message}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
